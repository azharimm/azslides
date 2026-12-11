import { describe, expect, test } from "bun:test";
import { InMemoryAiStore } from "../src/ai-store.ts";
import { InMemoryAssetBlobStore, InMemoryAssetMetaStore } from "../src/assets-store.ts";
import { createApp } from "../src/auth.ts";
import { InMemoryDeckStore } from "../src/decks-store.ts";
import {
  type JobMessage,
  processJob,
  resolveJobDeps,
  sponsorCredsFromEnv,
} from "../src/job-service.ts";
import { InMemoryKv } from "../src/kv.ts";
import type { ProviderCreds } from "../src/providers.ts";
import {
  downloadStockImage,
  isAllowedStockCdnUrl,
  type StockConfig,
  searchStockPhotos,
} from "../src/stock-service.ts";
import { InMemoryStore } from "../src/store.ts";

const SPONSOR: ProviderCreds = { provider: "openai", apiKey: "sk-sponsor", model: "test-model" };

const openAiText = (text: string) => ({ choices: [{ message: { content: text } }] });

let failGeneration = false;

function generationFetch() {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    void input;
    let user = "";
    try {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        messages?: { role: string; content: string }[];
      };
      user = body.messages?.find((m) => m.role === "user")?.content ?? "";
    } catch {
      user = "";
    }
    let json: unknown;
    if (user.includes('"ping":true')) {
      json = openAiText('{"ok":true}');
    } else if (failGeneration) {
      json = openAiText("not json at all");
    } else if (user.includes("Create an outline")) {
      const count = Number(/exactly (\d+) slides/.exec(user)?.[1] ?? 5);
      json = openAiText(
        JSON.stringify({
          slides: Array.from({ length: count }, (_, i) => ({
            t: `Slide ${i + 1}`,
            purpose: `Purpose ${i + 1}`,
          })),
        }),
      );
    } else if (user.includes("Write the full deck")) {
      const isAutoTheme = user.includes("Theme: auto");
      json = openAiText(
        JSON.stringify({
          title: "Generated Deck",
          dlang: "en",
          template: isAutoTheme ? "custom" : "minimal",
          ...(isAutoTheme
            ? {
                themeTokens: {
                  mode: "dark",
                  bg: "#0F172A",
                  ink: "#F8FAFC",
                  sub: "#94A3B8",
                  accent: "#38BDF8",
                  radius: "soft",
                  deco: "glow",
                },
              }
            : {}),
          layoutMode: "auto",
          slides: [
            { ly: "cover", t: "Generated Deck", sub: "sub" },
            { ly: "bullets", t: "Slide 2", items: ["one", "two"] },
            { ly: "code", t: "Slide 3", code: "const a = 1" },
            { ly: "diagram", t: "Slide 4", nodes: ["A", "B"], edges: ["goes"] },
            { ly: "end", t: "Thanks" },
          ],
        }),
      );
    } else if (user.includes("Return one slide object")) {
      json = user.includes('layout type "split"')
        ? openAiText(JSON.stringify({ ly: "split", t: "Split revised", items: ["Short point"] }))
        : openAiText(JSON.stringify({ ly: "bullets", t: "Slide 2 revised", items: ["one"] }));
    } else {
      json = openAiText('{"ok":true}');
    }
    return new Response(JSON.stringify(json), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;
}

interface Harness {
  app: ReturnType<typeof createApp>;
  kv: InMemoryKv;
  deckStore: InMemoryDeckStore;
  aiStore: InMemoryAiStore;
  assetMeta: InMemoryAssetMetaStore;
  assetBlob: InMemoryAssetBlobStore;
  sent: JobMessage[];
  runJob: (jobId: string) => Promise<void>;
}

interface MakeHarnessOpts {
  fetchFn?: typeof fetch;
  stockConfig?: StockConfig;
  stockFetchFn?: typeof fetch;
}

function makeHarness(opts: MakeHarnessOpts = {}): Harness {
  const kv = new InMemoryKv();
  const deckStore = new InMemoryDeckStore();
  const aiStore = new InMemoryAiStore();
  const assetMeta = new InMemoryAssetMetaStore();
  const assetBlob = new InMemoryAssetBlobStore();
  const sent: JobMessage[] = [];
  const fetchFn = opts.fetchFn ?? generationFetch();
  const jobOptions = {
    deckStore,
    aiStore,
    assetMetaStore: assetMeta,
    assetBlobStore: assetBlob,
    kv,
    encryptionSecret: "test-encryption-secret",
    fetchFn,
    stockConfig: opts.stockConfig,
    stockFetchFn: opts.stockFetchFn,
    sponsorCreds: SPONSOR,
    queue: {
      send: async (m: JobMessage) => {
        sent.push(m);
      },
    },
  };
  const options = {
    store: new InMemoryStore(),
    aiStore,
    deckStore,
    assetMetaStore: assetMeta,
    assetBlobStore: assetBlob,
    kv,
    encryptionSecret: "test-encryption-secret",
    allowDevLogin: true,
    aiFetchFn: fetchFn,
    stockConfig: opts.stockConfig,
    stockFetchFn: opts.stockFetchFn,
    sponsorCreds: SPONSOR,
    queue: jobOptions.queue,
  };
  const app = createApp(options);
  const runJob = async (jobId: string) => {
    await processJob(resolveJobDeps(undefined, jobOptions), jobId);
  };
  return { app, kv, deckStore, aiStore, assetMeta, assetBlob, sent, runJob };
}

async function login(app: Harness["app"], email: string) {
  const res = await app.request("/auth/dev-login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email }),
  });
  const cookie = res.headers.getSetCookie().find((c) => c.startsWith("azslides_session=")) ?? "";
  return cookie.split(";")[0] as string;
}

async function activateKey(app: Harness["app"], cookie: string) {
  const res = await app.request("/ai-key/activate", {
    method: "POST",
    headers: { "content-type": "application/json", cookie },
    body: JSON.stringify({ provider: "openai", apiKey: "sk-user", model: "test-model" }),
  });
  expect(res.status).toBe(200);
}

const jsonHeaders = (cookie: string) => ({ "content-type": "application/json", cookie });

describe("decks + jobs (Phase 4)", () => {
  test("BYOK flow: create -> queued -> outline -> edit -> slides -> ready", async () => {
    failGeneration = false;
    const h = makeHarness();
    const cookie = await login(h.app, "a@example.com");
    await activateKey(h.app, cookie);

    const created = await h.app.request("/decks", {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({
        mode: "notes",
        input: "Auth basics\n- passwords\n- sessions",
        audience: "Beginners",
        purpose: "Explain the basics",
        slideCount: 5,
        deckLang: "en",
        template: "minimal",
        layoutMode: "auto",
        source: "byok",
        idempotencyKey: "idem-create-1",
      }),
    });
    expect(created.status).toBe(201);
    const createdBody = await created.json();
    expect(createdBody.job.status).toBe("queued");
    expect(h.sent).toHaveLength(1);
    const deckId = createdBody.deck.id as string;
    const jobId = createdBody.job.id as string;

    // Idempotent replay: same key returns the same deck/job, no extra queue message.
    const replay = await h.app.request("/decks", {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({
        mode: "notes",
        input: "Auth basics",
        slideCount: 5,
        deckLang: "en",
        template: "minimal",
        layoutMode: "auto",
        source: "byok",
        idempotencyKey: "idem-create-1",
      }),
    });
    expect(replay.status).toBe(200);
    expect((await replay.json()).deck.id).toBe(deckId);
    expect(h.sent).toHaveLength(1);

    await h.runJob(jobId);
    const polled = await (await h.app.request(`/jobs/${jobId}`, { headers: { cookie } })).json();
    expect(polled.job.status).toBe("done");
    expect(polled.deck.outline.slides).toHaveLength(5);

    // Outline edit (free, no AI): retitle first content slide.
    const outline = polled.deck.outline;
    outline.slides[1].t = "Edited title";
    const patched = await h.app.request(`/decks/${deckId}`, {
      method: "PATCH",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({ outline }),
    });
    expect(patched.status).toBe(200);
    expect((await patched.json()).deck.outline.slides[1].t).toBe("Edited title");

    const slidesRes = await h.app.request(`/decks/${deckId}/jobs`, {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({ type: "slides", source: "byok", idempotencyKey: "idem-slides-1" }),
    });
    expect(slidesRes.status).toBe(201);
    const slidesBody = await slidesRes.json();
    await h.runJob(slidesBody.job.id);
    const ready = await (await h.app.request(`/decks/${deckId}`, { headers: { cookie } })).json();
    expect(ready.deck.status).toBe("ready");
    expect(ready.deck.content.title).toBe("Generated Deck");
    // BYOK never touches the free ledger.
    expect((await h.aiStore.getLedger(ready.deck.userId)).status).toBe("available");

    // Rename + duplicate + delete.
    const renamed = await h.app.request(`/decks/${deckId}`, {
      method: "PATCH",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({ title: "Renamed Deck" }),
    });
    expect((await renamed.json()).deck.title).toBe("Renamed Deck");

    const dup = await h.app.request(`/decks/${deckId}/duplicate`, {
      method: "POST",
      headers: { cookie },
    });
    expect(dup.status).toBe(201);
    const dupBody = await dup.json();
    expect(dupBody.deck.title).toContain("(copy)");
    expect(dupBody.deck.status).toBe("ready");

    const list = await (await h.app.request("/decks", { headers: { cookie } })).json();
    expect(list.decks).toHaveLength(2);
    expect(list.quota.count).toBe(2);

    const del = await h.app.request(`/decks/${deckId}`, { method: "DELETE", headers: { cookie } });
    expect(del.status).toBe(200);
    expect((await h.app.request(`/decks/${deckId}`, { headers: { cookie } })).status).toBe(404);
    expect(
      (await (await h.app.request("/decks", { headers: { cookie } })).json()).quota.count,
    ).toBe(1);
  });

  test("input over 12,000 chars is rejected before any job", async () => {
    const h = makeHarness();
    const cookie = await login(h.app, "a@example.com");
    await activateKey(h.app, cookie);
    const res = await h.app.request("/decks", {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({
        mode: "notes",
        input: "x".repeat(12_001),
        slideCount: 5,
        deckLang: "en",
        template: "minimal",
        layoutMode: "auto",
        source: "byok",
        idempotencyKey: "idem-long",
      }),
    });
    expect(res.status).toBe(400);
    expect((await res.json()).code).toBe("input_too_long");
    expect(h.sent).toHaveLength(0);
    expect(
      (await (await h.app.request("/decks", { headers: { cookie } })).json()).decks,
    ).toHaveLength(0);
  });

  test("decks are isolated per user (IDOR guard)", async () => {
    failGeneration = false;
    const h = makeHarness();
    const cookieA = await login(h.app, "a@example.com");
    await activateKey(h.app, cookieA);
    const created = await (
      await h.app.request("/decks", {
        method: "POST",
        headers: jsonHeaders(cookieA),
        body: JSON.stringify({
          mode: "topic",
          input: "Web auth basics",
          slideCount: 5,
          deckLang: "en",
          template: "minimal",
          layoutMode: "auto",
          source: "byok",
          idempotencyKey: "idem-iso",
        }),
      })
    ).json();
    const cookieB = await login(h.app, "b@example.com");
    expect(
      (await h.app.request(`/decks/${created.deck.id}`, { headers: { cookie: cookieB } })).status,
    ).toBe(404);
    expect(
      (await h.app.request(`/jobs/${created.job.id}`, { headers: { cookie: cookieB } })).status,
    ).toBe(404);
    expect(
      (
        await h.app.request(`/decks/${created.deck.id}/duplicate`, {
          method: "POST",
          headers: { cookie: cookieB },
        })
      ).status,
    ).toBe(404);
    expect(
      (await (await h.app.request("/decks", { headers: { cookie: cookieB } })).json()).decks,
    ).toHaveLength(0);
    expect((await h.app.request("/decks")).status).toBe(401);
  });

  test("free credit: reserved during chain, used once slides are ready, then blocked", async () => {
    failGeneration = false;
    const h = makeHarness();
    const cookie = await login(h.app, "free@example.com");
    const created = await (
      await h.app.request("/decks", {
        method: "POST",
        headers: jsonHeaders(cookie),
        body: JSON.stringify({
          mode: "topic",
          input: "Recursion basics",
          slideCount: 5,
          deckLang: "en",
          template: "lesson",
          layoutMode: "auto",
          source: "free",
          idempotencyKey: "idem-free-1",
        }),
      })
    ).json();
    const userId = created.deck.userId as string;
    expect((await h.aiStore.getLedger(userId)).status).toBe("reserved");

    await h.runJob(created.job.id);
    expect((await h.aiStore.getLedger(userId)).status).toBe("reserved"); // still held for slides

    const slidesRes = await h.app.request(`/decks/${created.deck.id}/jobs`, {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({ type: "slides", source: "free", idempotencyKey: "idem-free-slides" }),
    });
    expect(slidesRes.status).toBe(201);
    await h.runJob((await slidesRes.json()).job.id);
    expect((await h.aiStore.getLedger(userId)).status).toBe("used");
    const usage = await (await h.app.request("/ai/usage", { headers: { cookie } })).json();
    expect(usage.creditStatus).toBe("used");
    expect(usage.dailySpent).toBe(1);

    const second = await h.app.request("/decks", {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({
        mode: "topic",
        input: "Another topic",
        slideCount: 5,
        deckLang: "en",
        template: "minimal",
        layoutMode: "auto",
        source: "free",
        idempotencyKey: "idem-free-2",
      }),
    });
    expect(second.status).toBe(409);
    expect((await second.json()).code).toBe("credit_used");
  });

  test("failed generation releases credit; retry reuses the same job", async () => {
    const h = makeHarness();
    const cookie = await login(h.app, "retry@example.com");
    failGeneration = true;
    const created = await (
      await h.app.request("/decks", {
        method: "POST",
        headers: jsonHeaders(cookie),
        body: JSON.stringify({
          mode: "topic",
          input: "Git branching",
          slideCount: 5,
          deckLang: "en",
          template: "minimal",
          layoutMode: "auto",
          source: "free",
          idempotencyKey: "idem-retry-1",
        }),
      })
    ).json();
    const userId = created.deck.userId as string;
    await h.runJob(created.job.id);
    const failed = await (
      await h.app.request(`/jobs/${created.job.id}`, { headers: { cookie } })
    ).json();
    expect(failed.job.status).toBe("failed");
    expect(failed.job.errorCode).toBe("invalid");
    expect((await h.aiStore.getLedger(userId)).status).toBe("available");

    failGeneration = false;
    const retried = await h.app.request(`/jobs/${created.job.id}/retry`, {
      method: "POST",
      headers: { cookie },
    });
    expect(retried.status).toBe(200);
    const retryBody = await retried.json();
    expect(retryBody.job.id).toBe(created.job.id);
    expect(retryBody.job.attempt).toBe(2);
    expect((await h.aiStore.getLedger(userId)).status).toBe("reserved");
    await h.runJob(retryBody.job.id);
    const done = await (
      await h.app.request(`/jobs/${created.job.id}`, { headers: { cookie } })
    ).json();
    expect(done.job.status).toBe("done");
    expect(done.deck.outline.slides).toHaveLength(5);
  });

  test("cancel releases the reserved free credit", async () => {
    failGeneration = false;
    const h = makeHarness();
    const cookie = await login(h.app, "cancel@example.com");
    const created = await (
      await h.app.request("/decks", {
        method: "POST",
        headers: jsonHeaders(cookie),
        body: JSON.stringify({
          mode: "topic",
          input: "SQL joins",
          slideCount: 5,
          deckLang: "en",
          template: "technical",
          layoutMode: "auto",
          source: "free",
          idempotencyKey: "idem-cancel-1",
        }),
      })
    ).json();
    const userId = created.deck.userId as string;
    const cancelled = await h.app.request(`/jobs/${created.job.id}/cancel`, {
      method: "POST",
      headers: { cookie },
    });
    expect(cancelled.status).toBe(200);
    expect((await h.aiStore.getLedger(userId)).status).toBe("available");
    // A cancelled job never runs later.
    await h.runJob(created.job.id);
    const after = await h.deckStore.getDeck(created.deck.id);
    expect(after?.outline).toBeNull();
  });

  test("20-deck quota blocks create and duplicate", async () => {
    failGeneration = false;
    const h = makeHarness();
    const cookie = await login(h.app, "quota@example.com");
    await activateKey(h.app, cookie);
    const first = await (
      await h.app.request("/decks", {
        method: "POST",
        headers: jsonHeaders(cookie),
        body: JSON.stringify({
          mode: "topic",
          input: "Quota deck",
          slideCount: 5,
          deckLang: "en",
          template: "minimal",
          layoutMode: "auto",
          source: "byok",
          idempotencyKey: "idem-quota-0",
        }),
      })
    ).json();
    for (let i = 1; i < 20; i++) {
      const res = await h.app.request(`/decks/${first.deck.id}/duplicate`, {
        method: "POST",
        headers: { cookie },
      });
      expect(res.status).toBe(201);
    }
    const overflow = await h.app.request(`/decks/${first.deck.id}/duplicate`, {
      method: "POST",
      headers: { cookie },
    });
    expect(overflow.status).toBe(409);
    expect((await overflow.json()).code).toBe("deck_limit");
    const createOverflow = await h.app.request("/decks", {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({
        mode: "topic",
        input: "One too many",
        slideCount: 5,
        deckLang: "en",
        template: "minimal",
        layoutMode: "auto",
        source: "byok",
        idempotencyKey: "idem-quota-21",
      }),
    });
    expect(createOverflow.status).toBe(409);
  });

  test("slides job without outline is rejected; regen outline requires BYOK", async () => {
    failGeneration = false;
    const h = makeHarness();
    const cookie = await login(h.app, "guard@example.com");
    const created = await (
      await h.app.request("/decks", {
        method: "POST",
        headers: jsonHeaders(cookie),
        body: JSON.stringify({
          mode: "topic",
          input: "Guard rails",
          slideCount: 5,
          deckLang: "en",
          template: "minimal",
          layoutMode: "auto",
          source: "free",
          idempotencyKey: "idem-guard-1",
        }),
      })
    ).json();
    const noOutline = await h.app.request(`/decks/${created.deck.id}/jobs`, {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({ type: "slides", source: "free", idempotencyKey: "idem-guard-slides" }),
    });
    expect(noOutline.status).toBe(409);
    expect((await noOutline.json()).code).toBe("no_outline");

    await h.runJob(created.job.id);
    const regenFree = await h.app.request(`/decks/${created.deck.id}/jobs`, {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({ type: "outline", source: "free", idempotencyKey: "idem-guard-regen" }),
    });
    expect(regenFree.status).toBe(409);
    expect((await regenFree.json()).code).toBe("byok_required");
  });
});

async function makeReadyDeck(h: Harness, email: string, idemPrefix: string) {
  failGeneration = false;
  const cookie = await login(h.app, email);
  await activateKey(h.app, cookie);
  const created = await (
    await h.app.request("/decks", {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({
        mode: "notes",
        input: "Auth basics\n- passwords\n- sessions",
        slideCount: 5,
        deckLang: "en",
        template: "minimal",
        layoutMode: "auto",
        source: "byok",
        idempotencyKey: `${idemPrefix}-create`,
      }),
    })
  ).json();
  await h.runJob(created.job.id);
  const slidesRes = await h.app.request(`/decks/${created.deck.id}/jobs`, {
    method: "POST",
    headers: jsonHeaders(cookie),
    body: JSON.stringify({
      type: "slides",
      source: "byok",
      idempotencyKey: `${idemPrefix}-slides`,
    }),
  });
  const slidesBody = await slidesRes.json();
  await h.runJob(slidesBody.job.id);
  const deck = await (
    await h.app.request(`/decks/${created.deck.id}`, { headers: { cookie } })
  ).json();
  return { cookie, deckId: created.deck.id as string, content: deck.deck.content };
}

describe("editor + AI revise (Phase 5)", () => {
  test("PATCH content saves manual edits and rejects broken structure", async () => {
    const h = makeHarness();
    const { cookie, deckId, content } = await makeReadyDeck(h, "ed@example.com", "ed1");

    const broken = structuredClone(content);
    broken.slides[0] = { ly: "bullets", t: "No cover", items: ["x"] };
    const bad = await h.app.request(`/decks/${deckId}`, {
      method: "PATCH",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({ content: broken }),
    });
    expect(bad.status).toBe(400);
    expect((await bad.json()).code).toBe("invalid_content");

    const edited = structuredClone(content);
    edited.title = "Editor Title XYZ";
    edited.slides[1] = { ...edited.slides[1], t: "Edited Slide Title", notes: "edited notes" };
    const ok = await h.app.request(`/decks/${deckId}`, {
      method: "PATCH",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({ content: edited }),
    });
    expect(ok.status).toBe(200);
    const okBody = await ok.json();
    expect(okBody.deck.title).toBe("Editor Title XYZ");
    expect(okBody.deck.content.slides[1].t).toBe("Edited Slide Title");
    expect(okBody.deck.content.slides[1].notes).toBe("edited notes");
  });

  test("revise: BYOK suggestion, stale guard, apply with snapshot, undo", async () => {
    const h = makeHarness();
    const { cookie, deckId, content } = await makeReadyDeck(h, "rev@example.com", "rev1");

    const create = await h.app.request(`/decks/${deckId}/jobs`, {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({
        type: "revise",
        source: "byok",
        slideIndex: 1,
        action: "shorten",
        idempotencyKey: "rev1-job",
      }),
    });
    expect(create.status).toBe(201);
    const job = (await create.json()).job;
    await h.runJob(job.id);
    const polled = await (await h.app.request(`/jobs/${job.id}`, { headers: { cookie } })).json();
    expect(polled.job.status).toBe("done");
    expect(polled.job.payload.resultSlide.t).toBe("Slide 2 revised");
    expect(polled.job.payload.resultSlide.ly).toBe("bullets");

    // Manual edit while AI was working makes the suggestion stale.
    const manual = structuredClone(content);
    manual.slides[1] = { ...manual.slides[1], t: "Manual Title" };
    await h.app.request(`/decks/${deckId}`, {
      method: "PATCH",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({ content: manual }),
    });
    const stale = await h.app.request(`/decks/${deckId}/apply-revision`, {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({ jobId: job.id }),
    });
    expect(stale.status).toBe(409);
    expect((await stale.json()).code).toBe("stale_suggestion");

    const applied = await h.app.request(`/decks/${deckId}/apply-revision`, {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({ jobId: job.id, force: true }),
    });
    expect(applied.status).toBe(200);
    const appliedBody = await applied.json();
    expect(appliedBody.deck.content.slides[1].t).toBe("Slide 2 revised");
    expect(appliedBody.deck.snapshot).not.toBeNull();
    expect(appliedBody.deck.snapshot.slides[1].t).toBe("Manual Title");

    // Applying twice is refused.
    const again = await h.app.request(`/decks/${deckId}/apply-revision`, {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({ jobId: job.id, force: true }),
    });
    expect(again.status).toBe(409);
    expect((await again.json()).code).toBe("already_applied");

    const undone = await h.app.request(`/decks/${deckId}/undo-revision`, {
      method: "POST",
      headers: { cookie },
    });
    expect(undone.status).toBe(200);
    const undoBody = await undone.json();
    expect(undoBody.deck.content.slides[1].t).toBe("Manual Title");
    expect(undoBody.deck.snapshot).toBeNull();

    const undoAgain = await h.app.request(`/decks/${deckId}/undo-revision`, {
      method: "POST",
      headers: { cookie },
    });
    expect(undoAgain.status).toBe(409);
  });

  test("revise guards: BYOK required, custom instruction limits, slide range, isolation", async () => {
    const h = makeHarness();
    const { cookie, deckId } = await makeReadyDeck(h, "guard5@example.com", "g5");

    const free = await h.app.request(`/decks/${deckId}/jobs`, {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({
        type: "revise",
        source: "free",
        slideIndex: 1,
        action: "shorten",
        idempotencyKey: "g5-free",
      }),
    });
    expect(free.status).toBe(409);
    expect((await free.json()).code).toBe("byok_required");

    const noInstr = await h.app.request(`/decks/${deckId}/jobs`, {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({
        type: "revise",
        source: "byok",
        slideIndex: 1,
        action: "custom",
        idempotencyKey: "g5-noinstr",
      }),
    });
    expect(noInstr.status).toBe(400);

    const longInstr = await h.app.request(`/decks/${deckId}/jobs`, {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({
        type: "revise",
        source: "byok",
        slideIndex: 1,
        action: "custom",
        instruction: "x".repeat(201),
        idempotencyKey: "g5-long",
      }),
    });
    expect(longInstr.status).toBe(400);

    const badIdx = await h.app.request(`/decks/${deckId}/jobs`, {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({
        type: "revise",
        source: "byok",
        slideIndex: 99,
        action: "clarify",
        idempotencyKey: "g5-idx",
      }),
    });
    expect(badIdx.status).toBe(400);

    const cookieB = await login(h.app, "other5@example.com");
    const isoApply = await h.app.request(`/decks/${deckId}/apply-revision`, {
      method: "POST",
      headers: jsonHeaders(cookieB),
      body: JSON.stringify({ jobId: "job_whatever", force: true }),
    });
    expect(isoApply.status).toBe(404);
    const isoUndo = await h.app.request(`/decks/${deckId}/undo-revision`, {
      method: "POST",
      headers: { cookie: cookieB },
    });
    expect(isoUndo.status).toBe(404);
  });

  test("PPTX built from an editor-edited deck carries the edited text", async () => {
    const h = makeHarness();
    const { cookie, deckId, content } = await makeReadyDeck(h, "pptx5@example.com", "p5");
    const edited = structuredClone(content);
    edited.slides[1] = {
      ...edited.slides[1],
      t: "GoldenEditedTitle",
      notes: "golden edited notes",
    };
    const patched = await h.app.request(`/decks/${deckId}`, {
      method: "PATCH",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({ content: edited }),
    });
    expect(patched.status).toBe(200);

    const { deckToPptxBytes } = await import("../../../packages/pptx/src/index.ts");
    const stored = await h.deckStore.getDeck(deckId);
    expect(stored?.content?.slides[1]?.t).toBe("GoldenEditedTitle");
    if (!stored?.content) throw new Error("edited deck missing from store");
    const bytes = await deckToPptxBytes(stored.content);
    expect(bytes.length).toBeGreaterThan(10_000);
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    const raw = new TextDecoder().decode(bytes);
    expect(raw).toContain("GoldenEditedTitle");
    expect(raw).toContain("golden edited notes");
  });

  test("sponsorCredsFromEnv defaults Token Harbor baseUrl when TOKEN_HARBOR_API_KEY is set", () => {
    expect(sponsorCredsFromEnv({})).toBeNull();
    expect(
      sponsorCredsFromEnv({
        TOKEN_HARBOR_API_KEY: "thk_test",
      }),
    ).toEqual({
      provider: "openai-compatible",
      apiKey: "thk_test",
      model: "deepseek-v4.1-flash:free",
      baseUrl: "https://tokenharbor.ai/v1",
      accountId: undefined,
    });
    expect(
      sponsorCredsFromEnv({
        TOKEN_HARBOR_API_KEY: "thk_test",
        FREE_MODEL: "gpt-6-luna",
      }),
    ).toEqual({
      provider: "openai-compatible",
      apiKey: "thk_test",
      model: "gpt-6-luna",
      baseUrl: "https://tokenharbor.ai/v1",
      accountId: undefined,
    });
  });

  test("Phase V1: auto theme flow + library template & custom themeTokens patch", async () => {
    const h = makeHarness();
    const cookie = await login(h.app, "themev1@example.com");
    await activateKey(h.app, cookie);

    const created = await (
      await h.app.request("/decks", {
        method: "POST",
        headers: jsonHeaders(cookie),
        body: JSON.stringify({
          mode: "topic",
          input: "Ocean Architecture",
          slideCount: 5,
          deckLang: "en",
          template: "auto",
          layoutMode: "auto",
          source: "byok",
          idempotencyKey: "v1-create",
        }),
      })
    ).json();
    expect(created.deck.template).toBe("auto");
    await h.runJob(created.job.id);

    const slidesRes = await (
      await h.app.request(`/decks/${created.deck.id}/jobs`, {
        method: "POST",
        headers: jsonHeaders(cookie),
        body: JSON.stringify({
          type: "slides",
          source: "byok",
          idempotencyKey: "v1-slides",
        }),
      })
    ).json();
    await h.runJob(slidesRes.job.id);

    const ready = await (
      await h.app.request(`/decks/${created.deck.id}`, { headers: { cookie } })
    ).json();
    expect(ready.deck.template).toBe("custom");
    expect(ready.deck.content.template).toBe("custom");
    expect(ready.deck.content.themeTokens.bg).toBe("#0F172A");

    // Switch to extended library preset -> strips themeTokens cleanly.
    const toOcean = await h.app.request(`/decks/${created.deck.id}`, {
      method: "PATCH",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({ template: "ocean" }),
    });
    expect(toOcean.status).toBe(200);
    const oceanBody = await toOcean.json();
    expect(oceanBody.deck.template).toBe("ocean");
    expect(oceanBody.deck.content.themeTokens).toBeUndefined();

    // Patch custom themeTokens -> normalizes contrast and switches template to "custom".
    const toCustom = await h.app.request(`/decks/${created.deck.id}`, {
      method: "PATCH",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({
        themeTokens: {
          mode: "light",
          bg: "#FFFFFF",
          ink: "#FAFAFA",
          sub: "#EEEEEE",
          accent: "#2563EB",
          radius: "pill",
          deco: "strip",
        },
      }),
    });
    expect(toCustom.status).toBe(200);
    const customBody = await toCustom.json();
    expect(customBody.deck.template).toBe("custom");
    expect(customBody.deck.content.themeTokens.ink).not.toBe("#FAFAFA");
  });

  test("Phase V3: asset upload magic-bytes guard, IDOR, limits, duplicate cloning, and revise media preservation", async () => {
    const h = makeHarness();
    const { cookie, deckId, content } = await makeReadyDeck(h, "media-owner@example.com", "v3m");
    const cookieOther = await login(h.app, "media-other@example.com");

    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
      0x52,
    ]);
    const jpgBytes = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01,
    ]);
    const webpBytes = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38,
      0x20,
    ]);

    const upload = async (bytes: Uint8Array, name: string, type: string, c = cookie) => {
      const form = new FormData();
      form.append("file", new File([bytes.slice()], name, { type }));
      return h.app.request(`/decks/${deckId}/assets`, {
        method: "POST",
        headers: { cookie: c },
        body: form,
      });
    };

    // SVG must be rejected even if claimed as image/png.
    const svgRes = await upload(
      new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'),
      "evil.png",
      "image/png",
    );
    expect(svgRes.status).toBe(400);
    expect(await svgRes.json()).toMatchObject({ code: "invalid_image_type" });

    // Oversized > 2 MiB rejected.
    const bigRes = await upload(new Uint8Array(2 * 1024 * 1024 + 16), "big.jpg", "image/jpeg");
    expect(bigRes.status).toBe(413);

    // Valid PNG upload succeeds and updates quota.
    const pngRes = await upload(pngBytes, "hero.png", "image/png");
    expect(pngRes.status).toBe(201);
    const pngBody = await pngRes.json();
    expect(pngBody.asset.mime).toBe("image/png");
    expect(pngBody.asset.url).toBe(`/media/${pngBody.asset.id}`);
    expect(pngBody.quota.bytes).toBeGreaterThanOrEqual(pngBytes.byteLength);

    // Valid JPEG & WebP uploads succeed.
    expect((await upload(jpgBytes, "pic.jpg", "image/jpeg")).status).toBe(201);
    expect((await upload(webpBytes, "pic.webp", "image/webp")).status).toBe(201);

    // Serving /media/:assetId returns private cached binary to owner only.
    const mediaOk = await h.app.request(`/media/${pngBody.asset.id}`, { headers: { cookie } });
    expect(mediaOk.status).toBe(200);
    expect(mediaOk.headers.get("content-type")).toBe("image/png");
    expect(mediaOk.headers.get("cache-control")).toBe("private, max-age=3600");
    expect(mediaOk.headers.get("content-security-policy")).toBe("default-src 'none'");

    const mediaAnon = await h.app.request(`/media/${pngBody.asset.id}`);
    expect(mediaAnon.status).toBe(401);
    const mediaOther = await h.app.request(`/media/${pngBody.asset.id}`, {
      headers: { cookie: cookieOther },
    });
    expect(mediaOther.status).toBe(404);

    // Attach media to slide 1 (converted to split) and slide 0 (cover).
    const patchedDeck = {
      ...content,
      slides: content.slides.map((s: Record<string, unknown>, idx: number) =>
        idx === 0
          ? {
              ...s,
              media: { assetId: pngBody.asset.id, alt: "Hero", position: "right" as const },
            }
          : idx === 1
            ? {
                ly: "split" as const,
                t: "Split slide",
                items: ["Point A", "Point B"],
                notes: "Keep me",
                media: {
                  assetId: pngBody.asset.id,
                  alt: "Diagram photo",
                  caption: "Arch",
                  position: "left" as const,
                  fit: "contain" as const,
                },
              }
            : s,
      ),
    };
    const patchRes = await h.app.request(`/decks/${deckId}`, {
      method: "PATCH",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({ content: patchedDeck }),
    });
    expect(patchRes.status).toBe(200);

    // Duplicate deck clones referenced asset independently.
    const dupRes = await h.app.request(`/decks/${deckId}/duplicate`, {
      method: "POST",
      headers: { cookie },
    });
    expect(dupRes.status).toBe(201);
    const dupBody = await dupRes.json();
    const clonedAssetId = dupBody.deck.content.slides[0].media.assetId;
    expect(clonedAssetId).not.toBe(pngBody.asset.id);
    const clonedMediaRes = await h.app.request(`/media/${clonedAssetId}`, { headers: { cookie } });
    expect(clonedMediaRes.status).toBe(200);

    // AI revise preserves attached media on split slide.
    const revJob = await (
      await h.app.request(`/decks/${deckId}/jobs`, {
        method: "POST",
        headers: jsonHeaders(cookie),
        body: JSON.stringify({
          type: "revise",
          source: "byok",
          slideIndex: 1,
          action: "shorten",
          idempotencyKey: "v3-rev-media",
        }),
      })
    ).json();
    await h.runJob(revJob.job.id);
    const revStatus = await (
      await h.app.request(`/jobs/${revJob.job.id}`, { headers: { cookie } })
    ).json();
    expect(revStatus.job.status).toBe("done");
    expect(revStatus.job.payload.resultSlide.media).toMatchObject({
      assetId: pngBody.asset.id,
      alt: "Diagram photo",
    });

    // Fill up remaining slots up to 8 assets/deck and verify 9th is blocked.
    for (let i = 3; i < 8; i++) {
      expect((await upload(jpgBytes, `extra-${i}.jpg`, "image/jpeg")).status).toBe(201);
    }
    const ninth = await upload(jpgBytes, "ninth.jpg", "image/jpeg");
    expect(ninth.status).toBe(409);
    expect(await ninth.json()).toMatchObject({ code: "asset_limit" });

    // Deleting an asset removes it from /media/:id and frees a slot.
    const delRes = await h.app.request(`/decks/${deckId}/assets/${pngBody.asset.id}`, {
      method: "DELETE",
      headers: { cookie },
    });
    expect(delRes.status).toBe(200);
    expect(
      (await h.app.request(`/media/${pngBody.asset.id}`, { headers: { cookie } })).status,
    ).toBe(404);
    // Cloned deck's asset remains intact after original asset deletion.
    expect((await h.app.request(`/media/${clonedAssetId}`, { headers: { cookie } })).status).toBe(
      200,
    );
  });

  test("Phase V4: stock service fallback, SSRF guard, search/import routes, auto-fill, and graceful layout fallback", async () => {
    const validJpg = new Uint8Array([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01,
    ]);
    const svgBytes = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');

    // SSRF allowlist rejects non-HTTPS, localhost, internal IPs, and non-CDN hosts.
    expect(isAllowedStockCdnUrl("https://images.unsplash.com/photo-1?w=1280", "unsplash")).toBe(
      true,
    );
    expect(isAllowedStockCdnUrl("https://images.pexels.com/photos/1/p.jpeg?w=1280", "pexels")).toBe(
      true,
    );
    expect(isAllowedStockCdnUrl("http://images.unsplash.com/photo-1", "unsplash")).toBe(false);
    expect(isAllowedStockCdnUrl("https://169.254.169.254/latest", "unsplash")).toBe(false);
    expect(isAllowedStockCdnUrl("https://evil.example/photo.jpg", "pexels")).toBe(false);
    expect(isAllowedStockCdnUrl("https://images.unsplash.com:8443/photo-1", "unsplash")).toBe(
      false,
    );

    // Unconfigured search reports configured: false cleanly.
    const unconf = await searchStockPhotos({}, "modern office");
    expect(unconf.configured).toBe(false);
    expect(unconf.photos).toEqual([]);

    // Fallback: Unsplash returns 429 rate-limit -> automatically falls back to Pexels.
    let unsplashCalls = 0;
    let pexelsCalls = 0;
    const fallbackFetch = (async (input: string | URL | Request) => {
      const u = String(input);
      if (u.startsWith("https://api.unsplash.com/search/photos")) {
        unsplashCalls++;
        return new Response("rate limit", { status: 429 });
      }
      if (u.startsWith("https://api.pexels.com/v1/search")) {
        pexelsCalls++;
        return new Response(
          JSON.stringify({
            photos: [
              {
                id: 901,
                width: 1920,
                height: 1080,
                alt: "Team working on laptop",
                photographer: "Ayu Pratama",
                src: {
                  medium: "https://images.pexels.com/photos/901/pexels-photo-901.jpeg?w=400",
                  original: "https://images.pexels.com/photos/901/pexels-photo-901.jpeg",
                },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (u.startsWith("https://images.pexels.com/photos/901/")) {
        return new Response(validJpg.slice(), { status: 200 });
      }
      if (u.startsWith("https://images.unsplash.com/photo-svg")) {
        return new Response(svgBytes.slice(), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    }) as typeof fetch;

    const kvUnit = new InMemoryKv();
    const fallbackRes = await searchStockPhotos(
      { unsplashAccessKey: "u-key", pexelsApiKey: "p-key" },
      "team laptop",
      { fetchFn: fallbackFetch, kv: kvUnit },
    );
    expect(unsplashCalls).toBe(1);
    expect(pexelsCalls).toBe(1);
    expect(fallbackRes.provider).toBe("pexels");
    expect(fallbackRes.photos[0]?.fetchUrl).toContain("w=1280");
    expect(fallbackRes.photos[0]?.fetchUrl).toContain("auto=compress");
    expect(fallbackRes.photos[0]?.credit).toBe("Ayu Pratama · Pexels");

    // Second identical search hits KV cache without calling upstream again.
    await searchStockPhotos({ unsplashAccessKey: "u-key", pexelsApiKey: "p-key" }, "team laptop", {
      fetchFn: fallbackFetch,
      kv: kvUnit,
    });
    expect(pexelsCalls).toBe(1);

    // Download rejects disguised SVG payloads even on CDN URL.
    expect(
      await downloadStockImage("https://images.unsplash.com/photo-svg", "unsplash", {
        fetchFn: fallbackFetch,
      }),
    ).toBeNull();

    // API + Job Auto-fill integration test with Unsplash primary results.
    const aiSlidesWithImages = [
      { ly: "cover", t: "Green Cities", sub: "Urban plan", imageQuery: "green city skyline" },
      {
        ly: "split",
        t: "Solar Grids",
        items: ["Rooftop panels", "Local storage"],
        imageQuery: "solar panels roof",
      },
      { ly: "code", t: "Telemetry API", code: "const kw = readGrid()" },
      { ly: "media", t: "Transit Hub", sub: "Electric bus depot", imageQuery: "electric bus city" },
      { ly: "end", t: "Thank you" },
    ];
    const aiFetchWithStock = (async (input: string | URL | Request, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as {
        messages?: { role: string; content: string }[];
      };
      const user = body.messages?.find((m) => m.role === "user")?.content ?? "";
      if (user.includes("Create an outline")) {
        return new Response(
          JSON.stringify(
            openAiText(
              JSON.stringify({
                slides: aiSlidesWithImages.map((s) => ({ t: s.t, purpose: "p" })),
              }),
            ),
          ),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (user.includes("Write the full deck")) {
        expect(user).toContain("Stock photos are enabled");
        return new Response(
          JSON.stringify(
            openAiText(
              JSON.stringify({
                title: "Green Cities",
                dlang: "en",
                template: "minimal",
                layoutMode: "auto",
                slides: aiSlidesWithImages,
              }),
            ),
          ),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      return generationFetch()(input, init);
    }) as typeof fetch;

    const downloadPings: string[] = [];
    const unsplashStockFetch = (async (input: string | URL | Request) => {
      const u = String(input);
      if (u.startsWith("https://api.unsplash.com/search/photos")) {
        const q = new URL(u).searchParams.get("query") ?? "city";
        const slug = q.replace(/\s+/g, "-");
        return new Response(
          JSON.stringify({
            results: [
              {
                id: `u-${slug}`,
                width: 1600,
                height: 1000,
                alt_description: `Photo of ${q}`,
                user: {
                  name: "Budi Santoso",
                  username: "budisantoso",
                  links: { html: "https://unsplash.com/@budisantoso" },
                },
                links: {
                  download_location: `https://api.unsplash.com/photos/u-${slug}/download?ixid=123`,
                },
                urls: {
                  small: `https://images.unsplash.com/photo-${slug}?w=400`,
                  raw: `https://images.unsplash.com/photo-${slug}?ixid=123`,
                },
              },
            ],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }
      if (u.startsWith("https://api.unsplash.com/photos/") && u.includes("/download")) {
        downloadPings.push(u);
        return new Response(JSON.stringify({ url: "https://images.unsplash.com/ok" }), {
          status: 200,
          headers: { "content-type": "application/json" },
        });
      }
      if (u.startsWith("https://images.unsplash.com/photo-")) {
        return new Response(validJpg.slice(), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    }) as typeof fetch;

    const h = makeHarness({
      fetchFn: aiFetchWithStock,
      stockConfig: { unsplashAccessKey: "u-key" },
      stockFetchFn: unsplashStockFetch,
    });
    const cookie = await login(h.app, "v4-auto@example.com");

    // /stock/search works for signed-in users and validates query.
    expect((await h.app.request("/stock/search?q=solar")).status).toBe(401);
    expect((await h.app.request("/stock/search?q=", { headers: { cookie } })).status).toBe(400);
    const searchRes = await h.app.request("/stock/search?q=solar%20panels", {
      headers: { cookie },
    });
    expect(searchRes.status).toBe(200);
    const searchBody = await searchRes.json();
    expect(searchBody.configured).toBe(true);
    expect(searchBody.provider).toBe("unsplash");
    expect(searchBody.photos[0].fetchUrl).toContain("w=1280");
    expect(searchBody.photos[0].photographerUrl).toContain("utm_source=AzSlides");
    expect(searchBody.photos[0].photographerUrl).toContain("utm_medium=referral");
    expect(searchBody.photos[0].providerUrl).toContain("utm_source=AzSlides");
    expect(searchBody.photos[0].downloadLocation).toContain("/download?ixid=123");

    // Generate deck -> auto-fills cover, split, and media with stock assets while stripping imageQuery.
    const createRes = await h.app.request("/decks", {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({
        mode: "topic",
        input: "Green cities transition",
        slideCount: 5,
        deckLang: "en",
        template: "minimal",
        layoutMode: "auto",
        source: "free",
        idempotencyKey: "v4-create",
      }),
    });
    expect(createRes.status).toBe(201);
    const { deck, job } = await createRes.json();
    await h.runJob(job.id);
    const slidesJobRes = await h.app.request(`/decks/${deck.id}/jobs`, {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({
        type: "slides",
        source: "free",
        idempotencyKey: "v4-slides",
      }),
    });
    const slidesJob = (await slidesJobRes.json()).job;
    await h.runJob(slidesJob.id);

    const readyDeck = (
      await (await h.app.request(`/decks/${deck.id}`, { headers: { cookie } })).json()
    ).deck;
    expect(readyDeck.status).toBe("ready");
    expect(readyDeck.content.slides[0].media.assetId).toBeTruthy();
    expect(readyDeck.content.slides[0].media.credit).toBe("Budi Santoso · Unsplash");
    expect(readyDeck.content.slides[0].media.hotlinkUrl).toContain("images.unsplash.com");
    expect(readyDeck.content.slides[0].media.creditUrl).toContain("utm_source=AzSlides");
    expect(readyDeck.content.slides[0].media.providerUrl).toContain("utm_source=AzSlides");
    expect(downloadPings.length).toBe(3);
    expect(readyDeck.content.slides[0].imageQuery).toBeUndefined();
    expect(readyDeck.content.slides[1].ly).toBe("split");
    expect(readyDeck.content.slides[1].media.assetId).toBeTruthy();
    expect(readyDeck.content.slides[1].imageQuery).toBeUndefined();
    expect(readyDeck.content.slides[2].ly).toBe("code");
    expect(readyDeck.content.slides[2].media).toBeUndefined();
    expect(readyDeck.content.slides[3].ly).toBe("media");
    expect(readyDeck.content.slides[3].media.assetId).toBeTruthy();

    // Assets list reflects 3 stock assets and /media/:id serves JPEG bytes.
    const assetsBody = await (
      await h.app.request(`/decks/${deck.id}/assets`, { headers: { cookie } })
    ).json();
    expect(assetsBody.assets).toHaveLength(3);
    expect(assetsBody.assets[0].source).toBe("unsplash");
    const firstMedia = await h.app.request(assetsBody.assets[0].url, { headers: { cookie } });
    expect(firstMedia.status).toBe(200);
    expect(firstMedia.headers.get("content-type")).toBe("image/jpeg");

    // POST /decks/:id/assets/stock imports searched photo, rejects SSRF host.
    const ssrfRes = await h.app.request(`/decks/${deck.id}/assets/stock`, {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({
        provider: "unsplash",
        photoId: "evil-1",
        fetchUrl: "https://127.0.0.1/secret.jpg",
      }),
    });
    expect(ssrfRes.status).toBe(400);

    const picked = searchBody.photos[0];
    const importRes = await h.app.request(`/decks/${deck.id}/assets/stock`, {
      method: "POST",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({
        provider: picked.provider,
        photoId: picked.id,
        fetchUrl: picked.fetchUrl,
        downloadLocation: picked.downloadLocation,
        alt: picked.alt,
        credit: picked.credit,
      }),
    });
    expect(importRes.status).toBe(201);
    const importBody = await importRes.json();
    expect(importBody.asset.source).toBe("unsplash");
    expect(importBody.asset.credit).toBe("Budi Santoso · Unsplash");
    expect(importBody.hotlinkUrl).toContain("images.unsplash.com");
    expect(importBody.creditUrl).toContain("utm_source=AzSlides");
    expect(importBody.providerUrl).toContain("utm_source=AzSlides");
    expect(downloadPings.length).toBe(4);
    expect(downloadPings[3]).toContain("ixid=123");

    // Graceful degradation: if stock API fails (429/500) during generation, job still succeeds
    // and unresolved split/media slides downgrade to bullets/callout without broken media.
    const brokenStockFetch = (async (_input: string | URL | Request) =>
      new Response("down", { status: 503 })) as typeof fetch;
    const hFallback = makeHarness({
      fetchFn: aiFetchWithStock,
      stockConfig: { unsplashAccessKey: "u-key" },
      stockFetchFn: brokenStockFetch,
    });
    const cookieFb = await login(hFallback.app, "v4-fb@example.com");
    const fbDeckRes = await hFallback.app.request("/decks", {
      method: "POST",
      headers: jsonHeaders(cookieFb),
      body: JSON.stringify({
        mode: "topic",
        input: "Green cities fallback",
        slideCount: 5,
        deckLang: "en",
        template: "minimal",
        layoutMode: "auto",
        source: "free",
        idempotencyKey: "v4-fb-create",
      }),
    });
    const fbCreated = await fbDeckRes.json();
    await hFallback.runJob(fbCreated.job.id);
    const fbSlidesJob = (
      await (
        await hFallback.app.request(`/decks/${fbCreated.deck.id}/jobs`, {
          method: "POST",
          headers: jsonHeaders(cookieFb),
          body: JSON.stringify({
            type: "slides",
            source: "free",
            idempotencyKey: "v4-fb-slides",
          }),
        })
      ).json()
    ).job;
    await hFallback.runJob(fbSlidesJob.id);

    const fbReady = (
      await (
        await hFallback.app.request(`/decks/${fbCreated.deck.id}`, {
          headers: { cookie: cookieFb },
        })
      ).json()
    ).deck;
    expect(fbReady.status).toBe("ready");
    expect(fbReady.content.slides[0].ly).toBe("cover");
    expect(fbReady.content.slides[0].media).toBeUndefined();
    expect(fbReady.content.slides[0].imageQuery).toBeUndefined();
    expect(fbReady.content.slides[1].ly).toBe("bullets");
    expect(fbReady.content.slides[1].items).toEqual(["Rooftop panels", "Local storage"]);
    expect(fbReady.content.slides[3].ly).toBe("callout");
    expect(fbReady.content.slides[3].highlight).toBe("Electric bus depot");
  });

  test("warningSlides avoids false positives on normal bullets and flags dense 5-row tables with caption", async () => {
    const h = makeHarness();
    const { cookie, deckId, content } = await makeReadyDeck(
      h,
      "warn-heuristic@example.com",
      "warn-h",
    );
    const patched = await h.app.request(`/decks/${deckId}`, {
      method: "PATCH",
      headers: jsonHeaders(cookie),
      body: JSON.stringify({
        content: {
          ...content,
          slides: [
            content.slides[0],
            {
              ly: "bullets",
              t: "Bring Your Own Data",
              p: "No pre-formatting required — upload what you already have.",
              items: [
                "Documents: PDF, Word (DOC/DOCX), PPT/PPTX, TXT",
                "Spreadsheets and tabular files: CSV, XLSX",
                "Images: JPG, PNG",
                "Web articles: visible text from public news and blog pages (not behind paywalls)",
                "YouTube: transcript text extracted from public videos",
                "History: reuse research or data you uploaded before",
              ],
            },
            {
              ly: "table",
              t: "Comparing the Three Plans",
              headers: ["Feature", "Starter", "Plus", "Pro"],
              rows: [
                ["Price per month", "Free", "$14.99", "$39.99"],
                ["AI messages per month", "50", "2,000", "10,000"],
                ["Knowledge base documents", "1", "5", "20"],
                ["Voice call minutes per month", "3 (demo)", "30", "150"],
                ["WhatsApp Connect numbers", "—", "1", "3"],
              ],
              cap: "Custom logo and hidden watermark on Plus and Pro.",
            },
            {
              ly: "quote",
              t: "Core Takeaway",
              quote: "Present clear data instead of fighting slide formatting.",
            },
            content.slides[content.slides.length - 1],
          ],
        },
      }),
    });
    expect(patched.status).toBe(200);
    const body = await patched.json();
    expect(body.deck.warningSlides).toBe(1);
  });
});
