import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  server: { port: 5199, strictPort: true },
  optimizeDeps: { exclude: ["@relate/relate-wasm"] },
  worker: { format: "es" },
  // two pages: the town, and the ward behind its door
  build: { rolldownOptions: { input: { main: "index.html", ward: "ward.html" } } },
});
