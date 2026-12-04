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
    ],

    exclude: [
      "node_modules/**",
      ".next/**",
      ".firebase-emulator-data/**",
    ],

    clearMocks: true,

    restoreMocks: true,
  },
});