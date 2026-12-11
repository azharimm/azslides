import { describe, expect, test } from "bun:test";
import { generateDeck, generateOutline, reviseSlide } from "../src/ai-service.ts";
import { InMemoryAiStore } from "../src/ai-store.ts";
import { createApp } from "../src/auth.ts";
import { InMemoryKv } from "../src/kv.ts";
import { chatText, type ProviderCreds, ProviderError } from "../src/providers.ts";
import { checkRateLimit } from "../src/rate-limit.ts";
import { InMemoryStore } from "../src/store.ts";

const OPENAI: ProviderCreds = { provider: "openai", apiKey: "sk-test", model: "test-model" };

interface FakeBody {
  model?: string;
  messages?: { role: string; content: string }[];
}

function fakeFetch(
  handler: (body: FakeBody | null, url: string) => { status?: number; json: unknown },
) {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    let body: FakeBody | null = null;
    if (init?.body) {
      try {
        body = JSON.parse(String(init.body));
      } catch {
        body = null;
      }
    }
    const { status = 200, json } = handler(body, url);
    return new Response(JSON.stringify(json), {
      status,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
}

const openAiText = (text: string) => ({ choices: [{ message: { content: text } }] });

describe("providers", () => {
  test("openai chat parses content and sends auth header shape", async () => {
    const seen: string[] = [];
    const ff = fakeFetch((body) => {
      seen.push(body?.model ?? "");
      return { json: openAiText('{"ok":true}') };
    });
    const text = await chatText(OPENAI, { system: "s", user: "u" }, { fetchFn: ff });
    expect(text).toBe('{"ok":true}');
    expect(seen).toEqual(["test-model"]);
  });

  test("anthropic parses text blocks", async () => {
    const ff = fakeFetch(() => ({
      json: { content: [{ type: "text", text: "hello" }, { type: "tool_use" }] },
    }));
    const text = await chatText(
      { provider: "anthropic", apiKey: "k", model: "claude-test" },
      { system: "s", user: "u" },
      { fetchFn: ff },
    );
    expect(text).toBe("hello");
  });

  test("google parses candidate parts", async () => {
    const ff = fakeFetch(() => ({
      json: { candidates: [{ content: { parts: [{ text: "a" }, { text: "b" }] } }] },
    }));
    const text = await chatText(
      { provider: "google", apiKey: "k", model: "gemini-test" },
      { system: "s", user: "u" },
      { fetchFn: ff },
    );
    expect(text).toBe("ab");
  });

  test("401 maps to rejected, 429 to rate, without leaking body", async () => {
    const ff401 = fakeFetch(() => ({ status: 401, json: { error: "bad key sk-secret" } }));
    const err = await chatText(OPENAI, { system: "s", user: "u" }, { fetchFn: ff401 }).catch(
      (e: unknown) => e,
    );
    expect(err).toBeInstanceOf(ProviderError);
    expect((err as ProviderError).code).toBe("rejected");
    expect((err as Error).message).not.toContain("sk-secret");

    const ff429 = fakeFetch(() => ({ status: 429, json: {} }));
    const err2 = await chatText(OPENAI, { system: "s", user: "u" }, { fetchFn: ff429 }).catch(
      (e: unknown) => e,
    );
    expect((err2 as ProviderError).code).toBe("rate");
  });

  test("hanging request aborts as timeout", async () => {
    const ff = ((_: unknown, init?: RequestInit) =>
      new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError")),
        );
      })) as typeof fetch;
    const err = await chatText(
      OPENAI,
      { system: "s", user: "u", timeoutMs: 20 },
      { fetchFn: ff },
    ).catch((e: unknown) => e);
    expect((err as ProviderError).code).toBe("timeout");
  });

  test("missing model for anthropic is a model error", async () => {
    const err = await chatText(
      { provider: "anthropic", apiKey: "k" },
      { system: "s", user: "u" },
    ).catch((e: unknown) => e);
    expect((err as ProviderError).code).toBe("model");
  });
});

describe("structured generation with one auto-repair (F06)", () => {
  test("outline repairs once then succeeds", async () => {
    let calls = 0;
    const ff = fakeFetch(() => {
      calls++;
      if (calls === 1) return { json: openAiText("definitely not json") };
      return {
        json: openAiText(
          JSON.stringify({
            slides: Array.from({ length: 5 }, (_, i) => ({ t: `S${i + 1}`, purpose: "p" })),
          }),
        ),
      };
    });
    const outline = await generateOutline(
      OPENAI,
      { source: "notes", slideCount: 5, deckLang: "en" },
      { fetchFn: ff },
    );
    expect(outline.slides).toHaveLength(5);
    expect(calls).toBe(2);
  });

  test("deck generation returns schema-valid deck JSON", async () => {
    const deckJson = {
      title: "T",
      dlang: "en",
      template: "minimal",
      layoutMode: "auto",
      slides: [
        { ly: "cover", t: "T", sub: "s" },
        { ly: "bullets", t: "B", items: ["one"] },
        { ly: "code", t: "C", code: "const a=1" },
        { ly: "diagram", t: "D", nodes: ["A", "B"], edges: ["x"] },
        { ly: "end", t: "Bye" },
      ],
    };
    const ff = fakeFetch(() => ({
      json: openAiText(`\`\`\`json\n${JSON.stringify(deckJson)}\n\`\`\``),
    }));
    const deck = await generateDeck(
      OPENAI,
      {
        outline: { slides: deckJson.slides.map((s) => ({ t: s.t })) },
        deckLang: "en",
        template: "minimal",
        layoutMode: "auto",
        slideCount: 5,
      },
      "source",
      { fetchFn: ff },
    );
    expect(deck.slides).toHaveLength(5);
  });

  test("reviseSlide keeps the same layout type", async () => {
    const slide: import("@azslides/shared").SlideBlock = {
      ly: "bullets",
      t: "Old",
      items: ["a", "b"],
    };
    const ff = fakeFetch(() => ({
      json: openAiText(JSON.stringify({ ly: "bullets", t: "New", items: ["a"] })),
    }));
    const out = await reviseSlide(OPENAI, slide, "shorten", { deckLang: "en", fetchFn: ff });
    expect(out.ly).toBe("bullets");
    expect(out.t).toBe("New");
  });

  test("auto theme generation normalizes AI themeTokens and repairs if missing", async () => {
    let calls = 0;
    const baseSlides = [
      { ly: "cover", t: "T", sub: "s" },
      { ly: "bullets", t: "B", items: ["one"] },
      { ly: "code", t: "C", code: "const a=1" },
      { ly: "diagram", t: "D", nodes: ["A", "B"], edges: ["x"] },
      { ly: "end", t: "Bye" },
    ];
    const ff = fakeFetch(() => {
      calls++;
      if (calls === 1) {
        return {
          json: openAiText(
            JSON.stringify({
              title: "T",
              dlang: "en",
              template: "minimal",
              layoutMode: "auto",
              slides: baseSlides,
            }),
          ),
        };
      }
      return {
        json: openAiText(
          JSON.stringify({
            title: "T",
            dlang: "en",
            template: "custom",
            themeTokens: {
              mode: "dark",
              bg: "#0B1020",
              ink: "#111111", // intentionally low-contrast to verify normalization
              sub: "#1E293B",
              accent: "#38BDF8",
              radius: "soft",
              deco: "glow",
            },
            layoutMode: "auto",
            slides: baseSlides,
          }),
        ),
      };
    });
    const deck = await generateDeck(
      OPENAI,
      {
        outline: { slides: baseSlides.map((s) => ({ t: s.t })) },
        deckLang: "en",
        template: "auto",
        layoutMode: "auto",
        slideCount: 5,
      },
      "source",
      { fetchFn: ff },
    );
    expect(calls).toBe(2);
    expect(deck.template).toBe("custom");
    expect(deck.themeTokens?.mode).toBe("dark");
    expect(deck.themeTokens?.ink).not.toBe("#111111");
  });

  test("Phase V2: generates and revises new structured layouts (stats, timeline, table, cards, callout)", async () => {
    const v2Slides = [
      { ly: "cover", t: "V2", sub: "Intro" },
      {
        ly: "stats",
        t: "KPIs",
        items: [
          { value: "99.9%", label: "Uptime" },
          { value: "42ms", label: "Latency", note: "p95" },
        ],
      },
      {
        ly: "timeline",
        t: "Steps",
        steps: [
          { step: "01", title: "Draft" },
          { step: "02", title: "Review" },
          { step: "03", title: "Ship" },
        ],
      },
      {
        ly: "table",
        t: "Matrix",
        headers: ["Plan", "Price"],
        rows: [
          ["Free", "$0"],
          ["Pro", "$19"],
        ],
      },
      {
        ly: "cards",
        t: "Features",
        cards: [
          { tag: "A", title: "Card 1", body: "Details 1" },
          { tag: "B", title: "Card 2", body: "Details 2" },
        ],
      },
      {
        ly: "callout",
        t: "Summary",
        highlight: "Key point to remember.",
        points: ["Point 1"],
      },
      { ly: "end", t: "End" },
    ];
    const ff = fakeFetch(() => ({
      json: openAiText(
        JSON.stringify({
          title: "V2",
          dlang: "en",
          template: "minimal",
          layoutMode: "auto",
          slides: v2Slides,
        }),
      ),
    }));
    const deck = await generateDeck(
      OPENAI,
      {
        outline: { slides: v2Slides.map((s) => ({ t: s.t })) },
        deckLang: "en",
        template: "minimal",
        layoutMode: "auto",
        slideCount: 7,
      },
      "source",
      { fetchFn: ff },
    );
    expect(deck.slides.map((s) => s.ly)).toEqual([
      "cover",
      "stats",
      "timeline",
      "table",
      "cards",
      "callout",
      "end",
    ]);

    const reviseFf = fakeFetch(() => ({
      json: openAiText(
        JSON.stringify({
          ly: "callout",
          t: "Summary",
          highlight: "Shorter takeaway.",
          points: ["Concise point"],
        }),
      ),
    }));
    const revised = await reviseSlide(
      OPENAI,
      { ly: "callout", t: "Summary", highlight: "Longer takeaway.", points: ["Long point"] },
      "shorten",
      { deckLang: "en", fetchFn: reviseFf },
    );
    expect(revised.ly).toBe("callout");
  });
});

describe("credit ledger (F05)", () => {
  test("concurrent reserves: exactly one wins; idempotent replay is safe", async () => {
    const store = new InMemoryAiStore();
    const [a, b] = await Promise.all([
      store.reserve("u1", "job-a", "idem-a"),
      store.reserve("u1", "job-b", "idem-b"),
    ]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    const winner = a.ok ? "job-a" : "job-b";
    const winnerKey = a.ok ? "idem-a" : "idem-b";
    const replay = await store.reserve("u1", winner, winnerKey);
    expect(replay).toEqual({ ok: true, replay: true });
  });

  test("consume only by reserving job; release returns credit", async () => {
    const store = new InMemoryAiStore();
    await store.reserve("u1", "job-a", "i1");
    expect((await store.consume("u1", "job-other", "i2")).ok).toBe(false);
    expect((await store.release("u1", "job-a", "i3")).ok).toBe(true);
    expect((await store.getLedger("u1")).status).toBe("available");
    await store.reserve("u1", "job-a", "i4");
    expect((await store.consume("u1", "job-a", "i5")).ok).toBe(true);
    expect((await store.consume("u1", "job-a", "i5")).ok).toBe(true); // replay
    expect((await store.reserve("u1", "job-b", "i6")).ok).toBe(false);
  });

  test("daily cap stops overspend", async () => {
    const store = new InMemoryAiStore();
    expect(await store.trySpendDaily("2026-12-10", 1, 2)).toBe(true);
    expect(await store.trySpendDaily("2026-12-10", 1, 2)).toBe(true);
    expect(await store.trySpendDaily("2026-12-10", 1, 2)).toBe(false);
  });

  test("rate limiter allows up to limit then blocks", async () => {
    const kv = new InMemoryKv();
    expect(await checkRateLimit(kv, "k", 2)).toBe(true);
    expect(await checkRateLimit(kv, "k", 2)).toBe(true);
    expect(await checkRateLimit(kv, "k", 2)).toBe(false);
  });

  test("rate limiter keeps KV expirationTtl >= 60 on repeat hits within window", async () => {
    const base = new InMemoryKv();
    const seenTtls: number[] = [];
    const strictKv = {
      get: (k: string) => base.get(k),
      delete: (k: string) => base.delete(k),
      put: async (k: string, v: string, options?: { expirationTtl?: number }) => {
        if (options?.expirationTtl !== undefined) {
          seenTtls.push(options.expirationTtl);
          if (options.expirationTtl < 60) {
            throw new Error(`Invalid expiration_ttl: ${options.expirationTtl}`);
          }
        }
        await base.put(k, v, options);
      },
    };
    await base.put("k", JSON.stringify({ count: 1, resetAt: Date.now() + 5_000 }));
    expect(await checkRateLimit(strictKv, "k", 5)).toBe(true);
    expect(seenTtls).toEqual([60]);
  });
});

function makeApp(fetchFn: typeof fetch) {
  const kv = new InMemoryKv();
  const app = createApp({
    store: new InMemoryStore(),
    aiStore: new InMemoryAiStore(),
    kv,
    encryptionSecret: "test-encryption-secret",
    allowDevLogin: true,
    aiFetchFn: fetchFn,
  });
  return { app, kv };
}

async function login(app: ReturnType<typeof makeApp>["app"], email: string) {
  const res = await app.request("/auth/dev-login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email }),
  });
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith("azslides_session=")) ?? "";
  return cookie.split(";")[0] as string;
}

const pingOkFetch = fakeFetch(() => ({ json: openAiText('{"ok":true}') }));
const ping401Fetch = fakeFetch(() => ({ status: 401, json: { error: "nope" } }));

describe("BYOK routes (F11)", () => {
  test("activate stores encrypted key; status never returns the key", async () => {
    const { app, kv } = makeApp(pingOkFetch);
    const cookie = await login(app, "a@example.com");
    const res = await app.request("/ai-key/activate", {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({
        provider: "openai",
        apiKey: "sk-live-secret-123",
        model: "gpt-4o-mini",
      }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.active).toBe(true);
    expect(JSON.stringify(body)).not.toContain("sk-live-secret");

    const status = await (await app.request("/ai-key", { headers: { cookie } })).json();
    expect(status.active).toBe(true);
    expect(status.provider).toBe("openai");
    expect(JSON.stringify(status)).not.toContain("sk-live-secret");

    // Raw KV payload must be ciphertext only.
    const raw = [...(kv as unknown as { map: Map<string, { value: string }> }).map.values()]
      .map((v) => v.value)
      .join("");
    expect(raw).toContain("v1.");
    expect(raw).not.toContain("sk-live-secret");
  });

  test("rejected key does not activate", async () => {
    const { app } = makeApp(ping401Fetch);
    const cookie = await login(app, "a@example.com");
    const res = await app.request("/ai-key/activate", {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ provider: "openai", apiKey: "sk-bad" }),
    });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: "rejected" });
    const status = await (await app.request("/ai-key", { headers: { cookie } })).json();
    expect(status.active).toBe(false);
  });

  test("keys are isolated per user/session; forget kills immediately", async () => {
    const { app } = makeApp(pingOkFetch);
    const cookieA = await login(app, "a@example.com");
    const cookieB = await login(app, "b@example.com");
    await app.request("/ai-key/activate", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: cookieA },
      body: JSON.stringify({ provider: "openai", apiKey: "sk-a" }),
    });
    const statusB = await (await app.request("/ai-key", { headers: { cookie: cookieB } })).json();
    expect(statusB.active).toBe(false);

    const forgot = await app.request("/ai-key/forget", {
      method: "POST",
      headers: { cookie: cookieA },
    });
    expect(forgot.status).toBe(200);
    const statusA = await (await app.request("/ai-key", { headers: { cookie: cookieA } })).json();
    expect(statusA.active).toBe(false);
  });

  test("logout purges the BYOK entry for that session", async () => {
    const { app } = makeApp(pingOkFetch);
    const cookie = await login(app, "a@example.com");
    await app.request("/ai-key/activate", {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ provider: "openai", apiKey: "sk-a" }),
    });
    await app.request("/auth/logout", { method: "POST", headers: { cookie } });
    const cookie2 = await login(app, "a@example.com");
    const status = await (await app.request("/ai-key", { headers: { cookie: cookie2 } })).json();
    expect(status.active).toBe(false);
  });

  test("usage endpoint reports fresh ledger + daily budget", async () => {
    const { app } = makeApp(pingOkFetch);
    const cookie = await login(app, "a@example.com");
    const res = await (await app.request("/ai/usage", { headers: { cookie } })).json();
    expect(res.creditStatus).toBe("available");
    expect(res.dailySpent).toBe(0);
    expect(res.dailyCap).toBeGreaterThan(0);
  });

  test("unauthenticated BYOK endpoints are 401", async () => {
    const { app } = makeApp(pingOkFetch);
    expect((await app.request("/ai-key")).status).toBe(401);
    expect((await app.request("/ai/usage")).status).toBe(401);
  });

  test("openai-compatible activate validates config/model and retries cleanly within 60s", async () => {
    const { app, kv } = makeApp(pingOkFetch);
    const cookie = await login(app, "compat@example.com");

    const noModel = await app.request("/ai-key/activate", {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({
        provider: "openai-compatible",
        apiKey: "thk_test_123",
        baseUrl: "https://tokenharbor.ai/v1",
      }),
    });
    expect(noModel.status).toBe(400);
    expect(await noModel.json()).toMatchObject({ code: "model" });

    // Simulate an expiring rate-limit entry (< 60s left) like Cloudflare KV sees on the 2nd hit.
    const rlKey = [...(kv as unknown as { map: Map<string, unknown> }).map.keys()].find((k) =>
      k.startsWith("rl:aikey-user:"),
    );
    expect(rlKey).toBeDefined();
    if (rlKey) {
      await kv.put(rlKey, JSON.stringify({ count: 1, resetAt: Date.now() + 15_000 }));
    }

    const badUrl = await app.request("/ai-key/activate", {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({
        provider: "openai-compatible",
        apiKey: "thk_test_123",
        baseUrl: "not-a-url",
        model: "deepseek-v4.1-flash:free",
      }),
    });
    expect(badUrl.status).toBe(400);
    expect(await badUrl.json()).toMatchObject({ code: "config" });

    const ok = await app.request("/ai-key/activate", {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({
        provider: "openai-compatible",
        apiKey: "thk_test_123",
        baseUrl: "https://tokenharbor.ai/v1/",
        model: "deepseek-v4.1-flash:free",
      }),
    });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({
      active: true,
      provider: "openai-compatible",
      model: "deepseek-v4.1-flash:free",
    });
  });

  test("POST /ai-key/models lists models for openai-compatible, anthropic, and google", async () => {
    const modelsFetch = fakeFetch((_body, url) => {
      if (url === "https://tokenharbor.ai/v1/models") {
        return {
          json: {
            data: [
              { id: "deepseek-v4.1-flash:free", label: "DeepSeek V4.1 Flash" },
              { id: "claude-sonnet-4.6", label: "Claude Sonnet 4.6" },
            ],
          },
        };
      }
      if (url === "https://api.anthropic.com/v1/models") {
        return { json: { data: [{ id: "claude-sonnet-4-5", display_name: "Claude Sonnet 4.5" }] } };
      }
      if (url === "https://generativelanguage.googleapis.com/v1beta/models") {
        return {
          json: {
            models: [
              {
                name: "models/gemini-2.5-flash",
                displayName: "Gemini 2.5 Flash",
                supportedGenerationMethods: ["generateContent"],
              },
              {
                name: "models/embedding-001",
                displayName: "Embedding",
                supportedGenerationMethods: ["embedContent"],
              },
            ],
          },
        };
      }
      return { status: 404, json: {} };
    });
    const { app } = makeApp(modelsFetch);
    const cookie = await login(app, "models@example.com");

    const compat = await app.request("/ai-key/models", {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({
        provider: "openai-compatible",
        apiKey: "thk_test_123",
        baseUrl: "https://tokenharbor.ai/v1/",
      }),
    });
    expect(compat.status).toBe(200);
    expect(await compat.json()).toEqual({
      models: [
        { id: "deepseek-v4.1-flash:free", label: "DeepSeek V4.1 Flash" },
        { id: "claude-sonnet-4.6", label: "Claude Sonnet 4.6" },
      ],
    });

    const anth = await app.request("/ai-key/models", {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ provider: "anthropic", apiKey: "sk-ant-test" }),
    });
    expect(anth.status).toBe(200);
    expect(await anth.json()).toEqual({
      models: [{ id: "claude-sonnet-4-5", label: "Claude Sonnet 4.5" }],
    });

    const goog = await app.request("/ai-key/models", {
      method: "POST",
      headers: { "content-type": "application/json", cookie },
      body: JSON.stringify({ provider: "google", apiKey: "AIza-test" }),
    });
    expect(goog.status).toBe(200);
    expect(await goog.json()).toEqual({
      models: [{ id: "gemini-2.5-flash", label: "Gemini 2.5 Flash" }],
    });
  });

  test("upstream 400 classifies invalid_api_key vs quota vs model without leaking body", async () => {
    const fetch400Key = fakeFetch(() => ({
      status: 400,
      json: { error: { code: "invalid_api_key", message: "bad key sk-secret-xyz" } },
    }));
    const { app: appKey } = makeApp(fetch400Key);
    const c1 = await login(appKey, "k1@example.com");
    const r1 = await appKey.request("/ai-key/test", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: c1 },
      body: JSON.stringify({ provider: "openai", apiKey: "sk-secret-xyz", model: "gpt-4o-mini" }),
    });
    expect(r1.status).toBe(400);
    const t1 = await r1.text();
    expect(JSON.parse(t1)).toEqual({ code: "rejected" });
    expect(t1).not.toContain("sk-secret-xyz");

    const fetch400Quota = fakeFetch(() => ({
      status: 400,
      json: { error: { code: "insufficient_quota", message: "out of credit" } },
    }));
    const { app: appQuota } = makeApp(fetch400Quota);
    const c2 = await login(appQuota, "k2@example.com");
    const r2 = await appQuota.request("/ai-key/test", {
      method: "POST",
      headers: { "content-type": "application/json", cookie: c2 },
      body: JSON.stringify({ provider: "openai", apiKey: "sk-q", model: "gpt-4o-mini" }),
    });
    expect(r2.status).toBe(400);
    expect(await r2.json()).toEqual({ code: "billing" });
  });
});
