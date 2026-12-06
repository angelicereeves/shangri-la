import {
  fork,
} from "node:child_process";

import {
  fileURLToPath,
} from "node:url";

// --------------------------------------------------
// Configuration
// --------------------------------------------------

const WORKER_PATH = fileURLToPath(
  new URL(
    "./lockProcessWorker.mjs",
    import.meta.url,
  ),
);

const DEFAULT_TIMEOUT_MS = 10_000;

const MAX_DIAGNOSTIC_LENGTH = 16_384;

// --------------------------------------------------
// Timeout handling
// --------------------------------------------------

function withTimeout(
  promise,
  timeoutMs,
  description,
) {
  let timer;

  const timeout = new Promise(
    (_, reject) => {
      timer = setTimeout(() => {
        reject(
          new Error(
            `Timed out waiting for ${description}.`,
          ),
        );
      }, timeoutMs);
    },
  );

  return Promise.race([
    promise,
    timeout,
  ]).finally(() => {
    clearTimeout(timer);
  });
}

function restoreWorkerError(error) {
  const restored = new Error(
    error?.message ??
      "The worker command failed.",
  );

  restored.name =
    error?.name ?? "Error";

  if (error?.code != null) {
    restored.code = error.code;
  }

  return restored;
}

// --------------------------------------------------
// Worker creation
// --------------------------------------------------

export async function startLockProcess(
  environment,
  {
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = {},
) {
  if (
    !environment ||
    typeof environment.root !== "string" ||
    environment.root.trim().length === 0
  ) {
    throw new Error(
      "A test environment is required.",
    );
  }

  if (
    !Number.isSafeInteger(timeoutMs) ||
    timeoutMs <= 0
  ) {
    throw new Error(
      "A positive worker timeout is required.",
    );
  }

  const child = fork(
    WORKER_PATH,
    [environment.root],
    {
      execPath: process.execPath,
      execArgv: [],
      silent: true,
      windowsHide: true,
    },
  );

  let nextId = 1;
  let closed = false;
  let exitResult = null;
  let terminationPromise = null;
  let stdout = "";
  let stderr = "";

  const pending = new Map();
  const events = [];

  let resolveReady;
  let rejectReady;
  let resolveClosed;

  const ready = new Promise(
    (resolve, reject) => {
      resolveReady = resolve;
      rejectReady = reject;
    },
  );

  const closedPromise = new Promise(
    (resolve) => {
      resolveClosed = resolve;
    },
  );

  // --------------------------------------------------
  // Diagnostic collection
  // --------------------------------------------------

  child.stdout?.on("data", (chunk) => {
    stdout = (
      stdout + chunk.toString()
    ).slice(-MAX_DIAGNOSTIC_LENGTH);
  });

  child.stderr?.on("data", (chunk) => {
    stderr = (
      stderr + chunk.toString()
    ).slice(-MAX_DIAGNOSTIC_LENGTH);
  });

  function diagnostics() {
    return {
      pid: child.pid,
      stdout,
      stderr,
      exit: exitResult,
    };
  }

  function rejectPending(error) {
    for (const request of pending.values()) {
      request.reject(error);
    }

    pending.clear();
  }

  // --------------------------------------------------
  // Process events
  // --------------------------------------------------

  child.on("message", (message) => {
    if (
      !message ||
      typeof message !== "object"
    ) {
      return;
    }

    if (message.type === "ready") {
      resolveReady(message);
      return;
    }

    if (message.type === "response") {
      const request = pending.get(
        message.id,
      );

      if (!request) {
        return;
      }

      pending.delete(message.id);

      if (message.ok) {
        request.resolve(
          message.result,
        );
      } else {
        request.reject(
          restoreWorkerError(
            message.error,
          ),
        );
      }

      return;
    }

    events.push(message);
  });

  child.on("error", (error) => {
    rejectReady(error);
    rejectPending(error);
  });

  child.on("close", (code, signal) => {
    closed = true;

    exitResult = {
      code,
      signal,
    };

    const error = new Error(
      `Lock worker closed: code=${code}, signal=${signal}. ${
        stderr
      }`,
    );

    rejectReady(error);
    rejectPending(error);

    resolveClosed(exitResult);
  });

  // --------------------------------------------------
  // Command requests
  // --------------------------------------------------

  async function request(
    command,
    payload = {},
  ) {
    if (
      closed ||
      !child.connected
    ) {
      throw new Error(
        "The lock worker is not connected.",
      );
    }

    const id = nextId++;

    const response = new Promise(
      (resolve, reject) => {
        pending.set(id, {
          resolve,
          reject,
        });

        try {
          child.send(
            {
              type: "command",
              id,
              command,
              payload,
            },

            (error) => {
              if (!error) {
                return;
              }

              pending.delete(id);
              reject(error);
            },
          );
        } catch (error) {
          pending.delete(id);
          reject(error);
        }
      },
    );

    try {
      return await withTimeout(
        response,
        timeoutMs,
        `worker command "${command}"`,
      );
    } finally {
      pending.delete(id);
    }
  }

  // --------------------------------------------------
  // Process termination
  // --------------------------------------------------

  async function waitForExit() {
    return withTimeout(
      closedPromise,
      timeoutMs,
      "worker termination",
    );
  }

  async function performTermination() {
    if (closed) {
      return exitResult;
    }

    child.kill("SIGKILL");

    return waitForExit();
  }

  async function terminate() {
    if (!terminationPromise) {
      terminationPromise =
        performTermination();
    }

    try {
      return await terminationPromise;
    } finally {
      terminationPromise = null;
    }
  }

  async function exitNormally() {
    if (closed) {
      return exitResult;
    }

    await request("exit");

    return waitForExit();
  }

  // --------------------------------------------------
  // Startup synchronization
  // --------------------------------------------------

  let readyMessage;

  try {
    readyMessage = await withTimeout(
      ready,
      timeoutMs,
      "worker readiness",
    );

    if (
      readyMessage.pid !== child.pid
    ) {
      throw new Error(
        "Worker process identity mismatch.",
      );
    }
  } catch (startupError) {
    try {
      await terminate();
    } catch (cleanupError) {
      throw new AggregateError(
        [
          startupError,
          cleanupError,
        ],

        "Worker startup and cleanup both failed.",
      );
    }

    throw new Error(
      `Unable to start lock worker. ${stderr}`,
      {
        cause: startupError,
      },
    );
  }

  // --------------------------------------------------
  // Public testing interface
  // --------------------------------------------------

  return Object.freeze({
    pid: child.pid,

    request,

    waitForExit,

    exitNormally,

    terminate,

    diagnostics,

    getEvents() {
      return structuredClone(events);
    },

    isClosed() {
      return closed;
    },
  });
}

// --------------------------------------------------
// Multiple-worker cleanup
// --------------------------------------------------

export async function cleanupLockProcesses(
  workers,
) {
  const results = await Promise.allSettled(
    workers.map(
      (worker) => worker.terminate(),
    ),
  );

  const failures = results
    .filter(
      (result) =>
        result.status === "rejected",
    )
    .map(
      (result) => result.reason,
    );

  if (failures.length > 0) {
    throw new AggregateError(
      failures,
      "One or more lock workers could not be terminated.",
    );
  }
}