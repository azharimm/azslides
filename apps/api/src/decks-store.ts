import type {
  DeckDocument,
  DeckSource,
  DeckTemplateChoice,
  Outline,
  SlideBlock,
} from "@azslides/shared";
import type { D1DatabaseLike } from "./types.ts";

export type DeckStatus = "draft_outline" | "ready";
export type JobType = "outline" | "slides" | "revise";

/** Job-specific data. For revise: base slide at request time + AI suggestion once done. */
export interface JobPayload {
  slideIndex?: number;
  action?: "shorten" | "clarify" | "custom";
  instruction?: string;
  baseSlide?: SlideBlock | null;
  resultSlide?: SlideBlock | null;
  appliedAt?: string | null;
}
export type JobStatus =
  | "queued"
  | "outlining"
  | "writing"
  | "validating"
  | "done"
  | "failed"
  | "cancelled";

export interface DeckRecord {
  id: string;
  userId: string;
  title: string;
  deckLang: "en" | "id";
  template: DeckTemplateChoice;
  layoutMode: "auto" | "manual";
  manualLayout: string | null;
  slideCount: number;
  mode: "topic" | "notes";
  inputText: string;
  audience: string | null;
  purpose: string | null;
  source: DeckSource;
  status: DeckStatus;
  outline: Outline | null;
  content: DeckDocument | null;
  /** Pre-revision content snapshot, kept so the last AI revision can be undone. */
  snapshot: DeckDocument | null;
  /** Ledger job id holding the free-credit reservation for outline+slides, if any. */
  creditJobId: string | null;
  deletedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface JobRecord {
  id: string;
  userId: string;
  deckId: string;
  type: JobType;
  status: JobStatus;
  source: DeckSource;
  idempotencyKey: string;
  attempt: number;
  errorCode: string | null;
  sessionId: string | null;
  keyEpoch: number;
  payload: JobPayload | null;
  createdAt: string;
  updatedAt: string;
}

export interface DeckStore {
  createDeck(deck: DeckRecord): Promise<DeckRecord>;
  getDeck(id: string): Promise<DeckRecord | null>;
  listDecks(userId: string): Promise<DeckRecord[]>;
  updateDeck(id: string, patch: Partial<DeckRecord>): Promise<DeckRecord | null>;
  createJob(job: JobRecord): Promise<JobRecord>;
  getJob(id: string): Promise<JobRecord | null>;
  findJobByIdempotency(userId: string, idemKey: string): Promise<JobRecord | null>;
  latestJobForDeck(deckId: string): Promise<JobRecord | null>;
  updateJob(id: string, patch: Partial<JobRecord>): Promise<JobRecord | null>;
  /** Phase 6 cron: hard-delete soft-deleted decks older than cutoff (and their jobs). */
  listDeletedDeckIdsBefore(cutoffIso: string): Promise<string[]>;
  purgeDeletedDecksBefore(cutoffIso: string): Promise<number>;
  /** Phase 6 cron: delete failed/cancelled jobs whose last update is older than cutoff. */
  purgeFinishedJobsBefore(cutoffIso: string): Promise<number>;
}

const nowIso = () => new Date().toISOString();
const encoder = new TextEncoder();

/** Bytes charged against the 100 MiB account quota: input + outline + deck JSON. */
export function deckBytes(deck: Pick<DeckRecord, "inputText" | "outline" | "content">): number {
  let n = encoder.encode(deck.inputText ?? "").length;
  if (deck.outline) n += encoder.encode(JSON.stringify(deck.outline)).length;
  if (deck.content) n += encoder.encode(JSON.stringify(deck.content)).length;
  return n;
}

function clone<T>(v: T): T {
  return v === null || v === undefined ? v : (JSON.parse(JSON.stringify(v)) as T);
}

/** In-memory deck/job store for local dev/tests. */
export class InMemoryDeckStore implements DeckStore {
  decks = new Map<string, DeckRecord>();
  jobs = new Map<string, JobRecord>();

  async createDeck(deck: DeckRecord) {
    this.decks.set(deck.id, clone(deck));
    return clone(deck);
  }
  async getDeck(id: string) {
    const d = this.decks.get(id);
    return d ? clone(d) : null;
  }
  async listDecks(userId: string) {
    return [...this.decks.values()]
      .filter((d) => d.userId === userId && !d.deletedAt)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
      .map((d) => clone(d));
  }
  async updateDeck(id: string, patch: Partial<DeckRecord>) {
    const cur = this.decks.get(id);
    if (!cur) return null;
    const next = { ...cur, ...patch, id: cur.id, updatedAt: nowIso() };
    this.decks.set(id, next);
    return clone(next);
  }
  async createJob(job: JobRecord) {
    this.jobs.set(job.id, clone(job));
    return clone(job);
  }
  async getJob(id: string) {
    const j = this.jobs.get(id);
    return j ? clone(j) : null;
  }
  async findJobByIdempotency(userId: string, idemKey: string) {
    const j = [...this.jobs.values()].find(
      (x) => x.userId === userId && x.idempotencyKey === idemKey,
    );
    return j ? clone(j) : null;
  }
  async latestJobForDeck(deckId: string) {
    const list = [...this.jobs.values()]
      .filter((j) => j.deckId === deckId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
    return list[0] ? clone(list[0]) : null;
  }
  async updateJob(id: string, patch: Partial<JobRecord>) {
    const cur = this.jobs.get(id);
    if (!cur) return null;
    const next = { ...cur, ...patch, id: cur.id, updatedAt: nowIso() };
    this.jobs.set(id, next);
    return clone(next);
  }
  async listDeletedDeckIdsBefore(cutoffIso: string) {
    return [...this.decks.values()]
      .filter((d) => d.deletedAt && d.deletedAt < cutoffIso)
      .map((d) => d.id);
  }
  async purgeDeletedDecksBefore(cutoffIso: string) {
    let n = 0;
    for (const [id, d] of this.decks) {
      if (d.deletedAt && d.deletedAt < cutoffIso) {
        this.decks.delete(id);
        for (const [jobId, j] of this.jobs) if (j.deckId === id) this.jobs.delete(jobId);
        n++;
      }
    }
    return n;
  }
  async purgeFinishedJobsBefore(cutoffIso: string) {
    let n = 0;
    for (const [id, j] of this.jobs) {
      if ((j.status === "failed" || j.status === "cancelled") && j.updatedAt < cutoffIso) {
        this.jobs.delete(id);
        n++;
      }
    }
    return n;
  }
}

// ---- D1 --------------------------------------------------------------------
// Row shapes use snake_case columns; JSON columns are stored as TEXT.

interface DeckRow {
  id: string;
  user_id: string;
  title: string;
  deck_lang: string;
  template: string;
  layout_mode: string;
  manual_layout: string | null;
  slide_count: number;
  mode: string;
  input_text: string;
  audience: string | null;
  purpose: string | null;
  source: string;
  status: string;
  outline_json: string | null;
  content_json: string | null;
  snapshot_json: string | null;
  credit_job_id: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

function rowToDeck(r: DeckRow): DeckRecord {
  return {
    id: r.id,
    userId: r.user_id,
    title: r.title,
    deckLang: r.deck_lang === "id" ? "id" : "en",
    template: r.template as DeckTemplateChoice,
    layoutMode: r.layout_mode === "manual" ? "manual" : "auto",
    manualLayout: r.manual_layout,
    slideCount: r.slide_count,
    mode: r.mode === "topic" ? "topic" : "notes",
    inputText: r.input_text,
    audience: r.audience,
    purpose: r.purpose,
    source: r.source === "byok" ? "byok" : "free",
    status: r.status === "ready" ? "ready" : "draft_outline",
    outline: r.outline_json ? (JSON.parse(r.outline_json) as Outline) : null,
    content: r.content_json ? (JSON.parse(r.content_json) as DeckDocument) : null,
    snapshot: r.snapshot_json ? (JSON.parse(r.snapshot_json) as DeckDocument) : null,
    creditJobId: r.credit_job_id,
    deletedAt: r.deleted_at,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

interface JobRow {
  id: string;
  user_id: string;
  deck_id: string;
  type: string;
  status: string;
  source: string;
  idempotency_key: string;
  attempt: number;
  error_code: string | null;
  session_id: string | null;
  key_epoch: number;
  payload_json: string | null;
  created_at: string;
  updated_at: string;
}

function rowToJob(r: JobRow): JobRecord {
  return {
    id: r.id,
    userId: r.user_id,
    deckId: r.deck_id,
    type: r.type === "slides" ? "slides" : r.type === "revise" ? "revise" : "outline",
    status: r.status as JobStatus,
    source: r.source === "byok" ? "byok" : "free",
    idempotencyKey: r.idempotency_key,
    attempt: r.attempt,
    errorCode: r.error_code,
    sessionId: r.session_id,
    keyEpoch: r.key_epoch ?? 0,
    payload: r.payload_json ? (JSON.parse(r.payload_json) as JobPayload) : null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export class D1DeckStore implements DeckStore {
  constructor(private db: D1DatabaseLike) {}

  async createDeck(deck: DeckRecord) {
    await this.db
      .prepare(
        `INSERT INTO decks (id, user_id, title, deck_lang, template, layout_mode, manual_layout,
          slide_count, mode, input_text, audience, purpose, source, status, outline_json,
          content_json, snapshot_json, credit_job_id, deleted_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        deck.id,
        deck.userId,
        deck.title,
        deck.deckLang,
        deck.template,
        deck.layoutMode,
        deck.manualLayout,
        deck.slideCount,
        deck.mode,
        deck.inputText,
        deck.audience,
        deck.purpose,
        deck.source,
        deck.status,
        deck.outline ? JSON.stringify(deck.outline) : null,
        deck.content ? JSON.stringify(deck.content) : null,
        deck.snapshot ? JSON.stringify(deck.snapshot) : null,
        deck.creditJobId,
        deck.deletedAt,
        deck.createdAt,
        deck.updatedAt,
      )
      .run();
    return deck;
  }

  async getDeck(id: string) {
    const row = await this.db.prepare("SELECT * FROM decks WHERE id = ?").bind(id).first<DeckRow>();
    return row ? rowToDeck(row) : null;
  }

  async listDecks(userId: string) {
    const { results } = await this.db
      .prepare(
        "SELECT * FROM decks WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC",
      )
      .bind(userId)
      .all<DeckRow>();
    return (results ?? []).map(rowToDeck);
  }

  async updateDeck(id: string, patch: Partial<DeckRecord>) {
    const cur = await this.getDeck(id);
    if (!cur) return null;
    const next = { ...cur, ...patch, id: cur.id, updatedAt: nowIso() };
    await this.db
      .prepare(
        `UPDATE decks SET title = ?, deck_lang = ?, template = ?, layout_mode = ?, manual_layout = ?,
          slide_count = ?, mode = ?, input_text = ?, audience = ?, purpose = ?, source = ?,
          status = ?, outline_json = ?, content_json = ?, snapshot_json = ?, credit_job_id = ?, deleted_at = ?,
          updated_at = ? WHERE id = ?`,
      )
      .bind(
        next.title,
        next.deckLang,
        next.template,
        next.layoutMode,
        next.manualLayout,
        next.slideCount,
        next.mode,
        next.inputText,
        next.audience,
        next.purpose,
        next.source,
        next.status,
        next.outline ? JSON.stringify(next.outline) : null,
        next.content ? JSON.stringify(next.content) : null,
        next.snapshot ? JSON.stringify(next.snapshot) : null,
        next.creditJobId,
        next.deletedAt,
        next.updatedAt,
        id,
      )
      .run();
    return next;
  }

  async createJob(job: JobRecord) {
    await this.db
      .prepare(
        `INSERT INTO jobs (id, user_id, deck_id, type, status, source, idempotency_key, attempt,
          error_code, session_id, key_epoch, payload_json, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        job.id,
        job.userId,
        job.deckId,
        job.type,
        job.status,
        job.source,
        job.idempotencyKey,
        job.attempt,
        job.errorCode,
        job.sessionId,
        job.keyEpoch,
        job.payload ? JSON.stringify(job.payload) : null,
        job.createdAt,
        job.updatedAt,
      )
      .run();
    return job;
  }

  async getJob(id: string) {
    const row = await this.db.prepare("SELECT * FROM jobs WHERE id = ?").bind(id).first<JobRow>();
    return row ? rowToJob(row) : null;
  }

  async findJobByIdempotency(userId: string, idemKey: string) {
    const row = await this.db
      .prepare("SELECT * FROM jobs WHERE user_id = ? AND idempotency_key = ?")
      .bind(userId, idemKey)
      .first<JobRow>();
    return row ? rowToJob(row) : null;
  }

  async latestJobForDeck(deckId: string) {
    const row = await this.db
      .prepare("SELECT * FROM jobs WHERE deck_id = ? ORDER BY created_at DESC, id DESC LIMIT 1")
      .bind(deckId)
      .first<JobRow>();
    return row ? rowToJob(row) : null;
  }

  async updateJob(id: string, patch: Partial<JobRecord>) {
    const cur = await this.getJob(id);
    if (!cur) return null;
    const next = { ...cur, ...patch, id: cur.id, updatedAt: nowIso() };
    await this.db
      .prepare(
        `UPDATE jobs SET type = ?, status = ?, source = ?, idempotency_key = ?, attempt = ?,
          error_code = ?, session_id = ?, key_epoch = ?, payload_json = ?, updated_at = ? WHERE id = ?`,
      )
      .bind(
        next.type,
        next.status,
        next.source,
        next.idempotencyKey,
        next.attempt,
        next.errorCode,
        next.sessionId,
        next.keyEpoch,
        next.payload ? JSON.stringify(next.payload) : null,
        next.updatedAt,
        id,
      )
      .run();
    return next;
  }

  async listDeletedDeckIdsBefore(cutoffIso: string) {
    const { results } = await this.db
      .prepare("SELECT id FROM decks WHERE deleted_at IS NOT NULL AND deleted_at < ?")
      .bind(cutoffIso)
      .all<{ id: string }>();
    return (results ?? []).map((r) => r.id);
  }

  async purgeDeletedDecksBefore(cutoffIso: string) {
    // Jobs of purged decks disappear via ON DELETE CASCADE in D1.
    const res = (await this.db
      .prepare("DELETE FROM decks WHERE deleted_at IS NOT NULL AND deleted_at < ?")
      .bind(cutoffIso)
      .run()) as { meta?: { changes?: number } };
    return res?.meta?.changes ?? 0;
  }

  async purgeFinishedJobsBefore(cutoffIso: string) {
    const res = (await this.db
      .prepare("DELETE FROM jobs WHERE status IN ('failed', 'cancelled') AND updated_at < ?")
      .bind(cutoffIso)
      .run()) as { meta?: { changes?: number } };
    return res?.meta?.changes ?? 0;
  }
}

let memorySingleton: InMemoryDeckStore | null = null;

export function getDeckStore(db: D1DatabaseLike | undefined): DeckStore {
  if (db) return new D1DeckStore(db);
  memorySingleton ??= new InMemoryDeckStore();
  return memorySingleton;
}
