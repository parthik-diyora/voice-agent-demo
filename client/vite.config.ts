import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "node:path";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
  server: {
    port: 5190,
    strictPort: true,
    // allow VS Code port-forwarding (Dev Tunnels) hostnames
    allowedHosts: [".devtunnels.ms"],
    proxy: { "/api": { target: "http://localhost:4600", changeOrigin: true } },
  },
});
