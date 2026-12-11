import { type Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { purgeByokForSession, registerAiRoutes } from "./ai-routes.ts";
import type { AiStore } from "./ai-store.ts";
import type { AssetBlobStore, AssetMetaStore } from "./assets-store.ts";
import { newId, randomToken, sha256Hex } from "./crypto.ts";
import { registerDeckRoutes } from "./decks-routes.ts";
import type { DeckStore } from "./decks-store.ts";
import {
  buildGoogleAuthUrl,
  exchangeCodeForUser,
  type GoogleUserInfo,
  googleConfigFromEnv,
} from "./google.ts";
import { isSelfHost, type JobQueueLike } from "./job-service.ts";
import { getKv } from "./kv.ts";
import type { ProviderCreds } from "./providers.ts";
import type { StockConfig } from "./stock-service.ts";
import { getStore } from "./store.ts";
import {
  type ApiEnv,
  type KvLike,
  SESSION_COOKIE,
  SESSION_DAYS,
  STATE_COOKIE,
  type UiLang,
  type UserRecord,
  type UserStore,
} from "./types.ts";

export type { ApiVariables } from "./types.ts";

import type { ApiVariables } from "./types.ts";

export interface AppOptions {
  store?: UserStore;
  allowDevLogin?: boolean;
  googleFetch?: typeof fetch;
  aiStore?: AiStore;
  kv?: KvLike;
  encryptionSecret?: string;
  aiFetchFn?: typeof fetch;
  dailyCapDefault?: number;
  deckStore?: DeckStore;
  assetMetaStore?: AssetMetaStore;
  assetBlobStore?: AssetBlobStore;
  queue?: JobQueueLike;
  sponsorCreds?: ProviderCreds | null;
  /** Phase 6: single-owner self-host workspace (env SELF_HOST=true). */
  selfHost?: boolean;
  /** Phase V4: optional stock photo config & fetch override for tests. */
  stockConfig?: StockConfig;
  stockFetchFn?: typeof fetch;
}

const DAY_MS = 24 * 60 * 60 * 1000;

function isHttps(req: Request, env: ApiEnv): boolean {
  return new URL(req.url).protocol === "https:" || env.ENV === "production";
}

function sessionCookieOpts(req: Request, env: ApiEnv) {
  return {
    httpOnly: true,
    sameSite: "Lax" as const,
    path: "/",
    secure: isHttps(req, env),
    maxAge: SESSION_DAYS * 24 * 60 * 60,
  };
}

type ApiContext = Context<{ Bindings: ApiEnv; Variables: ApiVariables }>;

async function issueSession(
  c: ApiContext,
  store: UserStore,
  user: UserRecord,
  env: ApiEnv,
): Promise<void> {
  const token = randomToken(32);
  const now = new Date();
  await store.createSession({
    id: newId("ses"),
    userId: user.id,
    tokenHash: await sha256Hex(token),
    keyEpoch: 0,
    createdAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + SESSION_DAYS * DAY_MS).toISOString(),
    revokedAt: null,
  });
  setCookie(c, SESSION_COOKIE, token, sessionCookieOpts(c.req.raw, env));
}

function webOrigin(env: ApiEnv): string {
  return env.WEB_ORIGIN ?? "http://localhost:5173";
}

function redirectToAuth(c: ApiContext, env: ApiEnv, state: string): Response {
  return c.redirect(`${webOrigin(env)}/auth?state=${state}`, 302);
}

const LANGS: UiLang[] = ["en", "id"];

export function createApp(options: AppOptions = {}) {
  const app = new Hono<{ Bindings: ApiEnv; Variables: ApiVariables }>();

  app.use("*", async (c, next) => {
    const store = options.store ?? getStore(c.env?.DB);
    c.set("store", store);
    const token = getCookie(c, SESSION_COOKIE);
    if (token) {
      const session = await store.findSessionByTokenHash(await sha256Hex(token));
      if (session && new Date(session.expiresAt).getTime() > Date.now()) {
        const user = await store.findUserById(session.userId);
        if (user) {
          c.set("session", session);
          c.set("user", user);
        }
      }
    }
    await next();
    // Phase 6 hardening headers on every API response.
    c.header("X-Content-Type-Options", "nosniff");
    c.header("Referrer-Policy", "no-referrer");
    c.header("X-Frame-Options", "DENY");
    if (!c.res.headers.has("Cache-Control")) c.header("Cache-Control", "no-store");
  });

  const selfHostOf = (env: ApiEnv | undefined) => isSelfHost(env, options.selfHost);

  app.get("/", (c) => c.json({ name: "AzSlides API", phase: 1, selfHost: selfHostOf(c.env) }));
  app.get("/health", (c) =>
    c.json({
      ok: true,
      service: "azslides-api",
      phase: 1,
      selfHost: selfHostOf(c.env),
      mode: selfHostOf(c.env) ? "self-host" : "hosted",
    }),
  );
  // Public UI config: lets the web hide the free-sponsor option in self-host mode.
  app.get("/meta", (c) => {
    const selfHost = selfHostOf(c.env);
    return c.json({ selfHost, freeEnabled: !selfHost });
  });

  // ---- Google OAuth -------------------------------------------------------

  app.get("/auth/google", (c) => {
    const cfg = googleConfigFromEnv(c.env ?? {});
    if (!cfg) return c.json({ code: "auth_not_configured" }, 503);
    const state = randomToken(24);
    setCookie(c, STATE_COOKIE, state, {
      httpOnly: true,
      sameSite: "Lax",
      path: "/auth",
      secure: isHttps(c.req.raw, c.env ?? {}),
      maxAge: 600,
    });
    return c.redirect(buildGoogleAuthUrl(cfg, state));
  });

  app.get("/auth/google/callback", async (c) => {
    const env = c.env ?? {};
    const cfg = googleConfigFromEnv(env);
    if (!cfg) return c.json({ code: "auth_not_configured" }, 503);
    const code = c.req.query("code");
    const state = c.req.query("state");
    const oauthError = c.req.query("error");
    const expectedState = getCookie(c, STATE_COOKIE);
    deleteCookie(c, STATE_COOKIE, { path: "/auth" });
    if (oauthError === "access_denied") {
      return redirectToAuth(c, env, "cancelled");
    }
    if (!code || !state || !expectedState || state !== expectedState) {
      return redirectToAuth(c, env, "error");
    }
    let info: GoogleUserInfo;
    try {
      info = await exchangeCodeForUser(cfg, code, options.googleFetch ?? fetch);
    } catch {
      return redirectToAuth(c, env, "error");
    }
    const store = c.get("store");
    let user = await store.findUserByGoogleSub(info.sub);
    const isNew = !user;
    // Self-host: the first account is the workspace owner; no public registration after.
    if (!user && selfHostOf(env) && (await store.countUsers()) > 0) {
      return redirectToAuth(c, env, "blocked");
    }
    if (!user) {
      user = await store.createUser({
        googleSub: info.sub,
        email: info.email,
        name: info.name ?? null,
        uiLang: c.req.query("lang") === "id" ? "id" : "en",
        deckLang: c.req.query("lang") === "id" ? "id" : "en",
        status: "active",
        onboardingDone: false,
      });
    }
    if (user.status === "blocked") return redirectToAuth(c, env, "blocked");
    await issueSession(c, store, user, env);
    const target = isNew || !user.onboardingDone ? "/onboarding" : "/dashboard";
    return c.redirect(`${webOrigin(env)}${target}`, 302);
  });

  // ---- Dev-only login (local/test; disabled unless explicitly enabled) ---

  app.post("/auth/dev-login", async (c) => {
    const enabled = options.allowDevLogin ?? c.env?.ALLOW_DEV_LOGIN === "true";
    if (!enabled) return c.json({ code: "dev_login_disabled" }, 403);
    const body = (await c.req.json().catch(() => ({}))) as {
      email?: string;
      name?: string;
    };
    const store = c.get("store");
    const selfHost = selfHostOf(c.env);
    if (selfHost) {
      // Single local owner account; the submitted email is ignored on purpose.
      const ownerEmail = c.env?.SELF_HOST_OWNER_EMAIL ?? "owner@selfhost.local";
      const owner = await store.findUserByEmail(ownerEmail);
      if (!owner && (await store.countUsers()) > 0) {
        return c.json({ code: "self_host_owner_exists" }, 403);
      }
      const user =
        owner ??
        (await store.createUser({
          googleSub: null,
          email: ownerEmail,
          name: body.name ?? "Owner",
          uiLang: "en",
          deckLang: "en",
          status: "active",
          onboardingDone: true,
        }));
      await issueSession(c, store, user, c.env ?? {});
      return c.json({ user });
    }
    const email = body.email ?? "demo@example.com";
    const existing = await store.findUserByEmail(email);
    const user =
      existing ??
      (await store.createUser({
        googleSub: null,
        email,
        name: body.name ?? "Demo User",
        uiLang: "en",
        deckLang: "en",
        status: "active",
        onboardingDone: false,
      }));
    await issueSession(c, store, user, c.env ?? {});
    return c.json({ user });
  });

  // ---- Session / account --------------------------------------------------

  app.get("/auth/me", (c) => {
    const user = c.get("user");
    if (!user) return c.json({ code: "unauthorized" }, 401);
    return c.json({ user });
  });

  app.post("/auth/logout", async (c) => {
    const session = c.get("session");
    const user = c.get("user");
    if (session && user) {
      await purgeByokForSession(options.kv ?? getKv(c.env), user, session).catch(() => {});
      await c.get("store").revokeSession(session.id);
    }
    deleteCookie(c, SESSION_COOKIE, { path: "/" });
    return c.json({ ok: true });
  });

  app.post("/auth/logout-all", async (c) => {
    const user = c.get("user");
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const session = c.get("session");
    if (session) {
      await purgeByokForSession(options.kv ?? getKv(c.env), user, session).catch(() => {});
    }
    await c.get("store").revokeAllSessions(user.id);
    deleteCookie(c, SESSION_COOKIE, { path: "/" });
    return c.json({ ok: true });
  });

  app.patch("/settings", async (c) => {
    const user = c.get("user");
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const patch: Partial<UserRecord> = {};
    if (body.uiLang !== undefined) {
      if (!LANGS.includes(body.uiLang as UiLang)) return c.json({ code: "invalid_lang" }, 400);
      patch.uiLang = body.uiLang as UiLang;
    }
    if (body.deckLang !== undefined) {
      if (!LANGS.includes(body.deckLang as UiLang)) return c.json({ code: "invalid_lang" }, 400);
      patch.deckLang = body.deckLang as UiLang;
    }
    if (body.onboardingDone !== undefined) patch.onboardingDone = Boolean(body.onboardingDone);
    const updated = await c.get("store").updateUser(user.id, patch);
    return c.json({ user: updated });
  });

  app.delete("/account", async (c) => {
    const user = c.get("user");
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const body = (await c.req.json().catch(() => ({}))) as { confirm?: string };
    if (body.confirm !== "DELETE" && body.confirm !== "HAPUS") {
      return c.json({ code: "confirm_required", expected: ["DELETE", "HAPUS"] }, 400);
    }
    await c.get("store").deleteUser(user.id);
    deleteCookie(c, SESSION_COOKIE, { path: "/" });
    return c.json({ ok: true });
  });

  registerAiRoutes(app, {
    aiStore: options.aiStore,
    kv: options.kv,
    encryptionSecret: options.encryptionSecret,
    fetchFn: options.aiFetchFn,
    dailyCapDefault: options.dailyCapDefault,
    selfHost: options.selfHost,
  });

  registerDeckRoutes(app, {
    deckStore: options.deckStore,
    assetMetaStore: options.assetMetaStore,
    assetBlobStore: options.assetBlobStore,
    aiStore: options.aiStore,
    kv: options.kv,
    encryptionSecret: options.encryptionSecret,
    fetchFn: options.aiFetchFn,
    dailyCapDefault: options.dailyCapDefault,
    queue: options.queue,
    sponsorCreds: options.sponsorCreds,
    selfHost: options.selfHost,
    stockConfig: options.stockConfig,
    stockFetchFn: options.stockFetchFn,
  });

  return app;
}

export const app = createApp();
export default app;
