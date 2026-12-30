import { spawnSync } from "node:child_process";

import {
  validateRelationshipIntegrationArgs,
} from "./relationship-integration-args.mjs";

const expectedProject = "demo-shangri-la-relationship";

const expectedHosts = {
  FIRESTORE_EMULATOR_HOST: "127.0.0.1:8185",
  FIREBASE_AUTH_EMULATOR_HOST: "127.0.0.1:9199",
};

let forwardedArgs;

try {
  forwardedArgs = validateRelationshipIntegrationArgs(
    process.argv.slice(2),
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}

for (const [key, expected] of Object.entries(expectedHosts)) {
  const actual = process.env[key];

  if (actual !== expected) {
    console.error(
      `Unsafe emulator configuration: ${key}=${actual}`,
    );
    process.exit(1);
  }
}

const result = spawnSync(
  process.execPath,
  [
    "node_modules/vitest/vitest.mjs",
    "run",
    "--config",
    "vitest.relationship-integration.config.ts",
    ...forwardedArgs,
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      NODE_ENV: "test",
      GCLOUD_PROJECT: expectedProject,
      GOOGLE_CLOUD_PROJECT: expectedProject,
      NEXT_PUBLIC_FIREBASE_EMULATOR_PROJECT_ID:
        expectedProject,
      NEXT_PUBLIC_FIREBASE_FIRESTORE_EMULATOR_PORT: "8185",
      NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_PORT: "9199",
    },
  },
);

if (result.error) {
  console.error(result.error);
  process.exit(1);
}

process.exit(result.status ?? 1);
