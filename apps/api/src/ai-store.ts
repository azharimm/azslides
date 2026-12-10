import type { D1DatabaseLike } from "./types.ts";

export type CreditStatus = "available" | "reserved" | "used";

export interface LedgerRecord {
  userId: string;
  status: CreditStatus;
  activeJobId: string | null;
  updatedAt: string;
}

export interface DailyBudgetRecord {
  date: string;
  spent: number;
  cap: number;
}

export type ReserveResult =
  | { ok: true; replay: boolean }
  | { ok: false; reason: "used" | "reserved" | "op_replay" | "not_reserved" };

export interface AiStore {
  ensureLedger(userId: string): Promise<LedgerRecord>;
  getLedger(userId: string): Promise<LedgerRecord>;
  reserve(userId: string, jobId: string, idemKey: string): Promise<ReserveResult>;
  consume(userId: string, jobId: string, idemKey: string): Promise<ReserveResult>;
  release(userId: string, jobId: string, idemKey: string): Promise<ReserveResult>;
  getDaily(date: string, cap: number): Promise<DailyBudgetRecord>;
  trySpendDaily(date: string, units: number, cap: number): Promise<boolean>;
  /** Phase 6 cron: diagnostic metadata (idempotency ops, old daily rows) older than 7 days. */
  purgeDiagnosticsBefore(
    cutoffIso: string,
    cutoffDate: string,
  ): Promise<{ ops: number; daily: number }>;
}

interface OpRecord {
  key: string;
  userId: string;
  jobId: string;
  action: string;
  outcome: string;
  createdAt: string;
}

const nowIso = () => new Date().toISOString();

/** In-memory AI store for local dev/tests. Critical sections contain no awaits. */
export class InMemoryAiStore implements AiStore {
  ledgers = new Map<string, LedgerRecord>();
  ops = new Map<string, OpRecord>();
  daily = new Map<string, DailyBudgetRecord>();

  async ensureLedger(userId: string) {
    return this.getLedger(userId);
  }

  private ledgerSync(userId: string): LedgerRecord {
    let l = this.ledgers.get(userId);
    if (!l) {
      l = { userId, status: "available", activeJobId: null, updatedAt: nowIso() };
      this.ledgers.set(userId, l);
    }
    return l;
  }

  async getLedger(userId: string) {
    return { ...this.ledgerSync(userId) };
  }

  async reserve(userId: string, jobId: string, idemKey: string): Promise<ReserveResult> {
    const opKey = `reserve:${idemKey}`;
    const prev = this.ops.get(opKey);
    const l = this.ledgerSync(userId);
    if (prev) {
      return l.status === "reserved" && l.activeJobId === jobId
        ? { ok: true, replay: true }
        : { ok: false, reason: "op_replay" };
    }
    if (l.status === "used") return { ok: false, reason: "used" };
    if (l.status === "reserved") return { ok: false, reason: "reserved" };
    // No awaits between check and mutate: atomic in the JS event loop.
    l.status = "reserved";
    l.activeJobId = jobId;
    l.updatedAt = nowIso();
    this.ops.set(opKey, {
      key: opKey,
      userId,
      jobId,
      action: "reserve",
      outcome: "reserved",
      createdAt: nowIso(),
    });
    return { ok: true, replay: false };
  }

  async consume(userId: string, jobId: string, idemKey: string): Promise<ReserveResult> {
    const opKey = `consume:${idemKey}`;
    const l = this.ledgerSync(userId);
    if (this.ops.has(opKey) && l.status === "used") return { ok: true, replay: true };
    if (l.status !== "reserved" || l.activeJobId !== jobId)
      return { ok: false, reason: "not_reserved" };
    l.status = "used";
    l.updatedAt = nowIso();
    this.ops.set(opKey, {
      key: opKey,
      userId,
      jobId,
      action: "consume",
      outcome: "used",
      createdAt: nowIso(),
    });
    return { ok: true, replay: false };
  }

  async release(userId: string, jobId: string, idemKey: string): Promise<ReserveResult> {
    const opKey = `release:${idemKey}`;
    const l = this.ledgerSync(userId);
    if (l.status === "available" && this.ops.has(opKey)) return { ok: true, replay: true };
    if (l.status !== "reserved" || l.activeJobId !== jobId)
      return { ok: false, reason: "not_reserved" };
    l.status = "available";
    l.activeJobId = null;
    l.updatedAt = nowIso();
    this.ops.set(opKey, {
      key: opKey,
      userId,
      jobId,
      action: "release",
      outcome: "available",
      createdAt: nowIso(),
    });
    return { ok: true, replay: false };
  }

  async getDaily(date: string, cap: number) {
    let d = this.daily.get(date);
    if (!d) {
      d = { date, spent: 0, cap };
      this.daily.set(date, d);
    }
    return { ...d, cap };
  }

  async trySpendDaily(date: string, units: number, cap: number) {
    const d = await this.getDaily(date, cap);
    const cur = this.daily.get(date) as DailyBudgetRecord;
    if (cur.spent + units > cap) return false;
    cur.spent += units;
    void d;
    return true;
  }

  async purgeDiagnosticsBefore(cutoffIso: string, cutoffDate: string) {
    let ops = 0;
    for (const [key, op] of this.ops) {
      if (op.createdAt < cutoffIso) {
        this.ops.delete(key);
        ops++;
      }
    }
    let daily = 0;
    for (const date of this.daily.keys()) {
      if (date < cutoffDate) {
        this.daily.delete(date);
        daily++;
      }
    }
    return { ops, daily };
  }
}

type RunResult = { meta?: { changes?: number } };

function changesOf(result: unknown): number {
  return (result as RunResult)?.meta?.changes ?? 0;
}

export class D1AiStore implements AiStore {
  constructor(private db: D1DatabaseLike) {}

  private async fetchLedgerRow(userId: string): Promise<LedgerRecord> {
    const row = await this.db
      .prepare(
        "SELECT user_id AS userId, status, active_job_id AS activeJobId, updated_at AS updatedAt FROM credit_ledger WHERE user_id = ?",
      )
      .bind(userId)
      .first<LedgerRecord>();
    return (
      row ?? { userId, status: "available" as CreditStatus, activeJobId: null, updatedAt: nowIso() }
    );
  }

  async ensureLedger(userId: string) {
    await this.db
      .prepare(
        "INSERT INTO credit_ledger (user_id, status, active_job_id, updated_at) VALUES (?, 'available', NULL, ?) ON CONFLICT(user_id) DO NOTHING",
      )
      .bind(userId, nowIso())
      .run();
    return this.fetchLedgerRow(userId);
  }

  async getLedger(userId: string) {
    const existing = await this.fetchLedgerRow(userId);
    if (existing.updatedAt === nowIso()) return existing;
    // fetchLedgerRow returns a fresh default when no row exists; ensure the row.
    const row = await this.db
      .prepare("SELECT user_id FROM credit_ledger WHERE user_id = ?")
      .bind(userId)
      .first();
    if (!row) await this.ensureLedger(userId);
    return this.fetchLedgerRow(userId);
  }

  private async recordOp(op: OpRecord) {
    await this.db
      .prepare(
        "INSERT INTO idempotency_ops (op_key, user_id, job_id, action, outcome, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(op_key) DO NOTHING",
      )
      .bind(op.key, op.userId, op.jobId, op.action, op.outcome, nowIso())
      .run();
  }

  private async hasOp(key: string): Promise<boolean> {
    const row = await this.db
      .prepare("SELECT op_key FROM idempotency_ops WHERE op_key = ?")
      .bind(key)
      .first();
    return row !== null;
  }

  async reserve(userId: string, jobId: string, idemKey: string): Promise<ReserveResult> {
    const opKey = `reserve:${idemKey}`;
    if (await this.hasOp(opKey)) {
      const l = await this.getLedger(userId);
      return l.status === "reserved" && l.activeJobId === jobId
        ? { ok: true, replay: true }
        : { ok: false, reason: "op_replay" };
    }
    await this.ensureLedger(userId);
    const res = await this.db
      .prepare(
        "UPDATE credit_ledger SET status = 'reserved', active_job_id = ?, updated_at = ? WHERE user_id = ? AND status = 'available'",
      )
      .bind(jobId, nowIso(), userId)
      .run();
    if (changesOf(res) !== 1) {
      const l = await this.getLedger(userId);
      return { ok: false, reason: l.status === "used" ? "used" : "reserved" };
    }
    await this.recordOp({
      key: opKey,
      userId,
      jobId,
      action: "reserve",
      outcome: "reserved",
      createdAt: nowIso(),
    });
    return { ok: true, replay: false };
  }

  async consume(userId: string, jobId: string, idemKey: string): Promise<ReserveResult> {
    const opKey = `consume:${idemKey}`;
    const res = await this.db
      .prepare(
        "UPDATE credit_ledger SET status = 'used', updated_at = ? WHERE user_id = ? AND status = 'reserved' AND active_job_id = ?",
      )
      .bind(nowIso(), userId, jobId)
      .run();
    if (changesOf(res) === 1) {
      await this.recordOp({
        key: opKey,
        userId,
        jobId,
        action: "consume",
        outcome: "used",
        createdAt: nowIso(),
      });
      return { ok: true, replay: false };
    }
    if (await this.hasOp(opKey)) return { ok: true, replay: true };
    return { ok: false, reason: "not_reserved" };
  }

  async release(userId: string, jobId: string, idemKey: string): Promise<ReserveResult> {
    const opKey = `release:${idemKey}`;
    const res = await this.db
      .prepare(
        "UPDATE credit_ledger SET status = 'available', active_job_id = NULL, updated_at = ? WHERE user_id = ? AND status = 'reserved' AND active_job_id = ?",
      )
      .bind(nowIso(), userId, jobId)
      .run();
    if (changesOf(res) === 1) {
      await this.recordOp({
        key: opKey,
        userId,
        jobId,
        action: "release",
        outcome: "available",
        createdAt: nowIso(),
      });
      return { ok: true, replay: false };
    }
    if (await this.hasOp(opKey)) return { ok: true, replay: true };
    return { ok: false, reason: "not_reserved" };
  }

  async getDaily(date: string, cap: number) {
    await this.db
      .prepare(
        "INSERT INTO daily_budget (date_utc, spent_units, cap_units) VALUES (?, 0, ?) ON CONFLICT(date_utc) DO NOTHING",
      )
      .bind(date, cap)
      .run();
    const row = await this.db
      .prepare(
        "SELECT date_utc AS date, spent_units AS spent, cap_units AS cap FROM daily_budget WHERE date_utc = ?",
      )
      .bind(date)
      .first<DailyBudgetRecord>();
    return row ?? { date, spent: 0, cap };
  }

  async trySpendDaily(date: string, units: number, cap: number) {
    await this.getDaily(date, cap);
    const res = await this.db
      .prepare(
        "UPDATE daily_budget SET spent_units = spent_units + ? WHERE date_utc = ? AND spent_units + ? <= cap_units",
      )
      .bind(units, date, units)
      .run();
    return changesOf(res) === 1;
  }

  async purgeDiagnosticsBefore(cutoffIso: string, cutoffDate: string) {
    const opsRes = await this.db
      .prepare("DELETE FROM idempotency_ops WHERE created_at < ?")
      .bind(cutoffIso)
      .run();
    const dailyRes = await this.db
      .prepare("DELETE FROM daily_budget WHERE date_utc < ?")
      .bind(cutoffDate)
      .run();
    return { ops: changesOf(opsRes), daily: changesOf(dailyRes) };
  }
}

let memorySingleton: InMemoryAiStore | null = null;

export function getAiStore(db: D1DatabaseLike | undefined): AiStore {
  if (db) return new D1AiStore(db);
  memorySingleton ??= new InMemoryAiStore();
  return memorySingleton;
}

export function todayUtc(): string {
  return new Date().toISOString().slice(0, 10);
}
