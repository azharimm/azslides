import { describe, expect, test } from "bun:test";
import { createApp } from "../src/auth.ts";
import { buildGoogleAuthUrl, exchangeCodeForUser } from "../src/google.ts";
import { InMemoryStore } from "../src/store.ts";

function makeApp() {
  return createApp({ store: new InMemoryStore(), allowDevLogin: true });
}

function sessionCookie(res: Response): string {
  const all = res.headers.getSetCookie();
  const found = all.find((c) => c.startsWith("azslides_session="));
  if (!found) throw new Error(`no session cookie in: ${all.join(" | ")}`);
  return found.split(";")[0] as string;
}

async function devLogin(app: ReturnType<typeof makeApp>, email: string): Promise<string> {
  const res = await app.request("/auth/dev-login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email }),
  });
  expect(res.status).toBe(200);
  return sessionCookie(res);
}

describe("health", () => {
  test("GET /health", async () => {
    const res = await makeApp().request("/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, phase: 1 });
  });
});

describe("dev login + session isolation (F01)", () => {
  test("sets HttpOnly, SameSite=Lax session cookie", async () => {
    const app = makeApp();
    const res = await app.request("/auth/dev-login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "a@example.com" }),
    });
    const cookie = res.headers.getSetCookie().find((c) => c.startsWith("azslides_session=")) ?? "";
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("SameSite=Lax");
    expect(cookie).toContain("Path=/");
  });

  test("user A token never resolves to user B", async () => {
    const app = makeApp();
    const cookieA = await devLogin(app, "a@example.com");
    const cookieB = await devLogin(app, "b@example.com");

    const meA = await (await app.request("/auth/me", { headers: { cookie: cookieA } })).json();
    const meB = await (await app.request("/auth/me", { headers: { cookie: cookieB } })).json();
    expect(meA.user.email).toBe("a@example.com");
    expect(meB.user.email).toBe("b@example.com");
    expect(meA.user.id).not.toBe(meB.user.id);

    // B changes own language; A unaffected.
    await app.request("/settings", {
      method: "PATCH",
      headers: { "content-type": "application/json", cookie: cookieB },
      body: JSON.stringify({ uiLang: "id" }),
    });
    const meA2 = await (await app.request("/auth/me", { headers: { cookie: cookieA } })).json();
    expect(meA2.user.uiLang).toBe("en");
  });

  test("unauthenticated /auth/me is 401", async () => {
    const res = await makeApp().request("/auth/me");
    expect(res.status).toBe(401);
  });

  test("logout revokes the session immediately", async () => {
    const app = makeApp();
    const cookie = await devLogin(app, "a@example.com");
    await app.request("/auth/logout", { method: "POST", headers: { cookie } });
    const res = await app.request("/auth/me", { headers: { cookie } });
    expect(res.status).toBe(401);
  });

  test("logout-all revokes every session of that user only", async () => {
    const app = makeApp();
    const a1 = await devLogin(app, "a@example.com");
    const a2 = await devLogin(app, "a@example.com");
    const b = await devLogin(app, "b@example.com");
    await app.request("/auth/logout-all", { method: "POST", headers: { cookie: a1 } });
    expect((await app.request("/auth/me", { headers: { cookie: a2 } })).status).toBe(401);
    expect((await app.request("/auth/me", { headers: { cookie: b } })).status).toBe(200);
  });
});

describe("account deletion", () => {
  test("requires exact DELETE or HAPUS confirmation", async () => {
    const app = makeApp();
    const cookie = await devLogin(app, "a@example.com");
    const bad = await app.request("/account", {
      method: "DELETE",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ confirm: "delete" }),
    });
    expect(bad.status).toBe(400);
    expect((await app.request("/auth/me", { headers: { cookie } })).status).toBe(200);

    const ok = await app.request("/account", {
      method: "DELETE",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ confirm: "HAPUS" }),
    });
    expect(ok.status).toBe(200);
    expect((await app.request("/auth/me", { headers: { cookie } })).status).toBe(401);
  });
});

describe("Google OAuth wiring", () => {
  test("returns 503 auth_not_configured without credentials", async () => {
    const res = await makeApp().request("/auth/google");
    expect(res.status).toBe(503);
  });

  test("buildGoogleAuthUrl carries state, scope, redirect", () => {
    const url = new URL(
      buildGoogleAuthUrl(
        {
          clientId: "cid",
          clientSecret: "sec",
          redirectUri: "http://localhost:3000/auth/google/callback",
        },
        "state123",
      ),
    );
    expect(url.hostname).toBe("accounts.google.com");
    expect(url.searchParams.get("state")).toBe("state123");
    expect(url.searchParams.get("scope")).toContain("openid");
    expect(url.searchParams.get("response_type")).toBe("code");
  });

  test("exchangeCodeForUser uses injected fetch (token then userinfo)", async () => {
    const calls: string[] = [];
    const fakeFetch = (async (input: string | URL | Request) => {
      calls.push(String(input));
      if (String(input).includes("oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ access_token: "tok" }), { status: 200 });
      }
      return new Response(JSON.stringify({ sub: "g1", email: "g@example.com", name: "G" }), {
        status: 200,
      });
    }) as typeof fetch;
    const info = await exchangeCodeForUser(
      { clientId: "cid", clientSecret: "sec", redirectUri: "http://localhost/cb" },
      "code1",
      fakeFetch,
    );
    expect(info).toEqual({ sub: "g1", email: "g@example.com", name: "G" });
    expect(calls.length).toBe(2);
  });

  test("callback redirect preserves session cookie for /onboarding and /dashboard", async () => {
    const fakeFetch = (async (input: string | URL | Request) => {
      if (String(input).includes("oauth2.googleapis.com/token")) {
        return new Response(JSON.stringify({ access_token: "tok" }), { status: 200 });
      }
      return new Response(JSON.stringify({ sub: "g-1", email: "u@example.com", name: "User" }), {
        status: 200,
      });
    }) as typeof fetch;
    const app = createApp({ store: new InMemoryStore(), googleFetch: fakeFetch });
    const env = {
      ENV: "production",
      GOOGLE_CLIENT_ID: "cid",
      GOOGLE_CLIENT_SECRET: "sec",
      AUTH_REDIRECT_URI: "https://azslides.azharimm.com/auth/google/callback",
      WEB_ORIGIN: "https://azslides.azharimm.com",
    };

    const start = await app.request("/auth/google", {}, env);
    expect(start.status).toBe(302);
    const stateCookie =
      start.headers
        .getSetCookie()
        .find((c) => c.startsWith("azslides_oauth_state="))
        ?.split(";")[0] ?? "";
    expect(stateCookie).toContain("azslides_oauth_state=");
    const state = new URL(start.headers.get("location") ?? "").searchParams.get("state") ?? "";

    const cb = await app.request(
      `/auth/google/callback?code=code1&state=${state}`,
      { headers: { cookie: stateCookie } },
      env,
    );
    expect(cb.status).toBe(302);
    expect(cb.headers.get("location")).toBe("https://azslides.azharimm.com/onboarding");
    const sesCookie = sessionCookie(cb);
    const allCookies = cb.headers.getSetCookie().join(" | ");
    expect(allCookies).toContain("azslides_oauth_state=;");

    const meRes = await app.request("/auth/me", { headers: { cookie: sesCookie } }, env);
    expect(meRes.status).toBe(200);
    const me = (await meRes.json()) as { user: { email: string; onboardingDone: boolean } };
    expect(me.user.email).toBe("u@example.com");
    expect(me.user.onboardingDone).toBe(false);

    // Finish onboarding, then log in again -> redirects to /dashboard with a valid session cookie.
    const patched = await app.request(
      "/settings",
      {
        method: "PATCH",
        headers: { "content-type": "application/json", cookie: sesCookie },
        body: JSON.stringify({ onboardingDone: true }),
      },
      env,
    );
    expect(patched.status).toBe(200);

    const start2 = await app.request("/auth/google", {}, env);
    const stateCookie2 =
      start2.headers
        .getSetCookie()
        .find((c) => c.startsWith("azslides_oauth_state="))
        ?.split(";")[0] ?? "";
    const state2 = new URL(start2.headers.get("location") ?? "").searchParams.get("state") ?? "";
    const cb2 = await app.request(
      `/auth/google/callback?code=code2&state=${state2}`,
      { headers: { cookie: stateCookie2 } },
      env,
    );
    expect(cb2.status).toBe(302);
    expect(cb2.headers.get("location")).toBe("https://azslides.azharimm.com/dashboard");
    const sesCookie2 = sessionCookie(cb2);
    expect((await app.request("/auth/me", { headers: { cookie: sesCookie2 } }, env)).status).toBe(
      200,
    );
  });

  test("callback handles access_denied and state mismatch while clearing state cookie", async () => {
    const app = createApp({ store: new InMemoryStore() });
    const env = {
      GOOGLE_CLIENT_ID: "cid",
      GOOGLE_CLIENT_SECRET: "sec",
      AUTH_REDIRECT_URI: "https://azslides.azharimm.com/auth/google/callback",
      WEB_ORIGIN: "https://azslides.azharimm.com",
    };

    const denied = await app.request("/auth/google/callback?error=access_denied&state=x", {}, env);
    expect(denied.status).toBe(302);
    expect(denied.headers.get("location")).toBe(
      "https://azslides.azharimm.com/auth?state=cancelled",
    );
    expect(denied.headers.getSetCookie().join(" | ")).toContain("azslides_oauth_state=;");

    const bad = await app.request("/auth/google/callback?code=c&state=wrong", {}, env);
    expect(bad.status).toBe(302);
    expect(bad.headers.get("location")).toBe("https://azslides.azharimm.com/auth?state=error");
    expect(bad.headers.getSetCookie().join(" | ")).toContain("azslides_oauth_state=;");
  });
});
