import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(
        new URL("./src", import.meta.url)
      ),
    },
  },

  test: {
    environment: "node",

    globals: false,

    // Windows filesystem-emulator tests use isolated temporary trees. Keep
    // the default run serial so those trees cannot contend with one another.
    maxWorkers: 1,

    // Several filesystem integration tests perform real cleanup work and
    // need more than Vitest's five-second default on Windows.
    testTimeout: 30000,

    include: [
      "src/**/*.test.ts",
      "src/**/*.test.tsx",
      "scripts/**/*.test.mjs",
    ],

    exclude: [
      "node_modules/**",
      ".next/**",
      ".firebase-emulator-data/**",
      ".firebase-emulator-backups/**",
      ".firebase-emulator-staging/**",
    ],

    clearMocks: true,

    restoreMocks: true,
  },
});
