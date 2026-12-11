import { generateDeck, generateOutline, reviseSlide } from "./ai-service.ts";
import { type AiStore, getAiStore, todayUtc } from "./ai-store.ts";
import type { AssetBlobStore, AssetMetaStore } from "./assets-store.ts";
import { type ByokContext, loadByok, touchByok } from "./byok.ts";
import { type DeckRecord, type DeckStore, getDeckStore, type JobRecord } from "./decks-store.ts";
import { getKv } from "./kv.ts";
import { PROVIDER_IDS, type ProviderCreds, ProviderError, type ProviderId } from "./providers.ts";
import type { ApiEnv, KvLike } from "./types.ts";

export interface JobMessage {
  jobId: string;
}

export interface JobQueueLike {
  send(message: JobMessage): Promise<void>;
}

export interface JobRuntimeOptions {
  deckStore?: DeckStore;
  assetMetaStore?: AssetMetaStore;
  assetBlobStore?: AssetBlobStore;
  aiStore?: AiStore;
  kv?: KvLike;
  encryptionSecret?: string;
  fetchFn?: typeof fetch;
  dailyCapDefault?: number;
  queue?: JobQueueLike;
  /** undefined = read sponsor creds from env; null = free trial unavailable. */
  sponsorCreds?: ProviderCreds | null;
  /** Phase 6 self-host: no public registration, no sponsor free credit, BYOK only. */
  selfHost?: boolean;
}

export interface JobDeps {
  deckStore: DeckStore;
  aiStore: AiStore;
  kv: KvLike;
  secret: string;
  fetchFn?: typeof fetch;
  dailyCap: number;
  sponsorCreds: ProviderCreds | null;
  selfHost: boolean;
}

export function sponsorCredsFromEnv(env: ApiEnv | undefined): ProviderCreds | null {
  if (!env) return null;
  const apiKey = env.FREE_API_KEY ?? env.TOKEN_HARBOR_API_KEY;
  if (!apiKey) return null;
  const provider = (PROVIDER_IDS as readonly string[]).includes(env.FREE_PROVIDER ?? "")
    ? ((env.FREE_PROVIDER ?? "openai-compatible") as ProviderId)
    : "openai-compatible";
  const isTokenHarbor =
    !env.FREE_API_KEY && Boolean(env.TOKEN_HARBOR_API_KEY) && provider === "openai-compatible";
  const defaultBaseUrl = isTokenHarbor ? "https://tokenharbor.ai/v1" : undefined;
  const defaultModel = isTokenHarbor ? "deepseek-v4.1-flash:free" : undefined;
  const creds: ProviderCreds = {
    provider,
    apiKey,
    model: env.FREE_MODEL || defaultModel,
    baseUrl: env.FREE_BASE_URL || defaultBaseUrl,
    accountId: env.FREE_ACCOUNT_ID || undefined,
  };
  if (provider === "openai-compatible" && !creds.baseUrl) return null;
  return creds;
}

export function isSelfHost(env: ApiEnv | undefined, override?: boolean): boolean {
  return override ?? env?.SELF_HOST === "true";
}

export function resolveJobDeps(env: ApiEnv | undefined, options: JobRuntimeOptions = {}): JobDeps {
  const capRaw = Number(env?.DAILY_FREE_CAP_UNITS ?? options.dailyCapDefault ?? 200);
  const selfHost = isSelfHost(env, options.selfHost);
  return {
    deckStore: options.deckStore ?? getDeckStore(env?.DB),
    aiStore: options.aiStore ?? getAiStore(env?.DB),
    kv: options.kv ?? getKv(env),
    secret: options.encryptionSecret ?? env?.KEY_ENCRYPTION_SECRET ?? "",
    fetchFn: options.fetchFn,
    dailyCap: Number.isFinite(capRaw) && capRaw > 0 ? capRaw : 200,
    // Self-host has no sponsor free credit: BYOK only (dev plan F17).
    sponsorCreds: selfHost
      ? null
      : options.sponsorCreds !== undefined
        ? options.sponsorCreds
        : sponsorCredsFromEnv(env),
    selfHost,
  };
}

export function resolveJobQueue(
  env: ApiEnv | undefined,
  options: JobRuntimeOptions = {},
): JobQueueLike | null {
  if (options.queue) return options.queue;
  if (env?.AI_JOBS) return env.AI_JOBS as JobQueueLike;
  return null;
}

/** Send to Cloudflare Queue when bound; otherwise run in-process (local dev/tests). */
export async function enqueueJob(
  deps: JobDeps,
  queue: JobQueueLike | null,
  jobId: string,
): Promise<void> {
  if (queue) {
    await queue.send({ jobId });
    return;
  }
  void processJob(deps, jobId).catch(() => undefined);
}

export async function handleJobBatch(
  messages: { body: unknown; ack(): void }[],
  env: ApiEnv | undefined,
  options: JobRuntimeOptions = {},
): Promise<void> {
  const deps = resolveJobDeps(env, options);
  for (const msg of messages) {
    const jobId = (msg.body as JobMessage | undefined)?.jobId;
    if (jobId) {
      await processJob(deps, jobId).catch(() => undefined);
    }
    msg.ack();
  }
}

// ---- Free-credit reservation across outline + slides ------------------------

export type ReserveOutcome = { ok: true } | { ok: false; code: string };

export async function ensureFreeReservation(
  deps: JobDeps,
  deck: DeckRecord,
  job: JobRecord,
): Promise<ReserveOutcome> {
  if (deck.creditJobId) {
    const ledger = await deps.aiStore.getLedger(deck.userId);
    if (ledger.status === "reserved" && ledger.activeJobId === deck.creditJobId) {
      return { ok: true };
    }
    if (ledger.status === "used") return { ok: false, code: "credit_used" };
    // Stale pointer (released elsewhere): fall through and reserve again.
    await deps.deckStore.updateDeck(deck.id, { creditJobId: null });
    deck.creditJobId = null;
  }
  const daily = await deps.aiStore.getDaily(todayUtc(), deps.dailyCap);
  if (daily.spent >= daily.cap) return { ok: false, code: "paused" };
  const res = await deps.aiStore.reserve(deck.userId, job.id, `${job.id}:a${job.attempt}:reserve`);
  if (!res.ok)
    return { ok: false, code: res.reason === "used" ? "credit_used" : "credit_reserved" };
  await deps.deckStore.updateDeck(deck.id, { creditJobId: job.id });
  deck.creditJobId = job.id;
  return { ok: true };
}

export async function consumeFreeCredit(deps: JobDeps, deck: DeckRecord): Promise<void> {
  if (!deck.creditJobId) return;
  const res = await deps.aiStore.consume(
    deck.userId,
    deck.creditJobId,
    `${deck.creditJobId}:consume`,
  );
  if (res.ok && !res.replay) {
    await deps.aiStore.trySpendDaily(todayUtc(), 1, deps.dailyCap);
  }
  await deps.deckStore.updateDeck(deck.id, { creditJobId: null });
  deck.creditJobId = null;
}

export async function releaseFreeCredit(
  deps: JobDeps,
  deck: DeckRecord,
  attempt: number,
): Promise<void> {
  if (!deck.creditJobId) return;
  await deps.aiStore.release(
    deck.userId,
    deck.creditJobId,
    `${deck.creditJobId}:a${attempt}:release`,
  );
  await deps.deckStore.updateDeck(deck.id, { creditJobId: null });
  deck.creditJobId = null;
}

// ---- Job processor -----------------------------------------------------------

async function failJob(
  deps: JobDeps,
  job: JobRecord,
  deck: DeckRecord | null,
  code: string,
): Promise<void> {
  await deps.deckStore.updateJob(job.id, { status: "failed", errorCode: code });
  if (deck && job.source === "free") {
    await releaseFreeCredit(deps, deck, job.attempt).catch(() => undefined);
  }
}

async function resolveCreds(deps: JobDeps, job: JobRecord): Promise<ProviderCreds | string> {
  if (job.source === "byok") {
    if (!deps.secret || !job.sessionId) return "expired";
    const ctx: ByokContext = {
      userId: job.userId,
      sessionId: job.sessionId,
      keyEpoch: job.keyEpoch,
    };
    const stored = await loadByok(deps.kv, deps.secret, ctx);
    if (!stored) return "expired";
    await touchByok(deps.kv, deps.secret, ctx, stored).catch(() => undefined);
    return stored.creds;
  }
  return deps.sponsorCreds ?? "config";
}

export async function processJob(deps: JobDeps, jobId: string): Promise<void> {
  const job = await deps.deckStore.getJob(jobId);
  if (!job) return;
  if (["done", "cancelled", "outlining", "writing", "validating"].includes(job.status)) return;

  const deck = await deps.deckStore.getDeck(job.deckId);
  if (!deck || deck.deletedAt || deck.userId !== job.userId) {
    await deps.deckStore.updateJob(job.id, { status: "cancelled", errorCode: "deck_gone" });
    return;
  }

  const credsOrCode = await resolveCreds(deps, job);
  if (typeof credsOrCode === "string") {
    await failJob(deps, job, deck, credsOrCode);
    return;
  }
  const creds = credsOrCode;
  const wasCancelled = async () => (await deps.deckStore.getJob(job.id))?.status === "cancelled";

  try {
    if (job.type === "outline") {
      await deps.deckStore.updateJob(job.id, { status: "outlining", errorCode: null });
      const count = deck.outline?.slides.length ?? deck.slideCount;
      const outline = await generateOutline(
        creds,
        {
          source: deck.inputText,
          audience: deck.audience ?? undefined,
          purpose: deck.purpose ?? undefined,
          slideCount: count,
          deckLang: deck.deckLang,
        },
        { fetchFn: deps.fetchFn },
      );
      if (await wasCancelled()) return;
      await deps.deckStore.updateDeck(deck.id, {
        outline,
        slideCount: outline.slides.length,
        status: "draft_outline",
        content: deck.status === "ready" ? deck.content : null,
      });
      await deps.deckStore.updateJob(job.id, { status: "done", errorCode: null });
      return;
    }

    if (job.type === "revise") {
      const idx = job.payload?.slideIndex;
      const action = job.payload?.action;
      const base =
        job.payload?.baseSlide ?? (idx !== undefined ? deck.content?.slides[idx] : undefined);
      if (
        idx === undefined ||
        (action !== "shorten" && action !== "clarify" && action !== "custom") ||
        !deck.content ||
        !base
      ) {
        await failJob(deps, job, deck, "invalid");
        return;
      }
      await deps.deckStore.updateJob(job.id, {
        status: "writing",
        errorCode: null,
        payload: { ...job.payload, resultSlide: null, appliedAt: null },
      });
      const revised = await reviseSlide(creds, base, action, {
        instruction: job.payload?.instruction,
        deckLang: deck.deckLang,
        fetchFn: deps.fetchFn,
      });
      if (await wasCancelled()) return;
      // Speaker notes and attached slide media stay untouched by a revision.
      const result = {
        ...revised,
        notes: base.notes,
        ...("media" in base && base.media ? { media: base.media } : {}),
      };
      await deps.deckStore.updateJob(job.id, {
        status: "done",
        errorCode: null,
        payload: { ...job.payload, resultSlide: result, appliedAt: null },
      });
      return;
    }

    // slides
    if (!deck.outline) {
      await failJob(deps, job, deck, "invalid");
      return;
    }
    await deps.deckStore.updateJob(job.id, { status: "writing", errorCode: null });
    const doc = await generateDeck(
      creds,
      {
        outline: deck.outline,
        deckLang: deck.deckLang,
        template: deck.template,
        layoutMode: deck.layoutMode,
        manualLayout: deck.manualLayout ?? undefined,
        slideCount: deck.outline.slides.length,
      },
      deck.inputText,
      { fetchFn: deps.fetchFn },
    );
    if (await wasCancelled()) return;
    await deps.deckStore.updateJob(job.id, { status: "validating" });
    const fresh = (await deps.deckStore.getDeck(deck.id)) ?? deck;
    await deps.deckStore.updateDeck(deck.id, {
      content: doc,
      title: doc.title,
      template: doc.template,
      slideCount: doc.slides.length,
      status: "ready",
    });
    if (job.source === "free")
      await consumeFreeCredit(deps, {
        ...fresh,
        creditJobId: fresh.creditJobId ?? deck.creditJobId,
      });
    await deps.deckStore.updateJob(job.id, { status: "done", errorCode: null });
  } catch (e) {
    const code = e instanceof ProviderError ? e.code : "invalid";
    await failJob(deps, job, deck, code);
  }
}
