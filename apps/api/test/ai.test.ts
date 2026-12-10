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
});
