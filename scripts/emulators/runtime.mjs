import net from "node:net";
import path from "node:path";
import { spawn } from "node:child_process";
import fs from "node:fs/promises";

import {
  PROJECT_ROOT,
  PROJECT_ID,
  EMULATOR_HOST,
  EMULATOR_PORTS,
  EMULATOR_SERVICES,
  EMULATOR_SETTINGS,
  FIREBASE_CLI_PATH,
  FIREBASE_CONFIG_PATH,
} from "./config.mjs";

export async function assertFirebaseCliAvailable() {
  await fs.access(FIREBASE_CLI_PATH);
  const configPath = await fs.realpath(FIREBASE_CONFIG_PATH);
  const root = await fs.realpath(PROJECT_ROOT);
  const relative = path.relative(root, configPath);
  if (!relative || relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) {
    throw new Error("The emulator configuration must resolve inside this worktree.");
  }

  const { emulators } = JSON.parse(await fs.readFile(configPath, "utf8"));
  const ports = new Set();
  for (const [service, expectedPort] of Object.entries(EMULATOR_PORTS)) {
    const { host, port } = emulators?.[service] ?? {};
    if (host !== EMULATOR_HOST || port !== expectedPort) {
      throw new Error(`The ${service} emulator configuration must use ${EMULATOR_HOST}:${expectedPort}.`);
    }
    ports.add(port);
  }

  for (const [service, defaultPort] of [["hub", 4400], ["logging", 4500]]) {
    const { host = EMULATOR_HOST, port = defaultPort } = emulators?.[service] ?? {};
    if (host !== EMULATOR_HOST || !Number.isInteger(port) || port < 1 || port > 65535 || ports.has(port)) {
      throw new Error(`Invalid or conflicting ${service} emulator endpoint.`);
    }
    ports.add(port);
  }
}

export function inspectPort(
  port,
  {
    host = EMULATOR_HOST,
    timeoutMs = EMULATOR_SETTINGS.connectionTimeoutMs,
  } = {},
) {
  return new Promise((resolve) => {
    const socket = new net.Socket();

    let settled = false;

    function finish(state, error = null) {
      if (settled) return;

      settled = true;

      socket.destroy();

      resolve({
        host,
        port,
        state,
        reachable: state === "reachable",
        error,
      });
    }

    socket.setTimeout(timeoutMs);

    socket.once("connect", () => {
      finish("reachable");
    });

    socket.once("timeout", () => {
      finish("unknown", "Connection timed out.");
    });

    socket.once("error", (error) => {
      finish(
        error.code === "ECONNREFUSED"
          ? "unavailable"
          : "unknown",
        error.message,
      );
    });

    socket.connect(port, host);
  });
}

export async function inspectEmulatorRuntime() {
  const entries = await Promise.all(
    Object.entries(EMULATOR_PORTS).map(
      async ([name, port]) => [
        name,
        await inspectPort(port),
      ],
    ),
  );

  const services = Object.fromEntries(entries);

  return {
    services,

    requiredServicesReachable:
      EMULATOR_SERVICES.every(
        (name) => services[name].reachable,
      ),

    allPortsUnavailable:
      Object.values(services).every(
        (service) =>
          service.state === "unavailable",
      ),
  };
}

export async function assertEmulatorPortsAvailable() {
  const runtime = await inspectEmulatorRuntime();

  if (!runtime.allPortsUnavailable) {
    const occupied = Object.entries(
      runtime.services,
    )
      .filter(
        ([, service]) =>
          service.state !== "unavailable",
      )
      .map(
        ([name, service]) =>
          `${name}: ${service.port} (${service.state})`,
      );

    throw new Error(
      [
        "Emulator startup refused.",
        "One or more emulator ports are occupied or could not be checked.",
        ...occupied,
      ].join("\n"),
    );
  }

  return runtime;
}

export async function assertEmulatorsReachable() {
  const runtime = await inspectEmulatorRuntime();

  if (!runtime.requiredServicesReachable) {
    throw new Error(
      "Authentication and Firestore must both be reachable before exporting.",
    );
  }

  return runtime;
}

export async function runFirebaseCommand(args) {
  await assertFirebaseCliAvailable();

  if (!Array.isArray(args) || args.length === 0) {
    throw new Error(
      "Firebase command arguments are required.",
    );
  }

  return new Promise((resolve, reject) => {
    const child = spawn(
      process.execPath,
      [
        FIREBASE_CLI_PATH,
        ...args,
        "--project",
        PROJECT_ID,
        "--config",
        FIREBASE_CONFIG_PATH,
      ],
      {
        cwd: PROJECT_ROOT,
        stdio: "inherit",
        shell: false,
        windowsHide: true,
      },
    );

    function handleInterrupt() {
      // Firebase receives terminal interrupts directly.
      // Keep the wrapper alive until Firebase exits.
      console.log(
        "\nWaiting for Firebase to finish shutting down...",
      );
    }

    function cleanup() {
      process.removeListener(
        "SIGINT",
        handleInterrupt,
      );
    }

    process.on("SIGINT", handleInterrupt);

    child.once("error", (error) => {
      cleanup();
      reject(error);
    });

    child.once("close", (code, signal) => {
      cleanup();

      if (code === 0) {
        resolve({ code, signal });
        return;
      }

      const error = new Error(
        `Firebase exited with code ${code ?? "unknown"} and signal ${signal ?? "none"}.`,
      );

      error.exitCode = code;
      error.signal = signal;

      reject(error);
    });
  });
}

export function reportOperationalError(error) {
  console.error("\nEmulator operation failed.");

  console.error(
    error instanceof Error
      ? error.message
      : String(error),
  );

  if (error?.code) {
    console.error("Error code:", error.code);
  }

  if (error?.operationCompleted) {
    console.error(
      "The underlying operation completed successfully.",
    );

    console.error(
      JSON.stringify(
        error.operationResult,
        null,
        2,
      ),
    );
  }

  if (error?.cause) {
    console.error(
      "Cause:",
      error.cause.message ?? error.cause,
    );
  }

  if (error instanceof AggregateError) {
    for (const cause of error.errors) {
      console.error(
        "Related error:",
        cause.message ?? cause,
      );
    }
  }

  process.exitCode = 1;
}