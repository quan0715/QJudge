import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    maxWorkers: 4,
    testTimeout: 15_000,
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
    exclude: ["src/infrastructure/api/__tests__/integration/**/*.integration.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      exclude: [
        "node_modules/",
        "src/test/",
        "**/*.d.ts",
        "**/*.config.*",
        "dist/",
      ],
    },
  },
  resolve: {
    alias: {
      "@copilot/testing": path.resolve(import.meta.dirname, "./src/shared/copilot/testing/vitest.ts"),
      "@copilot": path.resolve(import.meta.dirname, "./src/shared/copilot/index.ts"),
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
});
