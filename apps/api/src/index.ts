import { createApp } from "./auth.ts";
import { handleJobBatch } from "./job-service.ts";
import type { ApiEnv } from "./types.ts";

export { createApp };

const app = createApp();
export default app;

interface QueueBatchLike {
  messages: { body: unknown; ack(): void; retry(): void }[];
}

/** Cloudflare Queues consumer: outline and slides AI jobs only (Phase 4). */
export async function queue(batch: QueueBatchLike, env: ApiEnv): Promise<void> {
  await handleJobBatch(batch.messages, env);
}
