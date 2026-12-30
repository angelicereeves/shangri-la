import { spawnSync } from "node:child_process";

const run = spawnSync(process.execPath, [
  "node_modules/vitest/vitest.mjs", "run",
  "src/features/growth/server", "src/app/api/growth", "--maxWorkers=2", "--testTimeout=30000",
], {
  stdio: "inherit",
  env: {
    ...process.env,
    GROWTH_EMULATOR_TESTS: "1",
    GROWTH_API_EMULATOR_TESTS: "1",
    NEXT_PUBLIC_FIREBASE_EMULATOR_PROJECT_ID: "demo-shangri-la",
    NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_PORT: process.env.FIREBASE_AUTH_EMULATOR_HOST?.split(":")[1],
    NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_PORT: process.env.FIRESTORE_EMULATOR_HOST?.split(":")[1],
  },
});
if (run.error) throw run.error;
process.exitCode = run.status ?? 1;
