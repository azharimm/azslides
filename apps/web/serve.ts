import { existsSync, readFileSync } from "node:fs";
import { extname, join } from "node:path";

// Production static server for the web build (Docker self-host).
// Serves apps/web/dist and proxies API paths to the API service, mirroring
// the Vite dev proxy rules. No extra dependencies (Bun only).

const distDir = join(import.meta.dir, "dist");
const apiOrigin = (process.env.API_ORIGIN ?? "http://localhost:3000").replace(/\/$/, "");
const port = Number(process.env.WEB_PORT ?? "4173");

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
};

function isApiPath(url: URL, method: string): boolean {
  const p = url.pathname;
  if (p === "/health" || p === "/meta" || p === "/account" || p === "/ai-key") return true;
  if (
    p.startsWith("/ai-key") ||
    p.startsWith("/ai/") ||
    p.startsWith("/decks") ||
    p.startsWith("/jobs") ||
    p.startsWith("/media/")
  )
    return true;
  if (p === "/settings" && method !== "GET") return true; // PATCH /settings is API; GET is the SPA page
  if (p.startsWith("/auth/")) return true; // GET /auth itself is the SPA page
  return false;
}

function securityHeaders(headers: Headers): void {
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "no-referrer");
  headers.set("X-Frame-Options", "DENY");
}

Bun.serve({
  port,
  async fetch(req) {
    const url = new URL(req.url);
    if (isApiPath(url, req.method)) {
      const headers = new Headers(req.headers);
      headers.set("host", new URL(apiOrigin).host);
      const upstream = await fetch(`${apiOrigin}${url.pathname}${url.search}`, {
        method: req.method,
        headers,
        body: req.method === "GET" || req.method === "HEAD" ? undefined : req.body,
        // @ts-expect-error Bun fetch duplex option for streaming bodies
        duplex: "half",
      }).catch(() => null);
      if (!upstream) return new Response("API unavailable", { status: 502 });
      const responseHeaders = new Headers(upstream.headers);
      securityHeaders(responseHeaders);
      return new Response(upstream.body, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers: responseHeaders,
      });
    }
    const filePath = join(distDir, url.pathname);
    if (url.pathname !== "/" && existsSync(filePath)) {
      const ext = extname(filePath);
      const headers = new Headers({ "content-type": MIME[ext] ?? "application/octet-stream" });
      securityHeaders(headers);
      if (url.pathname.startsWith("/assets/"))
        headers.set("cache-control", "public, max-age=31536000, immutable");
      return new Response(readFileSync(filePath), { headers });
    }
    const headers = new Headers({ "content-type": MIME[".html"] as string });
    securityHeaders(headers);
    return new Response(readFileSync(join(distDir, "index.html")), { headers });
  },
});
console.log(`AzSlides web http://localhost:${port} (API ${apiOrigin})`);
