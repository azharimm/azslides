import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const api = "http://localhost:3000";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    // In dev, the Hono API (bun run dev in apps/api) serves auth/account.
    // Page routes (/auth, /settings) must bypass the proxy on GET so direct
    // navigation/refresh serves the SPA; API calls still pass through.
    proxy: {
      "/auth": {
        target: api,
        bypass(req) {
          const url = req.url ?? "";
          if (
            req.method === "GET" &&
            !url.startsWith("/auth/me") &&
            !url.startsWith("/auth/google")
          ) {
            return "/index.html";
          }
        },
      },
      "/health": api,
      "/meta": api,
      "/settings": {
        target: api,
        bypass(req) {
          if (req.method === "GET") return "/index.html";
        },
      },
      "/account": api,
      "/ai-key": api,
      "/ai": api,
      "/decks": api,
      "/jobs": api,
      "/media": api,
    },
  },
});
