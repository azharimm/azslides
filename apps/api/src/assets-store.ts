import { mkdir, readFile, unlink, writeFile } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { ApiEnv, D1DatabaseLike, R2BucketLike } from "./types.ts";

export type AssetSource = "upload" | "unsplash" | "pexels";
export type AllowedAssetMime = "image/jpeg" | "image/png" | "image/webp";

export interface AssetRecord {
  id: string;
  userId: string;
  deckId: string;
  mime: AllowedAssetMime;
  bytes: number;
  source: AssetSource;
  credit: string | null;
  storageKey: string;
  createdAt: string;
}

export interface AssetMetaStore {
  createAsset(asset: AssetRecord): Promise<AssetRecord>;
  getAsset(id: string): Promise<AssetRecord | null>;
  listAssetsForDeck(deckId: string): Promise<AssetRecord[]>;
  countAssetsForDeck(deckId: string): Promise<number>;
  sumActiveBytesForUser(userId: string, activeDeckIds: Set<string>): Promise<number>;
  deleteAsset(id: string): Promise<void>;
  listAssetsForDecks(deckIds: string[]): Promise<AssetRecord[]>;
  deleteAssetsForDecks(deckIds: string[]): Promise<void>;
}

export interface AssetBlobStore {
  put(key: string, data: Uint8Array, mime: AllowedAssetMime): Promise<void>;
  get(key: string): Promise<{ data: Uint8Array; mime?: string } | null>;
  delete(key: string): Promise<void>;
}

/**
 * Inspect file magic bytes to allow only JPEG, PNG, and WebP.
 * Rejects SVG, HTML, scripts, and disguised payloads regardless of Content-Type.
 */
export function detectImageMime(bytes: Uint8Array): AllowedAssetMime | null {
  if (bytes.length < 12) return null;
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return "image/jpeg";
  }
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return "image/png";
  }
  if (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return "image/webp";
  }
  return null;
}

export function mimeExtension(mime: AllowedAssetMime): string {
  switch (mime) {
    case "image/jpeg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
  }
}

export function buildAssetStorageKey(
  userId: string,
  deckId: string,
  assetId: string,
  mime: AllowedAssetMime,
): string {
  return `users/${userId}/decks/${deckId}/${assetId}.${mimeExtension(mime)}`;
}

// ---- Metadata stores -------------------------------------------------------

export class InMemoryAssetMetaStore implements AssetMetaStore {
  assets = new Map<string, AssetRecord>();

  async createAsset(asset: AssetRecord) {
    const copy = { ...asset };
    this.assets.set(asset.id, copy);
    return { ...copy };
  }

  async getAsset(id: string) {
    const item = this.assets.get(id);
    return item ? { ...item } : null;
  }

  async listAssetsForDeck(deckId: string) {
    return [...this.assets.values()]
      .filter((a) => a.deckId === deckId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((a) => ({ ...a }));
  }

  async countAssetsForDeck(deckId: string) {
    let n = 0;
    for (const a of this.assets.values()) {
      if (a.deckId === deckId) n++;
    }
    return n;
  }

  async sumActiveBytesForUser(userId: string, activeDeckIds: Set<string>) {
    let total = 0;
    for (const a of this.assets.values()) {
      if (a.userId === userId && activeDeckIds.has(a.deckId)) total += a.bytes;
    }
    return total;
  }

  async deleteAsset(id: string) {
    this.assets.delete(id);
  }

  async listAssetsForDecks(deckIds: string[]) {
    const set = new Set(deckIds);
    return [...this.assets.values()].filter((a) => set.has(a.deckId)).map((a) => ({ ...a }));
  }

  async deleteAssetsForDecks(deckIds: string[]) {
    const set = new Set(deckIds);
    for (const [id, a] of this.assets) {
      if (set.has(a.deckId)) this.assets.delete(id);
    }
  }
}

interface AssetRow {
  id: string;
  user_id: string;
  deck_id: string;
  mime: string;
  bytes: number;
  source: string;
  credit: string | null;
  storage_key: string;
  created_at: string;
}

function rowToAsset(r: AssetRow): AssetRecord {
  return {
    id: r.id,
    userId: r.user_id,
    deckId: r.deck_id,
    mime: r.mime as AllowedAssetMime,
    bytes: r.bytes,
    source: (r.source === "unsplash" || r.source === "pexels" ? r.source : "upload") as AssetSource,
    credit: r.credit,
    storageKey: r.storage_key,
    createdAt: r.created_at,
  };
}

export class D1AssetMetaStore implements AssetMetaStore {
  constructor(private db: D1DatabaseLike) {}

  async createAsset(asset: AssetRecord) {
    await this.db
      .prepare(
        `INSERT INTO deck_assets (id, user_id, deck_id, mime, bytes, source, credit, storage_key, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(
        asset.id,
        asset.userId,
        asset.deckId,
        asset.mime,
        asset.bytes,
        asset.source,
        asset.credit,
        asset.storageKey,
        asset.createdAt,
      )
      .run();
    return asset;
  }

  async getAsset(id: string) {
    const row = await this.db
      .prepare("SELECT * FROM deck_assets WHERE id = ?")
      .bind(id)
      .first<AssetRow>();
    return row ? rowToAsset(row) : null;
  }

  async listAssetsForDeck(deckId: string) {
    const { results } = await this.db
      .prepare("SELECT * FROM deck_assets WHERE deck_id = ? ORDER BY created_at ASC")
      .bind(deckId)
      .all<AssetRow>();
    return (results ?? []).map(rowToAsset);
  }

  async countAssetsForDeck(deckId: string) {
    const row = await this.db
      .prepare("SELECT COUNT(*) AS cnt FROM deck_assets WHERE deck_id = ?")
      .bind(deckId)
      .first<{ cnt: number }>();
    return Number(row?.cnt ?? 0);
  }

  async sumActiveBytesForUser(userId: string, _activeDeckIds?: Set<string>) {
    const row = await this.db
      .prepare(
        `SELECT COALESCE(SUM(a.bytes), 0) AS total
         FROM deck_assets a
         JOIN decks d ON d.id = a.deck_id
         WHERE a.user_id = ? AND d.deleted_at IS NULL`,
      )
      .bind(userId)
      .first<{ total: number }>();
    return Number(row?.total ?? 0);
  }

  async deleteAsset(id: string) {
    await this.db.prepare("DELETE FROM deck_assets WHERE id = ?").bind(id).run();
  }

  async listAssetsForDecks(deckIds: string[]) {
    if (deckIds.length === 0) return [];
    const placeholders = deckIds.map(() => "?").join(", ");
    const { results } = await this.db
      .prepare(`SELECT * FROM deck_assets WHERE deck_id IN (${placeholders})`)
      .bind(...deckIds)
      .all<AssetRow>();
    return (results ?? []).map(rowToAsset);
  }

  async deleteAssetsForDecks(deckIds: string[]) {
    if (deckIds.length === 0) return;
    const placeholders = deckIds.map(() => "?").join(", ");
    await this.db
      .prepare(`DELETE FROM deck_assets WHERE deck_id IN (${placeholders})`)
      .bind(...deckIds)
      .run();
  }
}

// ---- Blob stores -----------------------------------------------------------

export class InMemoryAssetBlobStore implements AssetBlobStore {
  blobs = new Map<string, { data: Uint8Array; mime: AllowedAssetMime }>();

  async put(key: string, data: Uint8Array, mime: AllowedAssetMime) {
    this.blobs.set(key, { data: new Uint8Array(data), mime });
  }

  async get(key: string) {
    const entry = this.blobs.get(key);
    return entry ? { data: new Uint8Array(entry.data), mime: entry.mime } : null;
  }

  async delete(key: string) {
    this.blobs.delete(key);
  }
}

export class R2AssetBlobStore implements AssetBlobStore {
  constructor(private bucket: R2BucketLike) {}

  async put(key: string, data: Uint8Array, mime: AllowedAssetMime) {
    await this.bucket.put(key, data, { httpMetadata: { contentType: mime } });
  }

  async get(key: string) {
    const obj = await this.bucket.get(key);
    if (!obj) return null;
    const buf = await obj.arrayBuffer();
    return { data: new Uint8Array(buf), mime: obj.httpMetadata?.contentType };
  }

  async delete(key: string) {
    await this.bucket.delete(key);
  }
}

function safeLocalPath(baseDir: string, key: string): string {
  if (!/^[a-zA-Z0-9/_.-]+$/.test(key) || key.includes("..") || key.startsWith("/")) {
    throw new Error("invalid_storage_key");
  }
  const root = resolve(baseDir);
  const full = resolve(root, key);
  if (!full.startsWith(`${root}/`) && full !== root) {
    throw new Error("invalid_storage_key");
  }
  return full;
}

export class LocalAssetBlobStore implements AssetBlobStore {
  constructor(private baseDir: string) {}

  async put(key: string, data: Uint8Array, _mime?: AllowedAssetMime) {
    const full = safeLocalPath(this.baseDir, key);
    await new Promise<void>((res, rej) =>
      mkdir(dirname(full), { recursive: true }, (err) => (err ? rej(err) : res())),
    );
    await new Promise<void>((res, rej) => writeFile(full, data, (err) => (err ? rej(err) : res())));
  }

  async get(key: string) {
    const full = safeLocalPath(this.baseDir, key);
    return await new Promise<{ data: Uint8Array } | null>((res) =>
      readFile(full, (err, buf) => (err ? res(null) : res({ data: new Uint8Array(buf) }))),
    );
  }

  async delete(key: string) {
    const full = safeLocalPath(this.baseDir, key);
    await new Promise<void>((res) => unlink(full, () => res()));
  }
}

let memoryMetaSingleton: InMemoryAssetMetaStore | null = null;
let memoryBlobSingleton: InMemoryAssetBlobStore | null = null;

export function getAssetMetaStore(db: D1DatabaseLike | undefined): AssetMetaStore {
  if (db) return new D1AssetMetaStore(db);
  memoryMetaSingleton ??= new InMemoryAssetMetaStore();
  return memoryMetaSingleton;
}

export function getAssetBlobStore(
  env: Pick<ApiEnv, "ASSETS_BUCKET" | "UPLOADS_DIR" | "SQLITE_PATH"> | undefined,
): AssetBlobStore {
  if (env?.ASSETS_BUCKET) return new R2AssetBlobStore(env.ASSETS_BUCKET);
  const uploadsDir =
    env?.UPLOADS_DIR ?? (env?.SQLITE_PATH ? join(dirname(env.SQLITE_PATH), "uploads") : undefined);
  if (uploadsDir) return new LocalAssetBlobStore(uploadsDir);
  memoryBlobSingleton ??= new InMemoryAssetBlobStore();
  return memoryBlobSingleton;
}
