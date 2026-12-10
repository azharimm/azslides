import { newId } from "./crypto.ts";
import type { D1DatabaseLike, SessionRecord, UserRecord, UserStore } from "./types.ts";

type UserRow = {
  id: string;
  google_sub: string | null;
  email: string;
  name: string | null;
  ui_lang: string;
  deck_lang: string;
  status: string;
  onboarding_done: number;
  created_at: string;
};

function rowToUser(r: UserRow): UserRecord {
  return {
    id: r.id,
    googleSub: r.google_sub,
    email: r.email,
    name: r.name,
    uiLang: r.ui_lang === "id" ? "id" : "en",
    deckLang: r.deck_lang === "id" ? "id" : "en",
    status: r.status === "blocked" ? "blocked" : "active",
    onboardingDone: r.onboarding_done === 1,
    createdAt: r.created_at,
  };
}

/** Dev/test store. Production uses D1Store when a DB binding exists. */
export class InMemoryStore implements UserStore {
  users = new Map<string, UserRecord>();
  sessions = new Map<string, SessionRecord>();

  async findUserByGoogleSub(sub: string) {
    return [...this.users.values()].find((u) => u.googleSub === sub) ?? null;
  }
  async findUserByEmail(email: string) {
    return [...this.users.values()].find((u) => u.email === email) ?? null;
  }
  async countUsers() {
    return this.users.size;
  }
  async findUserById(id: string) {
    return this.users.get(id) ?? null;
  }
  async createUser(data: Omit<UserRecord, "id" | "createdAt">) {
    const user: UserRecord = {
      ...data,
      id: newId("usr"),
      createdAt: new Date().toISOString(),
    };
    this.users.set(user.id, user);
    return user;
  }
  async updateUser(id: string, patch: Partial<UserRecord>) {
    const cur = this.users.get(id);
    if (!cur) return null;
    const next = { ...cur, ...patch, id: cur.id };
    this.users.set(id, next);
    return next;
  }
  async deleteUser(id: string) {
    this.users.delete(id);
    for (const [sid, s] of this.sessions) if (s.userId === id) this.sessions.delete(sid);
  }
  async createSession(s: SessionRecord) {
    this.sessions.set(s.id, s);
  }
  async findSessionByTokenHash(hash: string) {
    const s = [...this.sessions.values()].find((x) => x.tokenHash === hash && !x.revokedAt);
    return s ?? null;
  }
  async revokeSession(id: string) {
    const s = this.sessions.get(id);
    if (s) s.revokedAt = new Date().toISOString();
  }
  async revokeAllSessions(userId: string) {
    for (const s of this.sessions.values()) {
      if (s.userId === userId && !s.revokedAt) s.revokedAt = new Date().toISOString();
    }
  }
  async bumpKeyEpoch(sessionId: string) {
    const s = this.sessions.get(sessionId);
    if (!s) return 0;
    s.keyEpoch = (s.keyEpoch ?? 0) + 1;
    return s.keyEpoch;
  }
  async purgeStaleSessionsBefore(cutoffIso: string) {
    let n = 0;
    for (const [sid, s] of this.sessions) {
      const stale =
        (s.revokedAt !== null && s.revokedAt < cutoffIso) ||
        new Date(s.expiresAt).getTime() < new Date(cutoffIso).getTime();
      if (stale) {
        this.sessions.delete(sid);
        n++;
      }
    }
    return n;
  }
}

export class D1Store implements UserStore {
  constructor(private db: D1DatabaseLike) {}

  async findUserByGoogleSub(sub: string) {
    const row = await this.db
      .prepare("SELECT * FROM users WHERE google_sub = ?")
      .bind(sub)
      .first<UserRow>();
    return row ? rowToUser(row) : null;
  }
  async findUserByEmail(email: string) {
    const row = await this.db
      .prepare("SELECT * FROM users WHERE email = ?")
      .bind(email)
      .first<UserRow>();
    return row ? rowToUser(row) : null;
  }
  async countUsers() {
    const row = await this.db.prepare("SELECT COUNT(*) AS n FROM users").first<{ n: number }>();
    return Number(row?.n ?? 0);
  }
  async findUserById(id: string) {
    const row = await this.db.prepare("SELECT * FROM users WHERE id = ?").bind(id).first<UserRow>();
    return row ? rowToUser(row) : null;
  }
  async createUser(data: Omit<UserRecord, "id" | "createdAt">) {
    const user: UserRecord = {
      ...data,
      id: newId("usr"),
      createdAt: new Date().toISOString(),
    };
    await this.db
      .prepare(
        "INSERT INTO users (id, google_sub, email, name, ui_lang, deck_lang, status, onboarding_done, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        user.id,
        user.googleSub,
        user.email,
        user.name,
        user.uiLang,
        user.deckLang,
        user.status,
        user.onboardingDone ? 1 : 0,
        user.createdAt,
      )
      .run();
    return user;
  }
  async updateUser(id: string, patch: Partial<UserRecord>) {
    const cur = await this.findUserById(id);
    if (!cur) return null;
    const next = { ...cur, ...patch, id: cur.id };
    await this.db
      .prepare(
        "UPDATE users SET email = ?, name = ?, ui_lang = ?, deck_lang = ?, status = ?, onboarding_done = ? WHERE id = ?",
      )
      .bind(
        next.email,
        next.name,
        next.uiLang,
        next.deckLang,
        next.status,
        next.onboardingDone ? 1 : 0,
        id,
      )
      .run();
    return next;
  }
  async deleteUser(id: string) {
    await this.db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(id).run();
    await this.db.prepare("DELETE FROM users WHERE id = ?").bind(id).run();
  }
  async createSession(s: SessionRecord) {
    await this.db
      .prepare(
        "INSERT INTO sessions (id, user_id, token_hash, key_epoch, created_at, expires_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(s.id, s.userId, s.tokenHash, s.keyEpoch ?? 0, s.createdAt, s.expiresAt, s.revokedAt)
      .run();
  }
  async findSessionByTokenHash(hash: string) {
    const row = await this.db
      .prepare(
        "SELECT id, user_id AS userId, token_hash AS tokenHash, key_epoch AS keyEpoch, created_at AS createdAt, expires_at AS expiresAt, revoked_at AS revokedAt FROM sessions WHERE token_hash = ? AND revoked_at IS NULL",
      )
      .bind(hash)
      .first<SessionRecord>();
    return row ? { ...row, keyEpoch: row.keyEpoch ?? 0 } : null;
  }
  async bumpKeyEpoch(sessionId: string) {
    await this.db
      .prepare("UPDATE sessions SET key_epoch = key_epoch + 1 WHERE id = ?")
      .bind(sessionId)
      .run();
    const row = await this.db
      .prepare("SELECT key_epoch AS keyEpoch FROM sessions WHERE id = ?")
      .bind(sessionId)
      .first<{ keyEpoch: number }>();
    return row?.keyEpoch ?? 0;
  }
  async revokeSession(id: string) {
    await this.db
      .prepare("UPDATE sessions SET revoked_at = ? WHERE id = ?")
      .bind(new Date().toISOString(), id)
      .run();
  }
  async revokeAllSessions(userId: string) {
    await this.db
      .prepare("UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL")
      .bind(new Date().toISOString(), userId)
      .run();
  }
  async purgeStaleSessionsBefore(cutoffIso: string) {
    const res = (await this.db
      .prepare(
        "DELETE FROM sessions WHERE (revoked_at IS NOT NULL AND revoked_at < ?) OR expires_at < ?",
      )
      .bind(cutoffIso, cutoffIso)
      .run()) as { meta?: { changes?: number } };
    return res?.meta?.changes ?? 0;
  }
}

let memorySingleton: InMemoryStore | null = null;
export function getStore(db: D1DatabaseLike | undefined): UserStore {
  if (db) return new D1Store(db);
  memorySingleton ??= new InMemoryStore();
  return memorySingleton;
}
