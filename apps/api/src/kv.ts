import type { ApiEnv, KvLike } from "./types.ts";

/** In-memory KV for local dev/tests (honors expirationTtl like Cloudflare KV). */
export class InMemoryKv implements KvLike {
  private map = new Map<string, { value: string; expiresAt: number | null }>();

  async get(key: string) {
    const hit = this.map.get(key);
    if (!hit) return null;
    if (hit.expiresAt !== null && hit.expiresAt <= Date.now()) {
      this.map.delete(key);
      return null;
    }
    return hit.value;
  }

  async put(key: string, value: string, options?: { expirationTtl?: number }) {
    this.map.set(key, {
      value,
      expiresAt: options?.expirationTtl ? Date.now() + options.expirationTtl * 1000 : null,
    });
  }

  async delete(key: string) {
    this.map.delete(key);
  }
}

let singleton: InMemoryKv | null = null;

export function getKv(env: ApiEnv | undefined): KvLike {
  if (env?.KV) return env.KV;
  singleton ??= new InMemoryKv();
  return singleton;
}
