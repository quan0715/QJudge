import { defineConfig } from "vite";
import { reactRouter } from "@react-router/dev/vite";
import manifest from "./package.json" with { type: "json" };
// Resolve the shared reader's imports against this installation, even when frontend is also installed.
export default defineConfig({
  plugins: [reactRouter()],
  resolve: { dedupe: Object.keys(manifest.dependencies) },
});
