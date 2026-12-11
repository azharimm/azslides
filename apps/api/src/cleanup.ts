import { type AiStore, getAiStore } from "./ai-store.ts";
import {
  type AssetBlobStore,
  type AssetMetaStore,
  getAssetBlobStore,
  getAssetMetaStore,
} from "./assets-store.ts";
import { type DeckStore, getDeckStore } from "./decks-store.ts";
import { getStore } from "./store.ts";
import type { ApiEnv, UserStore } from "./types.ts";

export interface CleanupResult {
  jobs: number;
  decks: number;
  assets: number;
  sessions: number;
  ops: number;
  daily: number;
}

export interface CleanupStores {
  userStore?: UserStore;
  deckStore?: DeckStore;
  aiStore?: AiStore;
  assetMetaStore?: AssetMetaStore;
  assetBlobStore?: AssetBlobStore;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Phase 6 retention (Workers Cron, daily 03:00 UTC):
 * - failed/cancelled jobs older than 24h
 * - soft-deleted decks older than 24h (their jobs cascade)
 * - diagnostic metadata (idempotency ops, old daily-budget rows) older than 7 days
 * - revoked/expired sessions older than 7 days
 * No export artifacts exist server-side (PPTX is generated in the browser).
 */
export async function runCleanup(
  env: ApiEnv | undefined,
  stores: CleanupStores = {},
  now = new Date(),
): Promise<CleanupResult> {
  const userStore = stores.userStore ?? getStore(env?.DB);
  const deckStore = stores.deckStore ?? getDeckStore(env?.DB);
  const aiStore = stores.aiStore ?? getAiStore(env?.DB);
  const assetMetaStore = stores.assetMetaStore ?? getAssetMetaStore(env?.DB);
  const assetBlobStore = stores.assetBlobStore ?? getAssetBlobStore(env);
  const cutoff24 = new Date(now.getTime() - DAY_MS).toISOString();
  const cutoff7Date = new Date(now.getTime() - 7 * DAY_MS);
  const cutoff7 = cutoff7Date.toISOString();
  const expiredDeckIds = await deckStore.listDeletedDeckIdsBefore(cutoff24);
  const expiredAssets = await assetMetaStore.listAssetsForDecks(expiredDeckIds);
  for (const asset of expiredAssets) {
    await assetBlobStore.delete(asset.storageKey).catch(() => undefined);
  }
  await assetMetaStore.deleteAssetsForDecks(expiredDeckIds);
  const jobs = await deckStore.purgeFinishedJobsBefore(cutoff24);
  const decks = await deckStore.purgeDeletedDecksBefore(cutoff24);
  const sessions = await userStore.purgeStaleSessionsBefore(cutoff7);
  const diag = await aiStore.purgeDiagnosticsBefore(cutoff7, cutoff7.slice(0, 10));
  return {
    jobs,
    decks,
    assets: expiredAssets.length,
    sessions,
    ops: diag.ops,
    daily: diag.daily,
  };
}
