import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // In dev, the Hono API (bun run dev in apps/api) serves auth/account.
    proxy: {
      "/auth": "http://localhost:3000",
      "/health": "http://localhost:3000",
      "/settings": "http://localhost:3000",
      "/account": "http://localhost:3000",
    },
  },
});
