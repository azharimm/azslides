import { createApp } from "./auth.ts";
import { runCleanup } from "./cleanup.ts";
import { handleJobBatch } from "./job-service.ts";
import type { ApiEnv } from "./types.ts";

export { createApp };

const app = createApp();

interface QueueBatchLike {
  messages: { body: unknown; ack(): void; retry(): void }[];
}

/** Cloudflare Queues consumer: outline and slides AI jobs only (Phase 4). */
export async function queue(batch: QueueBatchLike, env: ApiEnv): Promise<void> {
  await handleJobBatch(batch.messages, env);
}

/** Cloudflare Cron (daily 03:00 UTC): Phase 6 retention cleanup. */
export async function scheduled(_controller: unknown, env: ApiEnv, _ctx: unknown): Promise<void> {
  await runCleanup(env);
}

/** API paths handled by Hono; everything else is the web SPA (Static Assets). */
function isApiPath(pathname: string, method: string): boolean {
  if (
    pathname === "/health" ||
    pathname === "/meta" ||
    pathname === "/account" ||
    pathname.startsWith("/ai-key") ||
    pathname.startsWith("/ai/") ||
    pathname.startsWith("/decks") ||
    pathname.startsWith("/jobs") ||
    pathname.startsWith("/media/") ||
    pathname.startsWith("/stock/")
  ) {
    return true;
  }
  if (pathname === "/settings" && method !== "GET") return true;
  if (pathname.startsWith("/auth/")) return true;
  return false;
}

export default {
  async fetch(request: Request, env: ApiEnv): Promise<Response> {
    const url = new URL(request.url);
    if (!isApiPath(url.pathname, request.method) && env.ASSETS) {
      return env.ASSETS.fetch(request);
    }
    return app.fetch(request, env);
  },
  queue,
  scheduled,
};
