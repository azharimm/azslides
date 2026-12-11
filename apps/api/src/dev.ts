import { D1AiStore } from "./ai-store.ts";
import { D1AssetMetaStore, getAssetBlobStore } from "./assets-store.ts";
import { createApp } from "./auth.ts";
import { D1DeckStore } from "./decks-store.ts";
import { sponsorCredsFromEnv } from "./job-service.ts";
import { applyMigrations, BunSqliteDatabase, migrationsDir, SqliteKv } from "./sqlite.ts";
import { D1Store } from "./store.ts";
import type { ApiEnv } from "./types.ts";

// Local Bun dev server (Workers runtime is exercised later via wrangler dev).
// Set SQLITE_PATH to persist users/decks/ledger in SQLite (Docker self-host mode).
const sqlitePath = process.env.SQLITE_PATH;
const sqlite = sqlitePath ? new BunSqliteDatabase(sqlitePath) : null;
if (sqlite) {
  const applied = applyMigrations(sqlite, migrationsDir());
  if (applied.length > 0) console.log(`AzSlides migrations applied: ${applied.join(", ")}`);
}

const app = createApp({
  ...(sqlite
    ? {
        store: new D1Store(sqlite),
        aiStore: new D1AiStore(sqlite),
        deckStore: new D1DeckStore(sqlite),
        assetMetaStore: new D1AssetMetaStore(sqlite),
        assetBlobStore: getAssetBlobStore({
          SQLITE_PATH: sqlitePath,
          UPLOADS_DIR: process.env.UPLOADS_DIR,
        }),
        kv: new SqliteKv(sqlite.db),
      }
    : {}),
  allowDevLogin: process.env.ALLOW_DEV_LOGIN !== "false",
  selfHost: process.env.SELF_HOST === "true",
  // Local-dev only fallback; production/self-host must set KEY_ENCRYPTION_SECRET.
  encryptionSecret: process.env.KEY_ENCRYPTION_SECRET ?? "dev-only-secret-do-not-use-in-production",
  // Sponsor key for the free presentation, when provided locally (ignored in self-host).
  sponsorCreds: sponsorCredsFromEnv({
    FREE_PROVIDER: process.env.FREE_PROVIDER,
    FREE_API_KEY: process.env.FREE_API_KEY,
    TOKEN_HARBOR_API_KEY: process.env.TOKEN_HARBOR_API_KEY,
    FREE_BASE_URL: process.env.FREE_BASE_URL,
    FREE_MODEL: process.env.FREE_MODEL,
    FREE_ACCOUNT_ID: process.env.FREE_ACCOUNT_ID,
  }),
});

const envFromProcess = (): ApiEnv => ({
  SELF_HOST: process.env.SELF_HOST,
  SELF_HOST_OWNER_EMAIL: process.env.SELF_HOST_OWNER_EMAIL,
  GOOGLE_CLIENT_ID: process.env.GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET: process.env.GOOGLE_CLIENT_SECRET,
  AUTH_REDIRECT_URI: process.env.AUTH_REDIRECT_URI,
  WEB_ORIGIN: process.env.WEB_ORIGIN,
  ALLOW_DEV_LOGIN: process.env.ALLOW_DEV_LOGIN,
  KEY_ENCRYPTION_SECRET: process.env.KEY_ENCRYPTION_SECRET,
  DAILY_FREE_CAP_UNITS: process.env.DAILY_FREE_CAP_UNITS,
  UPLOADS_DIR: process.env.UPLOADS_DIR,
  ENV: process.env.ENV,
});

const port = Number(process.env.PORT ?? "3000");
Bun.serve({ port, fetch: (req) => app.fetch(req, envFromProcess()) });
console.log(`AzSlides API dev server http://localhost:${port}`);
