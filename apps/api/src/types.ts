export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatement;
}

export interface KvLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string, options?: { expirationTtl?: number }): Promise<void>;
  delete(key: string): Promise<void>;
}

export interface R2ObjectBodyLike {
  arrayBuffer(): Promise<ArrayBuffer>;
  httpMetadata?: { contentType?: string };
}

export interface R2BucketLike {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | ReadableStream | string | Blob,
    options?: { httpMetadata?: { contentType?: string } },
  ): Promise<unknown>;
  get(key: string): Promise<R2ObjectBodyLike | null>;
  delete(keys: string | string[]): Promise<void>;
}

export interface ApiEnv {
  DB?: D1DatabaseLike;
  KV?: KvLike;
  ENV?: string;
  SELF_HOST?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  AUTH_REDIRECT_URI?: string;
  WEB_ORIGIN?: string;
  ALLOW_DEV_LOGIN?: string;
  /** Self-host owner email for the single local workspace account. */
  SELF_HOST_OWNER_EMAIL?: string;
  /** SQLite file path (Bun/Docker self-host only; Workers uses D1). */
  SQLITE_PATH?: string;
  /** Local uploads directory (Bun/Docker self-host only; Workers uses R2). */
  UPLOADS_DIR?: string;
  ASSETS_BUCKET?: R2BucketLike;
  KEY_ENCRYPTION_SECRET?: string;
  DAILY_FREE_CAP_UNITS?: string;
  AI?: { run(model: string, inputs: Record<string, unknown>): Promise<unknown> };
  AI_JOBS?: { send(message: unknown): Promise<void> };
  /** Workers Static Assets binding (web SPA), present in production deploys. */
  ASSETS?: { fetch(request: Request): Promise<Response> };
  /** Sponsor credentials for the 1 free presentation (Phase 4 jobs). */
  FREE_PROVIDER?: string;
  FREE_API_KEY?: string;
  TOKEN_HARBOR_API_KEY?: string;
  FREE_BASE_URL?: string;
  FREE_MODEL?: string;
  FREE_ACCOUNT_ID?: string;
  /** Optional stock photo provider keys (Phase V4). */
  UNSPLASH_ACCESS_KEY?: string;
  PEXELS_API_KEY?: string;
}

export type UiLang = "en" | "id";
export type UserStatus = "active" | "blocked";

export interface UserRecord {
  id: string;
  googleSub: string | null;
  email: string;
  name: string | null;
  uiLang: UiLang;
  deckLang: UiLang;
  status: UserStatus;
  onboardingDone: boolean;
  createdAt: string;
}

export interface SessionRecord {
  id: string;
  userId: string;
  tokenHash: string;
  /** Bumped on Forget-key / logout-purge so stale BYOK cache entries die instantly. */
  keyEpoch: number;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

export interface UserStore {
  findUserByGoogleSub(sub: string): Promise<UserRecord | null>;
  findUserByEmail(email: string): Promise<UserRecord | null>;
  countUsers(): Promise<number>;
  findUserById(id: string): Promise<UserRecord | null>;
  createUser(data: Omit<UserRecord, "id" | "createdAt">): Promise<UserRecord>;
  updateUser(id: string, patch: Partial<UserRecord>): Promise<UserRecord | null>;
  deleteUser(id: string): Promise<void>;
  createSession(s: SessionRecord): Promise<void>;
  findSessionByTokenHash(hash: string): Promise<SessionRecord | null>;
  revokeSession(id: string): Promise<void>;
  revokeAllSessions(userId: string): Promise<void>;
  bumpKeyEpoch(sessionId: string): Promise<number>;
  /** Phase 6 cron: delete revoked/expired sessions older than the cutoff. */
  purgeStaleSessionsBefore(cutoffIso: string): Promise<number>;
}

export interface ApiVariables {
  store: UserStore;
  user?: UserRecord;
  session?: SessionRecord;
}

export const SESSION_COOKIE = "azslides_session";
export const STATE_COOKIE = "azslides_oauth_state";
export const SESSION_DAYS = 30;
