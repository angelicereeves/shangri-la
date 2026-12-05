import fs from "node:fs/promises";
import path from "node:path";
import os from "node:os";

import {
  acquireOperationLock,
  inspectOperationLock,
  withOperationLock,
} from "../operationLock.mjs";

import {
  resolveSafeDirectory,
} from "../paths.mjs";

// --------------------------------------------------
// Worker environment
// --------------------------------------------------

if (typeof process.send !== "function") {
  throw new Error(
    "The lock process worker requires an IPC channel.",
  );
}

const suppliedRoot = process.argv[2];

if (
  typeof suppliedRoot !== "string" ||
  suppliedRoot.trim().length === 0
) {
  throw new Error(
    "An isolated test environment is required.",
  );
}

const root = path.resolve(suppliedRoot);

const temporaryRoot = await fs.realpath(
  os.tmpdir(),
);

if (
  path.dirname(root) !== temporaryRoot ||
  !path.basename(root).startsWith(
    "shangri-la-path-integration-",
  )
) {
  throw new Error(
    "The worker refuses to operate outside an isolated test environment.",
  );
}

await resolveSafeDirectory(root);

const stagingDirectory = path.join(
  root,
  "staging",
);

let ownedLock = null;
let commandRunning = false;

// --------------------------------------------------
// IPC helpers
// --------------------------------------------------

function send(message) {
  return new Promise((resolve, reject) => {
    if (!process.connected) {
      reject(
        new Error(
          "The worker IPC channel is disconnected.",
        ),
      );

      return;
    }

    process.send(message, (error) => {
      if (error) {
        reject(error);
        return;
      }

      resolve();
    });
  });
}

function serializeError(error) {
  return {
    name: error?.name ?? "Error",

    message:
      error instanceof Error
        ? error.message
        : String(error),

    code: error?.code ?? null,
  };
}

// --------------------------------------------------
// Worker commands
// --------------------------------------------------

async function executeCommand(
  command,
  payload = {},
) {
  switch (command) {
    case "ping": {
      return {
        pid: process.pid,
        platform: process.platform,
      };
    }

    case "acquire": {
      ownedLock =
        await acquireOperationLock({
          stagingDirectory,
          operation: payload.operation,
        });

      return {
        directory: ownedLock.directory,
        operation: ownedLock.operation,
        acquiredAt: ownedLock.acquiredAt,
        pid: process.pid,
      };
    }

    case "inspect": {
      return inspectOperationLock(
        stagingDirectory,
      );
    }

    case "release": {
      if (!ownedLock) {
        const error = new Error(
          "This worker does not own an operation lock.",
        );

        error.code = "no-owned-lock";

        throw error;
      }

      await ownedLock.release();

      return {
        released: true,
      };
    }

    case "managed": {
      return withOperationLock(
        {
          stagingDirectory,
          operation: payload.operation,
        },

        async () => {
          await send({
            type: "managed-entered",
            pid: process.pid,
          });

          if (payload.fail === true) {
            throw new Error(
              "Simulated managed operation failure.",
            );
          }

          return {
            completed: true,
            pid: process.pid,
          };
        },
      );
    }

    case "exit": {
      return {
        exiting: true,
      };
    }

    default: {
      const error = new Error(
        `Unknown worker command: ${command}`,
      );

      error.code = "unknown-command";

      throw error;
    }
  }
}

// --------------------------------------------------
// Command handling
// --------------------------------------------------

async function handleMessage(message) {
  if (
    !message ||
    message.type !== "command" ||
    !Number.isSafeInteger(message.id)
  ) {
    return;
  }

  const {
    id,
    command,
    payload,
  } = message;

  if (commandRunning) {
    await send({
      type: "response",
      id,
      ok: false,

      error: {
        name: "Error",
        message:
          "The worker is already executing a command.",
        code: "worker-busy",
      },
    });

    return;
  }

  commandRunning = true;

  try {
    let result;

    try {
      result = await executeCommand(
        command,
        payload,
      );
    } catch (error) {
      await send({
        type: "response",
        id,
        ok: false,
        error: serializeError(error),
      });

      return;
    }

    await send({
      type: "response",
      id,
      ok: true,
      result,
    });

    if (command === "exit") {
      process.disconnect();
    }
  } finally {
    commandRunning = false;
  }
}

process.on("message", (message) => {
  handleMessage(message).catch((error) => {
    console.error(error);

    process.exitCode = 1;

    if (process.connected) {
      process.disconnect();
    }
  });
});

// Do not release persistence locks automatically
// when the parent disappears. An interrupted
// operation must preserve its recovery state.

process.on("disconnect", () => {
  process.exitCode ??= 0;
});

// --------------------------------------------------
// Ready notification
// --------------------------------------------------

await send({
  type: "ready",
  pid: process.pid,
});