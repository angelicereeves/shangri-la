import net from "node:net";
import { spawn } from "node:child_process";

const args = process.argv.slice(2);
const command = process.platform === "win32" ? "firebase.cmd" : "firebase";
const npx = process.platform === "win32" ? "npx.cmd" : "npx";
const emulatorProject = "demo-shangri-la-relationship";
const emulatorEnvironment = {
  ...process.env,
  GCLOUD_PROJECT: emulatorProject,
  FIRESTORE_EMULATOR_HOST: "127.0.0.1:8185",
  FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9199",
  NEXT_PUBLIC_USE_FIREBASE_EMULATORS: "true",
  NEXT_PUBLIC_FIREBASE_EMULATOR_PROJECT_ID: emulatorProject,
  NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_PORT: "8185",
  NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_PORT: "9199",
  NEXT_PUBLIC_ENABLE_SCHEDULE_WRITES: "true",
};

function waitForPort(port, timeoutMs = 60_000) {
  const start = Date.now();

  return new Promise((resolve, reject) => {
    const probe = () => {
      const socket = net.createConnection({ host: "127.0.0.1", port });
      socket.once("connect", () => {
        socket.destroy();
        resolve();
      });
      socket.once("error", () => {
        socket.destroy();
        if (Date.now() - start >= timeoutMs) {
          reject(new Error(`Timed out waiting for Firebase emulator port ${port}.`));
        } else {
          setTimeout(probe, 250);
        }
      });
    };

    probe();
  });
}

async function terminateProcessTree(child) {
  if (!child?.pid) return;

  if (process.platform === "win32") {
    await new Promise((resolve) => {
      const killer = spawn("taskkill", ["/PID", String(child.pid), "/T", "/F"], {
        stdio: "ignore",
        windowsHide: true,
      });
      killer.once("exit", resolve);
    });
    return;
  }

  child.kill("SIGTERM");
}

const emulator = spawn(
  command,
  ["emulators:start", "--config", "firebase.relationship-test.json", "--only", "auth,firestore", "--project", emulatorProject],
  { stdio: "inherit", windowsHide: true, shell: process.platform === "win32", env: emulatorEnvironment },
);

let runner;

try {
  await Promise.all([waitForPort(9199), waitForPort(8185)]);
  runner = spawn(npx, ["playwright", "test", ...args], {
    stdio: "inherit",
    env: { ...emulatorEnvironment, PLAYWRIGHT_USE_EMULATORS: "1" },
    windowsHide: true,
    shell: process.platform === "win32",
  });

  const [code] = await new Promise((resolve) => {
    runner.once("exit", (exitCode, signal) => resolve([exitCode ?? (signal ? 1 : 0)]));
  });

  process.exitCode = code;
} finally {
  await terminateProcessTree(runner);
  await terminateProcessTree(emulator);
}
