import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(
        new URL("./src", import.meta.url),
      ),
    },
  },
  test: {
    environment: "node",
    globals: false,
    maxWorkers: 1,
    fileParallelism: false,
    include: [
      "src/features/relationship/**/*.integration.ts",
    ],
    testTimeout: 30000,
    hookTimeout: 30000,
    clearMocks: true,
    restoreMocks: true,
  },
});
