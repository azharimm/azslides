import type { ProviderCreds } from "./providers.ts";
import { decryptJson, encryptJson } from "./secret.ts";
import type { KvLike } from "./types.ts";

/** Idle lifetime of a BYOK entry: 12 hours of inactivity (sliding on use). */
export const BYOK_TTL_SEC = 12 * 60 * 60;

export interface ByokContext {
  userId: string;
  sessionId: string;
  keyEpoch: number;
}

export interface StoredByok {
  creds: ProviderCreds;
  expiresAt: string;
}

export function byokKey(ctx: ByokContext): string {
  return `byok:${ctx.userId}:${ctx.sessionId}:${ctx.keyEpoch}`;
}

export async function saveByok(
  kv: KvLike,
  secret: string,
  ctx: ByokContext,
  creds: ProviderCreds,
): Promise<StoredByok> {
  const stored: StoredByok = {
    creds,
    expiresAt: new Date(Date.now() + BYOK_TTL_SEC * 1000).toISOString(),
  };
  await kv.put(byokKey(ctx), await encryptJson(secret, stored), {
    expirationTtl: BYOK_TTL_SEC,
  });
  return stored;
}

export async function loadByok(
  kv: KvLike,
  secret: string,
  ctx: ByokContext,
): Promise<StoredByok | null> {
  const raw = await kv.get(byokKey(ctx));
  if (!raw) return null;
  try {
    const stored = await decryptJson<StoredByok>(secret, raw);
    if (new Date(stored.expiresAt).getTime() <= Date.now()) return null;
    return stored;
  } catch {
    return null;
  }
}

/** Sliding idle window: each real use re-arms the 12h TTL. Stated openly in UI copy. */
export async function touchByok(
  kv: KvLike,
  secret: string,
  ctx: ByokContext,
  stored: StoredByok,
): Promise<StoredByok> {
  return saveByok(kv, secret, ctx, stored.creds);
}

export async function deleteByok(kv: KvLike, ctx: ByokContext): Promise<void> {
  await kv.delete(byokKey(ctx));
}
