import type { Hono } from "hono";
import { pingProvider } from "./ai-service.ts";
import { type AiStore, getAiStore, todayUtc } from "./ai-store.ts";
import { type ByokContext, deleteByok, loadByok, saveByok, touchByok } from "./byok.ts";
import { isSelfHost } from "./job-service.ts";
import { getKv } from "./kv.ts";
import {
  listProviderModels,
  PROVIDER_IDS,
  type ProviderCreds,
  ProviderError,
  type ProviderErrorCode,
  type ProviderId,
  providerMeta,
} from "./providers.ts";
import { checkRateLimit } from "./rate-limit.ts";
import type { ApiEnv, ApiVariables, KvLike, SessionRecord, UserRecord } from "./types.ts";

export interface AiRouteOptions {
  aiStore?: AiStore;
  kv?: KvLike;
  encryptionSecret?: string;
  fetchFn?: typeof fetch;
  dailyCapDefault?: number;
  selfHost?: boolean;
}

type Vars = ApiVariables;

function errorStatus(code: ProviderErrorCode): 400 | 429 | 502 | 504 {
  switch (code) {
    case "rate":
      return 429;
    case "timeout":
      return 504;
    case "invalid":
    case "truncated":
      return 502;
    default:
      return 400;
  }
}

function parseCreds(
  body: Record<string, unknown>,
  opts: { requireModel?: boolean } = {},
): ProviderCreds | { error: ProviderErrorCode } {
  const provider = body.provider as ProviderId;
  if (!PROVIDER_IDS.includes(provider)) return { error: "config" };
  const apiKey = typeof body.apiKey === "string" ? body.apiKey : "";
  if (!apiKey.trim()) return { error: "rejected" };
  const creds: ProviderCreds = {
    provider,
    apiKey,
    model: typeof body.model === "string" && body.model.trim() ? body.model.trim() : undefined,
    baseUrl:
      typeof body.baseUrl === "string" && body.baseUrl.trim() ? body.baseUrl.trim() : undefined,
    accountId:
      typeof body.accountId === "string" && body.accountId.trim()
        ? body.accountId.trim()
        : undefined,
  };
  const meta = providerMeta(provider);
  if (meta.requiresBaseUrl && !creds.baseUrl) return { error: "config" };
  if (creds.baseUrl) {
    try {
      const parsedUrl = new URL(creds.baseUrl);
      if (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") {
        return { error: "config" };
      }
    } catch {
      return { error: "config" };
    }
  }
  if (meta.requiresAccountId && !creds.accountId && !creds.baseUrl) return { error: "config" };
  if (opts.requireModel !== false && !creds.model && !meta.defaultModel) return { error: "model" };
  return creds;
}

export function registerAiRoutes(
  app: Hono<{ Bindings: ApiEnv; Variables: Vars }>,
  options: AiRouteOptions = {},
) {
  const resolve = (c: { env?: ApiEnv }) => ({
    kv: options.kv ?? getKv(c.env),
    aiStore: options.aiStore ?? getAiStore(c.env?.DB),
    secret: options.encryptionSecret ?? c.env?.KEY_ENCRYPTION_SECRET ?? "",
    fetchFn: options.fetchFn,
  });

  const byokCtx = (c: {
    get(k: "user"): UserRecord | undefined;
    get(k: "session"): SessionRecord | undefined;
  }): ByokContext | null => {
    const user = c.get("user");
    const session = c.get("session");
    if (!user || !session) return null;
    return { userId: user.id, sessionId: session.id, keyEpoch: session.keyEpoch ?? 0 };
  };

  const requireCtx = (c: Parameters<typeof byokCtx>[0]) => {
    const ctx = byokCtx(c);
    return ctx;
  };

  app.post("/ai-key/models", async (c) => {
    const ctx = requireCtx(c);
    if (!ctx) return c.json({ code: "unauthorized" }, 401);
    const { kv } = resolve(c);
    const ip = c.req.header("cf-connecting-ip") ?? c.req.header("x-forwarded-for") ?? "unknown";
    const allowed =
      (await checkRateLimit(kv, `rl:aikey-models-user:${ctx.userId}`, 20)) &&
      (await checkRateLimit(kv, `rl:aikey-ip:${ip}`, 40));
    if (!allowed) return c.json({ code: "rate" }, 429);

    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const parsed = parseCreds(body, { requireModel: false });
    if ("error" in parsed) return c.json({ code: parsed.error }, errorStatus(parsed.error));
    try {
      const models = await listProviderModels(parsed, { fetchFn: resolve(c).fetchFn });
      return c.json({ models });
    } catch (e) {
      const code = e instanceof ProviderError ? e.code : "timeout";
      return c.json({ code }, errorStatus(code));
    }
  });

  app.post("/ai-key/test", async (c) => {
    const ctx = requireCtx(c);
    if (!ctx) return c.json({ code: "unauthorized" }, 401);
    const { kv } = resolve(c);
    const ip = c.req.header("cf-connecting-ip") ?? c.req.header("x-forwarded-for") ?? "unknown";
    const allowed =
      (await checkRateLimit(kv, `rl:aikey-user:${ctx.userId}`, 10)) &&
      (await checkRateLimit(kv, `rl:aikey-ip:${ip}`, 30));
    if (!allowed) return c.json({ code: "rate" }, 429);

    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const parsed = parseCreds(body);
    if ("error" in parsed) return c.json({ code: parsed.error }, errorStatus(parsed.error));
    try {
      await pingProvider(parsed, { fetchFn: resolve(c).fetchFn });
      return c.json({
        ok: true,
        provider: parsed.provider,
        model: parsed.model ?? providerMeta(parsed.provider).defaultModel,
      });
    } catch (e) {
      const code = e instanceof ProviderError ? e.code : "timeout";
      return c.json({ code }, errorStatus(code));
    }
  });

  app.post("/ai-key/activate", async (c) => {
    const ctx = requireCtx(c);
    if (!ctx) return c.json({ code: "unauthorized" }, 401);
    const { kv, secret } = resolve(c);
    if (!secret) return c.json({ code: "config" }, 500);
    const allowed = await checkRateLimit(kv, `rl:aikey-user:${ctx.userId}`, 10);
    if (!allowed) return c.json({ code: "rate" }, 429);

    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const parsed = parseCreds(body);
    if ("error" in parsed) return c.json({ code: parsed.error }, errorStatus(parsed.error));
    try {
      await pingProvider(parsed, { fetchFn: resolve(c).fetchFn });
    } catch (e) {
      const code = e instanceof ProviderError ? e.code : "timeout";
      return c.json({ code }, errorStatus(code));
    }
    const stored = await saveByok(kv, secret, ctx, parsed);
    return c.json({
      active: true,
      provider: parsed.provider,
      model: parsed.model ?? providerMeta(parsed.provider).defaultModel,
      expiresAt: stored.expiresAt,
    });
  });

  app.get("/ai-key", async (c) => {
    const ctx = requireCtx(c);
    if (!ctx) return c.json({ code: "unauthorized" }, 401);
    const { kv, secret } = resolve(c);
    if (!secret) return c.json({ active: false, code: "config" });
    const stored = await loadByok(kv, secret, ctx);
    if (!stored) return c.json({ active: false });
    const touched = await touchByok(kv, secret, ctx, stored);
    return c.json({
      active: true,
      provider: touched.creds.provider,
      model: touched.creds.model ?? providerMeta(touched.creds.provider).defaultModel,
      expiresAt: touched.expiresAt,
    });
  });

  app.post("/ai-key/forget", async (c) => {
    const ctx = requireCtx(c);
    if (!ctx) return c.json({ code: "unauthorized" }, 401);
    const { kv } = resolve(c);
    await deleteByok(kv, ctx);
    const session = c.get("session") as SessionRecord;
    const store = c.get("store") as unknown as {
      bumpKeyEpoch(id: string): Promise<number>;
    };
    const epoch = await store.bumpKeyEpoch(session.id);
    // Delete the new-epoch key too (defensive; nothing should exist there).
    await deleteByok(kv, { ...ctx, keyEpoch: epoch });
    return c.json({ active: false, keyEpoch: epoch });
  });

  app.get("/ai/usage", async (c) => {
    const user = c.get("user") as UserRecord | undefined;
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const { aiStore } = resolve(c);
    const cap = Number(c.env?.DAILY_FREE_CAP_UNITS ?? options.dailyCapDefault ?? 200);
    const ledger = await aiStore.ensureLedger(user.id);
    const daily = await aiStore.getDaily(todayUtc(), Number.isFinite(cap) && cap > 0 ? cap : 200);
    const selfHost = isSelfHost(c.env, options.selfHost);
    return c.json({
      creditStatus: ledger.status,
      dailySpent: daily.spent,
      dailyCap: daily.cap,
      date: daily.date,
      selfHost,
      freeEnabled: !selfHost,
    });
  });

  return app;
}

/** Used by auth logout handlers to purge BYOK for the ending session. */
export async function purgeByokForSession(
  kv: KvLike,
  user: UserRecord,
  session: SessionRecord,
): Promise<void> {
  await deleteByok(kv, {
    userId: user.id,
    sessionId: session.id,
    keyEpoch: session.keyEpoch ?? 0,
  });
}

export { getKv };
