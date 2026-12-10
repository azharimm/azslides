export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}

export interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatement;
}

export interface ApiEnv {
  DB?: D1DatabaseLike;
  ENV?: string;
  SELF_HOST?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  AUTH_REDIRECT_URI?: string;
  WEB_ORIGIN?: string;
  ALLOW_DEV_LOGIN?: string;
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
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

export interface UserStore {
  findUserByGoogleSub(sub: string): Promise<UserRecord | null>;
  findUserById(id: string): Promise<UserRecord | null>;
  createUser(data: Omit<UserRecord, "id" | "createdAt">): Promise<UserRecord>;
  updateUser(id: string, patch: Partial<UserRecord>): Promise<UserRecord | null>;
  deleteUser(id: string): Promise<void>;
  createSession(s: SessionRecord): Promise<void>;
  findSessionByTokenHash(hash: string): Promise<SessionRecord | null>;
  revokeSession(id: string): Promise<void>;
  revokeAllSessions(userId: string): Promise<void>;
}

export const SESSION_COOKIE = "azslides_session";
export const STATE_COOKIE = "azslides_oauth_state";
export const SESSION_DAYS = 30;
