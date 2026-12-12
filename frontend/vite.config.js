import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const proxyConfig = {
  "/api": {
    target: "http://127.0.0.1:8000",
    changeOrigin: true,
    rewrite: (path) => path.replace(/^\/api/, ""),
  },
};

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    host: true,
    headers: {
      "Cache-Control": "no-store",
    },
    proxy: proxyConfig,
  },
  preview: {
    port: 4173,
    host: true,
    proxy: proxyConfig,
  },
});
