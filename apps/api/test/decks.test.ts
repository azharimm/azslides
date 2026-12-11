import { describe, expect, test } from "bun:test";
import { InMemoryAiStore } from "../src/ai-store.ts";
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
      json = openAiText(JSON.stringify({ ly: "bullets", t: "Slide 2 revised", items: ["one"] }));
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
  sent: JobMessage[];
  runJob: (jobId: string) => Promise<void>;
}

function makeHarness(): Harness {
  const kv = new InMemoryKv();
  const deckStore = new InMemoryDeckStore();
  const aiStore = new InMemoryAiStore();
  const sent: JobMessage[] = [];
  const fetchFn = generationFetch();
  const jobOptions = {
    deckStore,
    aiStore,
    kv,
    encryptionSecret: "test-encryption-secret",
    fetchFn,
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
    kv,
    encryptionSecret: "test-encryption-secret",
    allowDevLogin: true,
    aiFetchFn: fetchFn,
    sponsorCreds: SPONSOR,
    queue: jobOptions.queue,
  };
  const app = createApp(options);
  const runJob = async (jobId: string) => {
    await processJob(resolveJobDeps(undefined, jobOptions), jobId);
  };
  return { app, kv, deckStore, aiStore, sent, runJob };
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
});
