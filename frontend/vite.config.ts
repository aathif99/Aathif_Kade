import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
export default defineConfig({
  plugins: [react()],
  server: {
    fs: {
      allow: [".", "../shared", "../node_modules"].map((dir) =>
        fileURLToPath(new URL(dir, import.meta.url)),
      ),
    },
    proxy: {
      "/api": "http://127.0.0.1:4100",
      "/demo-media": "http://127.0.0.1:4100",
    },
  },
});
