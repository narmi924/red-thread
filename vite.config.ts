import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  server: { port: 5199, strictPort: true },
  optimizeDeps: { exclude: ["@relate/relate-wasm"] },
  worker: { format: "es" },
});
