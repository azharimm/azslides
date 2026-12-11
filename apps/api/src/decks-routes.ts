import {
  createDeckInputSchema,
  DECK_SOURCES,
  deckSchema,
  isLibraryTemplate,
  LIMITS,
  normalizeThemeTokens,
  outlineEditSchema,
  type SlideBlock,
  themeTokensSchema,
} from "@azslides/shared";
import type { Hono } from "hono";
import { z } from "zod";
import { todayUtc } from "./ai-store.ts";
import {
  type AssetBlobStore,
  type AssetMetaStore,
  type AssetRecord,
  buildAssetStorageKey,
  detectImageMime,
  getAssetBlobStore,
  getAssetMetaStore,
} from "./assets-store.ts";
import { type ByokContext, deleteByok, loadByok } from "./byok.ts";
import { newId } from "./crypto.ts";
import {
  type DeckRecord,
  type DeckStore,
  deckBytes,
  getDeckStore,
  type JobRecord,
  type JobType,
} from "./decks-store.ts";
import {
  enqueueJob,
  ensureFreeReservation,
  type JobDeps,
  type JobRuntimeOptions,
  resolveJobDeps,
  resolveJobQueue,
} from "./job-service.ts";
import { checkRateLimit } from "./rate-limit.ts";
import {
  buildPexelsReferralUrl,
  buildUnsplashReferralUrl,
  downloadStockImage,
  hasStockConfig,
  isAllowedStockCdnUrl,
  isAllowedUnsplashDownloadUrl,
  lookupStockPhoto,
  sanitizeStockQuery,
  searchStockPhotos,
  triggerStockDownload,
} from "./stock-service.ts";
import type { ApiEnv, ApiVariables, SessionRecord, UserRecord } from "./types.ts";

type Vars = ApiVariables;
type App = Hono<{ Bindings: ApiEnv; Variables: Vars }>;

function codeStatus(code: string): 400 | 401 | 404 | 409 | 413 | 429 | 503 {
  switch (code) {
    case "unauthorized":
      return 401;
    case "not_found":
      return 404;
    case "paused":
    case "config":
      return 503;
    case "self_host":
      return 409;
    case "deck_limit":
    case "credit_used":
    case "credit_reserved":
    case "no_key":
    case "byok_required":
    case "no_outline":
    case "already_ready":
    case "not_draft":
    case "job_not_retryable":
    case "not_ready":
    case "no_snapshot":
    case "stale_suggestion":
    case "already_applied":
    case "not_revisable":
    case "asset_limit":
      return 409;
    case "storage_limit":
    case "asset_too_large":
      return 413;
    default:
      return 400;
  }
}

function longSlideCount(deck: DeckRecord): number {
  if (!deck.content) return 0;
  let n = 0;
  for (const s of deck.content.slides) {
    let tooLong = false;
    if (s.ly === "bullets")
      tooLong = s.items.length > 6 || (s.p?.length ?? 0) + s.items.join("").length > 420;
    else if (s.ly === "code") tooLong = s.code.split("\n").length > 18;
    else if (s.ly === "two")
      tooLong = s.cols.reduce((a, c) => a + c.h.length + c.items.join("").length, 0) > 360;
    else if (s.ly === "quote") tooLong = s.quote.length > 280;
    else if (s.ly === "cover" || s.ly === "end") tooLong = (s.sub?.length ?? 0) > 200;
    else if (s.ly === "diagram") tooLong = s.nodes.some((x) => x.length > 28);
    else if (s.ly === "stats")
      tooLong =
        s.items.length > 4 ||
        s.items.some(
          (x) => x.value.length > 18 || x.label.length > 50 || (x.note?.length ?? 0) > 90,
        );
    else if (s.ly === "timeline")
      tooLong =
        s.steps.length > 5 ||
        s.steps.some((x) => x.title.length > 60 || (x.detail?.length ?? 0) > 120);
    else if (s.ly === "table")
      tooLong =
        s.headers.length > 4 ||
        s.rows.length > 5 ||
        s.rows.some((r) => r.some((c) => c.length > 70)) ||
        (s.rows.length >= 5 &&
          (Boolean(s.cap) || s.rows.some((r) => r.some((c) => c.length > 22))));
    else if (s.ly === "cards")
      tooLong =
        s.cards.length > 4 || s.cards.some((c) => c.title.length > 60 || c.body.length > 160);
    else if (s.ly === "callout") tooLong = s.highlight.length > 240 || (s.points?.length ?? 0) > 3;
    else if (s.ly === "split")
      tooLong = s.items.length > 5 || (s.p?.length ?? 0) + s.items.join("").length > 280;
    else if (s.ly === "media") tooLong = (s.sub?.length ?? 0) > 200;
    if (tooLong) n++;
  }
  return n;
}

function publicDeck(deck: DeckRecord, latestJob: JobRecord | null = null) {
  return {
    ...deck,
    sizeBytes: deckBytes(deck),
    creditReserved: deck.creditJobId !== null,
    warningSlides: longSlideCount(deck),
    latestJob,
  };
}

function publicJob(job: JobRecord) {
  return { ...job };
}

function untitledTitle(deckLang: "en" | "id", input: string, mode: "topic" | "notes"): string {
  const firstLine = (mode === "topic" ? input : (input.split("\n").find((l) => l.trim()) ?? input))
    .trim()
    .replace(/\s+/g, " ");
  if (firstLine) return Array.from(firstLine).slice(0, 80).join("");
  return deckLang === "id" ? "Deck tanpa judul" : "Untitled deck";
}

async function ownedDeck(
  deps: JobDeps,
  deckStore: DeckStore,
  user: UserRecord,
  id: string,
): Promise<DeckRecord | null> {
  void deps;
  const deck = await deckStore.getDeck(id);
  if (!deck || deck.deletedAt || deck.userId !== user.id) return null;
  return deck;
}

function publicAsset(a: AssetRecord) {
  return {
    id: a.id,
    deckId: a.deckId,
    mime: a.mime,
    bytes: a.bytes,
    source: a.source,
    credit: a.credit,
    url: `/media/${a.id}`,
    createdAt: a.createdAt,
  };
}

async function quotaOf(deckStore: DeckStore, assetMetaStore: AssetMetaStore, userId: string) {
  const decks = await deckStore.listDecks(userId);
  const activeIds = new Set(decks.map((d) => d.id));
  const assetBytes = await assetMetaStore.sumActiveBytesForUser(userId, activeIds);
  return {
    count: decks.length,
    maxDecks: LIMITS.maxDecks,
    bytes: decks.reduce((a, d) => a + deckBytes(d), 0) + assetBytes,
    maxBytes: LIMITS.maxBytesPerAccount,
  };
}

async function hasActiveByok(
  deps: JobDeps,
  user: UserRecord,
  session: SessionRecord | undefined,
): Promise<boolean> {
  if (!session || !deps.secret) return false;
  const ctx: ByokContext = {
    userId: user.id,
    sessionId: session.id,
    keyEpoch: session.keyEpoch ?? 0,
  };
  return (await loadByok(deps.kv, deps.secret, ctx)) !== null;
}

async function checkSourceAvailable(
  deps: JobDeps,
  user: UserRecord,
  session: SessionRecord | undefined,
  source: "free" | "byok",
): Promise<string | null> {
  if (source === "byok") return (await hasActiveByok(deps, user, session)) ? null : "no_key";
  if (deps.selfHost) return "self_host";
  if (!deps.sponsorCreds) return "config";
  const ledger = await deps.aiStore.getLedger(user.id);
  if (ledger.status === "used") return "credit_used";
  if (ledger.status === "reserved") {
    // A reservation held by this same deck chain is fine; handled by caller.
    return null;
  }
  const daily = await deps.aiStore.getDaily(todayUtc(), deps.dailyCap);
  if (daily.spent >= daily.cap) return "paused";
  return null;
}

export function registerDeckRoutes(app: App, options: JobRuntimeOptions = {}) {
  const resolve = (c: {
    env?: ApiEnv;
  }): {
    deps: JobDeps;
    store: DeckStore;
    assetMeta: AssetMetaStore;
    assetBlob: AssetBlobStore;
  } => {
    const deps = resolveJobDeps(c.env, options);
    const store = options.deckStore ?? deps.deckStore;
    const assetMeta = options.assetMetaStore ?? getAssetMetaStore(c.env?.DB);
    const assetBlob = options.assetBlobStore ?? getAssetBlobStore(c.env);
    void getDeckStore;
    return { deps, store, assetMeta, assetBlob };
  };

  app.get("/decks", async (c) => {
    const user = c.get("user") as UserRecord | undefined;
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const { store, assetMeta } = resolve(c);
    const decks = await store.listDecks(user.id);
    const summaries = await Promise.all(
      decks.map(async (d) => publicDeck(d, await store.latestJobForDeck(d.id))),
    );
    return c.json({ decks: summaries, quota: await quotaOf(store, assetMeta, user.id) });
  });

  app.post("/decks", async (c) => {
    const user = c.get("user") as UserRecord | undefined;
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const session = c.get("session") as SessionRecord | undefined;
    const { deps, store, assetMeta } = resolve(c);
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const idemKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim() : "";
    if (idemKey) {
      const existing = await store.findJobByIdempotency(user.id, idemKey);
      if (existing) {
        const deck = await store.getDeck(existing.deckId);
        if (deck && !deck.deletedAt) {
          return c.json(
            { deck: publicDeck(deck, existing), job: publicJob(existing), replay: true },
            200,
          );
        }
      }
    }
    const parsed = createDeckInputSchema.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const code =
        issue?.message === "input_too_long"
          ? "input_too_long"
          : issue?.message === "input_required"
            ? "input_required"
            : "invalid_input";
      return c.json({ code }, codeStatus(code) === 400 ? 400 : codeStatus(code));
    }
    const input = parsed.data;
    if (!idemKey) return c.json({ code: "idempotency_required" }, 400);

    if (input.source === "byok") {
      if (!(await hasActiveByok(deps, user, session))) return c.json({ code: "no_key" }, 409);
    } else {
      if (deps.selfHost) return c.json({ code: "self_host" }, 409);
      if (!deps.sponsorCreds) return c.json({ code: "config" }, 503);
      const ledger = await deps.aiStore.getLedger(user.id);
      if (ledger.status === "used") return c.json({ code: "credit_used" }, 409);
      if (ledger.status === "reserved") return c.json({ code: "credit_reserved" }, 409);
      const daily = await deps.aiStore.getDaily(todayUtc(), deps.dailyCap);
      if (daily.spent >= daily.cap) return c.json({ code: "paused" }, 503);
    }

    const quota = await quotaOf(store, assetMeta, user.id);
    if (quota.count >= LIMITS.maxDecks) return c.json({ code: "deck_limit" }, 409);
    const estimated =
      deckBytes({ inputText: input.input, outline: null, content: null } as DeckRecord) +
      input.slideCount * 2048;
    if (quota.bytes + estimated > LIMITS.maxBytesPerAccount) {
      return c.json({ code: "storage_limit" }, 413);
    }
    if (!(await checkRateLimit(deps.kv, `rl:jobs-user:${user.id}`, 30))) {
      return c.json({ code: "rate" }, 429);
    }

    const now = new Date().toISOString();
    const deck: DeckRecord = {
      id: newId("deck"),
      userId: user.id,
      title: untitledTitle(input.deckLang, input.input, input.mode),
      deckLang: input.deckLang,
      template: input.template,
      layoutMode: input.layoutMode,
      manualLayout: input.layoutMode === "manual" ? (input.manualLayout ?? "bullets") : null,
      slideCount: input.slideCount,
      mode: input.mode,
      inputText: input.input,
      audience: input.audience?.trim() ? input.audience.trim() : null,
      purpose: input.purpose?.trim() ? input.purpose.trim() : null,
      source: input.source,
      status: "draft_outline",
      outline: null,
      content: null,
      snapshot: null,
      creditJobId: null,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
    };
    const job: JobRecord = {
      id: newId("job"),
      userId: user.id,
      deckId: deck.id,
      type: "outline",
      status: "queued",
      source: input.source,
      idempotencyKey: idemKey,
      attempt: 1,
      errorCode: null,
      sessionId: input.source === "byok" ? (session?.id ?? null) : null,
      keyEpoch: input.source === "byok" ? (session?.keyEpoch ?? 0) : 0,
      payload: null,
      createdAt: now,
      updatedAt: now,
    };
    await store.createDeck(deck);
    if (input.source === "free") {
      const reserved = await ensureFreeReservation(deps, deck, job);
      if (!reserved.ok) {
        await store.updateDeck(deck.id, { deletedAt: now });
        return c.json({ code: reserved.code }, codeStatus(reserved.code));
      }
    }
    await store.createJob(job);
    await enqueueJob(deps, resolveJobQueue(c.env, options), job.id);
    const saved = (await store.getDeck(deck.id)) ?? deck;
    return c.json({ deck: publicDeck(saved, job), job: publicJob(job) }, 201);
  });

  app.get("/decks/:id", async (c) => {
    const user = c.get("user") as UserRecord | undefined;
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const { deps, store } = resolve(c);
    const deck = await ownedDeck(deps, store, user, c.req.param("id"));
    if (!deck) return c.json({ code: "not_found" }, 404);
    const latestJob = await store.latestJobForDeck(deck.id);
    return c.json({ deck: publicDeck(deck, latestJob) });
  });

  app.patch("/decks/:id", async (c) => {
    const user = c.get("user") as UserRecord | undefined;
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const { deps, store, assetMeta } = resolve(c);
    const deck = await ownedDeck(deps, store, user, c.req.param("id"));
    if (!deck) return c.json({ code: "not_found" }, 404);
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const patch: Partial<DeckRecord> = {};

    if (body.title !== undefined) {
      const title = typeof body.title === "string" ? body.title.trim() : "";
      if (!title || Array.from(title).length > 200) return c.json({ code: "invalid_title" }, 400);
      patch.title = title;
      if (deck.content) patch.content = { ...deck.content, title };
    }
    if (body.themeTokens !== undefined) {
      if (deck.status !== "ready" || !deck.content) return c.json({ code: "not_ready" }, 409);
      const parsedTokens = themeTokensSchema.safeParse(body.themeTokens);
      if (!parsedTokens.success) return c.json({ code: "invalid_theme" }, 400);
      const normalized = normalizeThemeTokens(parsedTokens.data);
      const base = patch.content ?? deck.content;
      patch.template = "custom";
      patch.content = { ...base, template: "custom", themeTokens: normalized };
    }
    if (body.template !== undefined) {
      const tpl = String(body.template);
      if (isLibraryTemplate(tpl)) {
        patch.template = tpl;
        const base = patch.content ?? deck.content;
        if (base && body.themeTokens === undefined) {
          const { themeTokens: _drop, ...rest } = base;
          patch.content = { ...rest, template: tpl };
        }
      } else if (tpl === "custom") {
        const base = patch.content ?? deck.content;
        if (!base?.themeTokens) return c.json({ code: "invalid_template" }, 400);
        patch.template = "custom";
        patch.content = { ...base, template: "custom" };
      } else {
        return c.json({ code: "invalid_template" }, 400);
      }
    }
    if (body.content !== undefined) {
      if (deck.status !== "ready" || !deck.content) return c.json({ code: "not_ready" }, 409);
      const parsedContent = deckSchema.safeParse(body.content);
      if (!parsedContent.success) return c.json({ code: "invalid_content" }, 400);
      const rawContent = parsedContent.data;
      const content = rawContent.themeTokens
        ? { ...rawContent, themeTokens: normalizeThemeTokens(rawContent.themeTokens) }
        : rawContent;
      const first = content.slides[0];
      const last = content.slides[content.slides.length - 1];
      if (content.dlang !== deck.deckLang || first?.ly !== "cover" || last?.ly !== "end") {
        return c.json({ code: "invalid_content" }, 400);
      }
      for (const s of content.slides) {
        if ("media" in s && s.media?.assetId) {
          const asset = await assetMeta.getAsset(s.media.assetId);
          if (asset && (asset.userId !== user.id || asset.deckId !== deck.id)) {
            return c.json({ code: "invalid_content" }, 400);
          }
        }
      }
      patch.content = content;
      patch.title = content.title;
      patch.template = content.template;
      patch.slideCount = content.slides.length;
    }
    if (body.outline !== undefined) {
      if (deck.status !== "draft_outline") return c.json({ code: "not_draft" }, 409);
      const parsed = outlineEditSchema.safeParse(body.outline);
      if (!parsed.success) return c.json({ code: "invalid_outline" }, 400);
      patch.outline = parsed.data;
      patch.slideCount = parsed.data.slides.length;
    }
    if (Object.keys(patch).length === 0) return c.json({ code: "nothing_to_update" }, 400);

    const quota = await quotaOf(store, assetMeta, user.id);
    const updated = { ...deck, ...patch };
    const delta = deckBytes(updated) - deckBytes(deck);
    if (quota.bytes + delta > LIMITS.maxBytesPerAccount) {
      return c.json({ code: "storage_limit" }, 413);
    }
    const saved = await store.updateDeck(deck.id, patch);
    return c.json({ deck: publicDeck(saved ?? updated, await store.latestJobForDeck(deck.id)) });
  });

  app.post("/decks/:id/duplicate", async (c) => {
    const user = c.get("user") as UserRecord | undefined;
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const { deps, store, assetMeta, assetBlob } = resolve(c);
    const deck = await ownedDeck(deps, store, user, c.req.param("id"));
    if (!deck) return c.json({ code: "not_found" }, 404);
    const quota = await quotaOf(store, assetMeta, user.id);
    if (quota.count >= LIMITS.maxDecks) return c.json({ code: "deck_limit" }, 409);

    const referencedIds = new Set<string>();
    for (const s of deck.content?.slides ?? []) {
      if ("media" in s && s.media?.assetId) referencedIds.add(s.media.assetId);
    }
    const sourceAssets = (await assetMeta.listAssetsForDeck(deck.id)).filter((a) =>
      referencedIds.has(a.id),
    );
    const assetCopyBytes = sourceAssets.reduce((sum, a) => sum + a.bytes, 0);
    if (quota.bytes + deckBytes(deck) + assetCopyBytes > LIMITS.maxBytesPerAccount) {
      return c.json({ code: "storage_limit" }, 413);
    }
    const now = new Date().toISOString();
    const suffix = deck.deckLang === "id" ? " (salinan)" : " (copy)";
    const newDeckId = newId("deck");
    const clonedContent = deck.content ? structuredCloneSafe(deck.content) : null;
    const idMap = new Map<string, string>();
    const pendingAssets: AssetRecord[] = [];
    for (const srcAsset of sourceAssets) {
      const blob = await assetBlob.get(srcAsset.storageKey);
      if (!blob) continue;
      const clonedId = newId("ast");
      const storageKey = buildAssetStorageKey(user.id, newDeckId, clonedId, srcAsset.mime);
      await assetBlob.put(storageKey, blob.data, srcAsset.mime);
      pendingAssets.push({
        ...srcAsset,
        id: clonedId,
        deckId: newDeckId,
        storageKey,
        createdAt: now,
      });
      idMap.set(srcAsset.id, clonedId);
    }
    if (clonedContent) {
      clonedContent.slides = clonedContent.slides.map((s) => {
        if ("media" in s && s.media?.assetId && idMap.has(s.media.assetId)) {
          return {
            ...s,
            media: { ...s.media, assetId: idMap.get(s.media.assetId) as string },
          };
        }
        return s;
      });
    }
    const copy: DeckRecord = {
      ...deck,
      id: newDeckId,
      title: `${Array.from(deck.title)
        .slice(0, 200 - suffix.length)
        .join("")}${suffix}`,
      creditJobId: null,
      snapshot: null,
      deletedAt: null,
      createdAt: now,
      updatedAt: now,
      outline: deck.outline ? structuredCloneSafe(deck.outline) : null,
      content: clonedContent,
    };
    // Insert the parent deck before its deck_assets rows (D1 enforces FK constraints).
    try {
      await store.createDeck(copy);
      for (const clonedAsset of pendingAssets) {
        await assetMeta.createAsset(clonedAsset);
      }
    } catch (err) {
      await Promise.all(
        pendingAssets.map((a) => assetBlob.delete(a.storageKey).catch(() => undefined)),
      );
      throw err;
    }
    return c.json({ deck: publicDeck(copy, null) }, 201);
  });

  app.delete("/decks/:id", async (c) => {
    const user = c.get("user") as UserRecord | undefined;
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const { deps, store } = resolve(c);
    const deck = await ownedDeck(deps, store, user, c.req.param("id"));
    if (!deck) return c.json({ code: "not_found" }, 404);
    const latest = await store.latestJobForDeck(deck.id);
    await store.updateDeck(deck.id, { deletedAt: new Date().toISOString(), creditJobId: null });
    if (latest && ["queued", "outlining", "writing", "validating"].includes(latest.status)) {
      await store.updateJob(latest.id, { status: "cancelled" });
    }
    if (deck.creditJobId) {
      await deps.aiStore
        .release(user.id, deck.creditJobId, `${deck.creditJobId}:delete-release`)
        .catch(() => undefined);
    }
    return c.json({ ok: true });
  });

  app.post("/decks/:id/jobs", async (c) => {
    const user = c.get("user") as UserRecord | undefined;
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const session = c.get("session") as SessionRecord | undefined;
    const { deps, store } = resolve(c);
    const deck = await ownedDeck(deps, store, user, c.req.param("id"));
    if (!deck) return c.json({ code: "not_found" }, 404);
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const type =
      body.type === "slides"
        ? "slides"
        : body.type === "outline"
          ? "outline"
          : body.type === "revise"
            ? "revise"
            : null;
    if (!type) return c.json({ code: "invalid_type" }, 400);
    const idemKey = typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim() : "";
    if (!idemKey) return c.json({ code: "idempotency_required" }, 400);
    const existing = await store.findJobByIdempotency(user.id, idemKey);
    if (existing && existing.deckId === deck.id) {
      return c.json(
        { deck: publicDeck(deck, existing), job: publicJob(existing), replay: true },
        200,
      );
    }
    const sourceRaw = typeof body.source === "string" ? body.source : deck.source;
    if (!(DECK_SOURCES as readonly string[]).includes(sourceRaw)) {
      return c.json({ code: "invalid_source" }, 400);
    }
    const source = sourceRaw as "free" | "byok";

    let revisePayload: JobRecord["payload"] = null;
    if (type === "revise") {
      if (deck.status !== "ready" || !deck.content) return c.json({ code: "not_ready" }, 409);
      if (source !== "byok") return c.json({ code: "byok_required" }, 409);
      const slideIndex = body.slideIndex;
      if (
        typeof slideIndex !== "number" ||
        !Number.isInteger(slideIndex) ||
        slideIndex < 0 ||
        slideIndex >= deck.content.slides.length
      ) {
        return c.json({ code: "invalid_slide" }, 400);
      }
      const action = body.action;
      if (action !== "shorten" && action !== "clarify" && action !== "custom") {
        return c.json({ code: "invalid_action" }, 400);
      }
      let instruction: string | undefined;
      if (action === "custom") {
        const raw = typeof body.instruction === "string" ? body.instruction.trim() : "";
        if (!raw || Array.from(raw).length > 200)
          return c.json({ code: "invalid_instruction" }, 400);
        instruction = raw;
      }
      revisePayload = {
        slideIndex,
        action,
        instruction,
        baseSlide: deck.content.slides[slideIndex],
        resultSlide: null,
        appliedAt: null,
      };
    } else if (type === "slides") {
      if (deck.status === "ready") return c.json({ code: "already_ready" }, 409);
      if (!deck.outline) return c.json({ code: "no_outline" }, 409);
    } else {
      if (deck.status === "ready") return c.json({ code: "already_ready" }, 409);
      // Regenerating an existing outline is a BYOK action (dev plan Phase 4).
      if (deck.outline && source !== "byok") return c.json({ code: "byok_required" }, 409);
    }

    if (!(await checkRateLimit(deps.kv, `rl:jobs-user:${user.id}`, 30))) {
      return c.json({ code: "rate" }, 429);
    }

    const now = new Date().toISOString();
    const job: JobRecord = {
      id: newId("job"),
      userId: user.id,
      deckId: deck.id,
      type: type as JobType,
      status: "queued",
      source,
      idempotencyKey: idemKey,
      attempt: 1,
      errorCode: null,
      sessionId: source === "byok" ? (session?.id ?? null) : null,
      keyEpoch: source === "byok" ? (session?.keyEpoch ?? 0) : 0,
      payload: revisePayload,
      createdAt: now,
      updatedAt: now,
    };

    if (source === "byok") {
      if (!(await hasActiveByok(deps, user, session))) return c.json({ code: "no_key" }, 409);
    } else {
      const code = await checkSourceAvailable(deps, user, session, "free");
      const heldByThisDeck = Boolean(deck.creditJobId);
      if (code && !heldByThisDeck) return c.json({ code }, codeStatus(code));
      if (deps.selfHost) return c.json({ code: "self_host" }, 409);
      if (!deps.sponsorCreds) return c.json({ code: "config" }, 503);
    }

    await store.createJob(job);
    if (source !== deck.source) {
      await store.updateDeck(deck.id, { source });
      deck.source = source;
    }
    if (source === "free") {
      const reserved = await ensureFreeReservation(deps, deck, job);
      if (!reserved.ok) {
        await store.updateJob(job.id, { status: "failed", errorCode: reserved.code });
        return c.json(
          { code: reserved.code, job: publicJob({ ...job, status: "failed" }) },
          codeStatus(reserved.code),
        );
      }
    }
    await enqueueJob(deps, resolveJobQueue(c.env, options), job.id);
    return c.json({ deck: publicDeck(deck, job), job: publicJob(job) }, 201);
  });

  app.post("/decks/:id/apply-revision", async (c) => {
    const user = c.get("user") as UserRecord | undefined;
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const { deps, store } = resolve(c);
    const deck = await ownedDeck(deps, store, user, c.req.param("id"));
    if (!deck) return c.json({ code: "not_found" }, 404);
    const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
    const jobId = typeof body.jobId === "string" ? body.jobId : "";
    const job = jobId ? await store.getJob(jobId) : null;
    if (!job || job.userId !== user.id || job.deckId !== deck.id || job.type !== "revise") {
      return c.json({ code: "not_found" }, 404);
    }
    if (job.status !== "done" || !job.payload?.resultSlide) {
      return c.json({ code: "not_revisable" }, 409);
    }
    if (job.payload.appliedAt) return c.json({ code: "already_applied" }, 409);
    if (!deck.content) return c.json({ code: "not_ready" }, 409);
    const idx = job.payload.slideIndex;
    if (idx === undefined || idx < 0 || idx >= deck.content.slides.length) {
      return c.json({ code: "invalid_slide" }, 400);
    }
    const current = deck.content.slides[idx];
    const stale = JSON.stringify(current) !== JSON.stringify(job.payload.baseSlide);
    if (stale && body.force !== true) {
      return c.json({ code: "stale_suggestion", job: publicJob(job) }, 409);
    }
    // Speaker notes and attached slide media of the revised slide are never changed by a revision.
    const baseSlide = job.payload.baseSlide;
    const result = {
      ...job.payload.resultSlide,
      notes: baseSlide?.notes,
      ...(baseSlide && "media" in baseSlide && baseSlide.media ? { media: baseSlide.media } : {}),
    } as SlideBlock;
    const slides = deck.content.slides.map((s, i) => (i === idx ? result : s));
    const newContent = { ...deck.content, slides };
    if (!deckSchema.safeParse(newContent).success) {
      return c.json({ code: "invalid_content" }, 400);
    }
    const saved = await store.updateDeck(deck.id, {
      content: newContent,
      snapshot: structuredCloneSafe(deck.content),
      title: newContent.title,
      slideCount: newContent.slides.length,
    });
    const updatedJob = await store.updateJob(job.id, {
      payload: { ...job.payload, appliedAt: new Date().toISOString() },
    });
    return c.json({
      deck: publicDeck(saved ?? { ...deck, content: newContent }, updatedJob ?? job),
      job: publicJob(updatedJob ?? job),
    });
  });

  app.post("/decks/:id/undo-revision", async (c) => {
    const user = c.get("user") as UserRecord | undefined;
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const { deps, store } = resolve(c);
    const deck = await ownedDeck(deps, store, user, c.req.param("id"));
    if (!deck) return c.json({ code: "not_found" }, 404);
    if (!deck.snapshot) return c.json({ code: "no_snapshot" }, 409);
    const restored = deck.snapshot;
    const saved = await store.updateDeck(deck.id, {
      content: restored,
      snapshot: null,
      title: restored.title,
      template: restored.template,
      slideCount: restored.slides.length,
    });
    return c.json({
      deck: publicDeck(saved ?? { ...deck, content: restored, snapshot: null }),
    });
  });

  app.get("/jobs/:id", async (c) => {
    const user = c.get("user") as UserRecord | undefined;
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const { store } = resolve(c);
    const job = await store.getJob(c.req.param("id"));
    if (!job || job.userId !== user.id) return c.json({ code: "not_found" }, 404);
    const deck = await store.getDeck(job.deckId);
    return c.json({
      job: publicJob(job),
      deck: deck && !deck.deletedAt ? publicDeck(deck, job) : null,
    });
  });

  app.post("/jobs/:id/cancel", async (c) => {
    const user = c.get("user") as UserRecord | undefined;
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const { deps, store } = resolve(c);
    const job = await store.getJob(c.req.param("id"));
    if (!job || job.userId !== user.id) return c.json({ code: "not_found" }, 404);
    if (["done", "failed", "cancelled"].includes(job.status)) {
      return c.json({ job: publicJob(job) });
    }
    const deck = await store.getDeck(job.deckId);
    const cancelled = await store.updateJob(job.id, { status: "cancelled", errorCode: null });
    if (deck && job.source === "free" && deck.creditJobId) {
      await deps.aiStore
        .release(user.id, deck.creditJobId, `${deck.creditJobId}:a${job.attempt}:release`)
        .catch(() => undefined);
      await store.updateDeck(deck.id, { creditJobId: null }).catch(() => undefined);
    }
    if (job.source === "byok" && job.sessionId && deps.secret) {
      const ctx: ByokContext = {
        userId: user.id,
        sessionId: job.sessionId,
        keyEpoch: job.keyEpoch,
      };
      await deleteByok(deps.kv, ctx).catch(() => undefined);
      const session = c.get("session") as SessionRecord | undefined;
      if (session && session.id === job.sessionId) {
        const userStore = c.get("store") as unknown as {
          bumpKeyEpoch(id: string): Promise<number>;
        };
        await userStore.bumpKeyEpoch(session.id).catch(() => 0);
      }
    }
    return c.json({ job: publicJob(cancelled ?? job) });
  });

  app.post("/jobs/:id/retry", async (c) => {
    const user = c.get("user") as UserRecord | undefined;
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const session = c.get("session") as SessionRecord | undefined;
    const { deps, store } = resolve(c);
    const job = await store.getJob(c.req.param("id"));
    if (!job || job.userId !== user.id) return c.json({ code: "not_found" }, 404);
    if (!["failed", "cancelled"].includes(job.status)) {
      return c.json({ code: "job_not_retryable" }, 409);
    }
    const deck = await ownedDeck(deps, store, user, job.deckId);
    if (!deck) return c.json({ code: "not_found" }, 404);
    if (job.type === "slides" && !deck.outline) return c.json({ code: "no_outline" }, 409);
    if (job.type === "revise") {
      if (deck.status !== "ready" || !deck.content) return c.json({ code: "not_ready" }, 409);
      const idx = job.payload?.slideIndex;
      if (idx === undefined || idx < 0 || idx >= deck.content.slides.length) {
        return c.json({ code: "invalid_slide" }, 400);
      }
    } else if (deck.status === "ready") {
      return c.json({ code: "already_ready" }, 409);
    }

    if (job.source === "byok") {
      if (!(await hasActiveByok(deps, user, session))) return c.json({ code: "no_key" }, 409);
    } else if (deps.selfHost) {
      return c.json({ code: "self_host" }, 409);
    } else if (!deps.sponsorCreds) {
      return c.json({ code: "config" }, 503);
    }

    const attempt = job.attempt + 1;
    const patch: Partial<JobRecord> = {
      status: "queued",
      errorCode: null,
      attempt,
    };
    if (job.source === "byok" && session) {
      patch.sessionId = session.id;
      patch.keyEpoch = session.keyEpoch ?? 0;
    }
    const updated = await store.updateJob(job.id, patch);
    const nextJob = updated ?? { ...job, ...patch };
    if (job.source === "free") {
      const reserved = await ensureFreeReservation(deps, deck, nextJob);
      if (!reserved.ok) {
        await store.updateJob(job.id, { status: "failed", errorCode: reserved.code });
        return c.json({ code: reserved.code }, codeStatus(reserved.code));
      }
    }
    await enqueueJob(deps, resolveJobQueue(c.env, options), job.id);
    return c.json({ job: publicJob(nextJob), deck: publicDeck(deck, nextJob) });
  });

  // ---- Slide image assets (Phase V3) ---------------------------------------

  app.get("/decks/:id/assets", async (c) => {
    const user = c.get("user") as UserRecord | undefined;
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const { deps, store, assetMeta } = resolve(c);
    const deck = await ownedDeck(deps, store, user, c.req.param("id"));
    if (!deck) return c.json({ code: "not_found" }, 404);
    const assets = await assetMeta.listAssetsForDeck(deck.id);
    return c.json({ assets: assets.map(publicAsset) });
  });

  app.post("/decks/:id/assets", async (c) => {
    const user = c.get("user") as UserRecord | undefined;
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const { deps, store, assetMeta, assetBlob } = resolve(c);
    const deck = await ownedDeck(deps, store, user, c.req.param("id"));
    if (!deck) return c.json({ code: "not_found" }, 404);

    if (!(await checkRateLimit(deps.kv, `rl:assets-user:${user.id}`, 60))) {
      return c.json({ code: "rate" }, 429);
    }

    const body = await c.req.parseBody().catch(() => null);
    const file = body?.file as
      | { size?: number; arrayBuffer?: () => Promise<ArrayBuffer> }
      | undefined;
    if (!file || typeof file.arrayBuffer !== "function") {
      return c.json({ code: "file_required" }, 400);
    }
    if (typeof file.size === "number" && file.size > LIMITS.maxAssetBytes) {
      return c.json({ code: "asset_too_large" }, 413);
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (bytes.byteLength === 0) return c.json({ code: "file_required" }, 400);
    if (bytes.byteLength > LIMITS.maxAssetBytes) {
      return c.json({ code: "asset_too_large" }, 413);
    }

    const mime = detectImageMime(bytes);
    if (!mime) return c.json({ code: "invalid_image_type" }, 400);

    const existingCount = await assetMeta.countAssetsForDeck(deck.id);
    if (existingCount >= LIMITS.maxAssetsPerDeck) {
      return c.json({ code: "asset_limit" }, 409);
    }

    const quota = await quotaOf(store, assetMeta, user.id);
    if (quota.bytes + bytes.byteLength > LIMITS.maxBytesPerAccount) {
      return c.json({ code: "storage_limit" }, 413);
    }

    const rawCredit = typeof body?.credit === "string" ? body.credit.trim().slice(0, 160) : "";
    if (/<\s*script/i.test(rawCredit) || /javascript\s*:/i.test(rawCredit)) {
      return c.json({ code: "invalid_input" }, 400);
    }

    const assetId = newId("ast");
    const storageKey = buildAssetStorageKey(user.id, deck.id, assetId, mime);
    const record: AssetRecord = {
      id: assetId,
      userId: user.id,
      deckId: deck.id,
      mime,
      bytes: bytes.byteLength,
      source: "upload",
      credit: rawCredit || null,
      storageKey,
      createdAt: new Date().toISOString(),
    };
    await assetBlob.put(storageKey, bytes, mime);
    try {
      await assetMeta.createAsset(record);
    } catch (err) {
      await assetBlob.delete(storageKey).catch(() => undefined);
      throw err;
    }

    return c.json(
      { asset: publicAsset(record), quota: await quotaOf(store, assetMeta, user.id) },
      201,
    );
  });

  app.delete("/decks/:id/assets/:assetId", async (c) => {
    const user = c.get("user") as UserRecord | undefined;
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const { deps, store, assetMeta, assetBlob } = resolve(c);
    const deck = await ownedDeck(deps, store, user, c.req.param("id"));
    if (!deck) return c.json({ code: "not_found" }, 404);
    const asset = await assetMeta.getAsset(c.req.param("assetId"));
    if (!asset || asset.userId !== user.id || asset.deckId !== deck.id) {
      return c.json({ code: "not_found" }, 404);
    }
    await assetBlob.delete(asset.storageKey).catch(() => undefined);
    await assetMeta.deleteAsset(asset.id);
    return c.json({ ok: true });
  });

  app.get("/media/:assetId", async (c) => {
    const user = c.get("user") as UserRecord | undefined;
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const { store, assetMeta, assetBlob } = resolve(c);
    const asset = await assetMeta.getAsset(c.req.param("assetId"));
    if (!asset || asset.userId !== user.id) {
      return c.json({ code: "not_found" }, 404);
    }
    const deck = await store.getDeck(asset.deckId);
    if (!deck || deck.deletedAt || deck.userId !== user.id) {
      return c.json({ code: "not_found" }, 404);
    }
    const blob = await assetBlob.get(asset.storageKey);
    if (!blob) return c.json({ code: "not_found" }, 404);
    return new Response(new Uint8Array(blob.data), {
      status: 200,
      headers: {
        "Content-Type": asset.mime,
        "Cache-Control": "private, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'",
      },
    });
  });

  // ---- Stock photo search & import (Phase V4) -------------------------------

  app.get("/stock/search", async (c) => {
    const user = c.get("user") as UserRecord | undefined;
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const { deps } = resolve(c);
    if (!(await checkRateLimit(deps.kv, `rl:stock-search:${user.id}`, 60))) {
      return c.json({ code: "rate" }, 429);
    }
    const providerRaw = (c.req.query("provider") ?? "auto").trim().toLowerCase();
    if (providerRaw !== "auto" && providerRaw !== "unsplash" && providerRaw !== "pexels") {
      return c.json({ code: "invalid_provider" }, 400);
    }
    if (!hasStockConfig(deps.stockConfig)) {
      return c.json({ photos: [], provider: null, configured: false });
    }
    const q = sanitizeStockQuery(c.req.query("q") ?? "");
    if (!q) return c.json({ code: "invalid_query" }, 400);

    const res = await searchStockPhotos(deps.stockConfig, q, {
      provider: providerRaw,
      perPage: 8,
      fetchFn: deps.stockFetchFn,
      kv: deps.kv,
    });
    if (res.exhausted && res.photos.length === 0) {
      return c.json({ code: "stock_unavailable" }, 503);
    }
    return c.json({
      photos: res.photos,
      provider: res.provider,
      configured: res.configured,
    });
  });

  const stockImportSchema = z.object({
    provider: z.enum(["unsplash", "pexels"]),
    photoId: z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),
    fetchUrl: z.string().url().max(500).optional(),
    downloadLocation: z.string().url().max(500).optional(),
    alt: z.string().max(240).optional(),
    credit: z.string().max(160).optional(),
  });

  app.post("/decks/:id/assets/stock", async (c) => {
    const user = c.get("user") as UserRecord | undefined;
    if (!user) return c.json({ code: "unauthorized" }, 401);
    const { deps, store, assetMeta, assetBlob } = resolve(c);
    const deck = await ownedDeck(deps, store, user, c.req.param("id"));
    if (!deck) return c.json({ code: "not_found" }, 404);
    if (!(await checkRateLimit(deps.kv, `rl:assets-user:${user.id}`, 60))) {
      return c.json({ code: "rate" }, 429);
    }
    if (!hasStockConfig(deps.stockConfig)) {
      return c.json({ code: "stock_not_configured" }, 503);
    }

    const body = await c.req.json().catch(() => null);
    const parsed = stockImportSchema.safeParse(body);
    if (!parsed.success) return c.json({ code: "invalid_input" }, 400);
    const { provider, photoId, fetchUrl, downloadLocation, alt, credit } = parsed.data;
    for (const txt of [alt ?? "", credit ?? ""]) {
      if (/<\s*script/i.test(txt) || /javascript\s*:/i.test(txt)) {
        return c.json({ code: "invalid_input" }, 400);
      }
    }

    const existingCount = await assetMeta.countAssetsForDeck(deck.id);
    if (existingCount >= LIMITS.maxAssetsPerDeck) {
      return c.json({ code: "asset_limit" }, 409);
    }

    const resolved = await lookupStockPhoto(deps.stockConfig, provider, photoId, {
      fetchFn: deps.stockFetchFn,
      kv: deps.kv,
    });
    const targetUrl =
      resolved?.fetchUrl ??
      (fetchUrl && isAllowedStockCdnUrl(fetchUrl, provider) ? fetchUrl : null);
    if (!targetUrl) {
      return c.json(
        { code: fetchUrl ? "invalid_input" : "stock_unavailable" },
        fetchUrl ? 400 : 503,
      );
    }

    const downloaded = await downloadStockImage(targetUrl, provider, {
      fetchFn: deps.stockFetchFn,
    });
    if (!downloaded) {
      return c.json({ code: "stock_unavailable" }, 503);
    }

    const quota = await quotaOf(store, assetMeta, user.id);
    if (quota.bytes + downloaded.bytes.byteLength > LIMITS.maxBytesPerAccount) {
      return c.json({ code: "storage_limit" }, 413);
    }

    const assetId = newId("ast");
    const storageKey = buildAssetStorageKey(user.id, deck.id, assetId, downloaded.mime);
    const cleanCredit = (resolved?.credit ?? credit ?? "").trim().slice(0, 160) || null;
    const record: AssetRecord = {
      id: assetId,
      userId: user.id,
      deckId: deck.id,
      mime: downloaded.mime,
      bytes: downloaded.bytes.byteLength,
      source: provider,
      credit: cleanCredit,
      storageKey,
      createdAt: new Date().toISOString(),
    };
    await assetBlob.put(storageKey, downloaded.bytes, downloaded.mime);
    try {
      await assetMeta.createAsset(record);
    } catch (err) {
      await assetBlob.delete(storageKey).catch(() => undefined);
      throw err;
    }

    const safeDownloadLoc =
      resolved?.downloadLocation ??
      (downloadLocation && isAllowedUnsplashDownloadUrl(downloadLocation)
        ? downloadLocation
        : undefined);
    await triggerStockDownload(
      deps.stockConfig,
      { provider, id: photoId, downloadLocation: safeDownloadLoc },
      { fetchFn: deps.stockFetchFn },
    );

    const creditUrl =
      resolved?.photographerUrl ??
      (provider === "unsplash" ? buildUnsplashReferralUrl() : buildPexelsReferralUrl());
    const providerUrl =
      resolved?.providerUrl ??
      (provider === "unsplash" ? buildUnsplashReferralUrl() : buildPexelsReferralUrl());

    return c.json(
      {
        asset: publicAsset(record),
        alt: (resolved?.alt ?? alt ?? "").trim().slice(0, 240) || undefined,
        hotlinkUrl: targetUrl,
        creditUrl,
        providerUrl,
        quota: await quotaOf(store, assetMeta, user.id),
      },
      201,
    );
  });

  return app;
}

function structuredCloneSafe<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

// Re-exported for route tests / future editor work.
export { deckSchema };
