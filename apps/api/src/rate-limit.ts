import type { KvLike } from "./types.ts";

interface WindowRecord {
  count: number;
  resetAt: number;
}

/**
 * Fixed-window rate limiter over KV (best-effort under KV's eventual
 * consistency; good enough for beta abuse dampening, Phase 6 hardens).
 * Returns true when the request is allowed.
 */
export async function checkRateLimit(
  kv: KvLike,
  key: string,
  limit: number,
  windowSec = 60,
): Promise<boolean> {
  const now = Date.now();
  const raw = await kv.get(key);
  let rec: WindowRecord = { count: 0, resetAt: now + windowSec * 1000 };
  if (raw) {
    try {
      rec = JSON.parse(raw) as WindowRecord;
    } catch {
      rec = { count: 0, resetAt: now + windowSec * 1000 };
    }
  }
  if (rec.resetAt <= now) rec = { count: 0, resetAt: now + windowSec * 1000 };
  if (rec.count >= limit) return false;
  rec.count += 1;
  const ttl = Math.max(60, Math.ceil((rec.resetAt - now) / 1000));
  await kv.put(key, JSON.stringify(rec), { expirationTtl: ttl });
  return true;
}
