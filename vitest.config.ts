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