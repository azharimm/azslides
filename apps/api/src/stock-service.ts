import { LIMITS } from "@azslides/shared";
import { type AllowedAssetMime, detectImageMime } from "./assets-store.ts";
import type { ApiEnv, KvLike } from "./types.ts";

export type StockProvider = "unsplash" | "pexels";

export interface StockConfig {
  unsplashAccessKey?: string;
  pexelsApiKey?: string;
}

export interface StockPhotoResult {
  id: string;
  provider: StockProvider;
  thumbUrl: string;
  fetchUrl: string;
  alt: string;
  credit: string;
  photographer: string;
  photographerUrl: string;
  providerUrl: string;
  downloadLocation?: string;
  width: number;
  height: number;
}

export interface StockSearchResponse {
  photos: StockPhotoResult[];
  provider: StockProvider | null;
  configured: boolean;
  exhausted: boolean;
}

export interface StockSearchOptions {
  provider?: "auto" | StockProvider;
  perPage?: number;
  fetchFn?: typeof fetch;
  kv?: KvLike;
  timeoutMs?: number;
}

const STOCK_SEARCH_TTL_SEC = 600;
const STOCK_PHOTO_TTL_SEC = 3600;

export function stockConfigFromEnv(env: ApiEnv | undefined): StockConfig {
  const unsplashAccessKey = env?.UNSPLASH_ACCESS_KEY?.trim() || undefined;
  const pexelsApiKey = env?.PEXELS_API_KEY?.trim() || undefined;
  return { unsplashAccessKey, pexelsApiKey };
}

export function hasStockConfig(cfg: StockConfig | undefined): boolean {
  return Boolean(cfg?.unsplashAccessKey || cfg?.pexelsApiKey);
}

function stripUnsafeChars(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    out += code < 32 || code === 127 || raw[i] === "<" || raw[i] === ">" ? " " : raw[i];
  }
  return out;
}

export function sanitizeStockQuery(raw: string): string {
  return stripUnsafeChars(raw).replace(/\s+/g, " ").trim().slice(0, 100);
}

function cleanText(raw: string | null | undefined, maxLen: number): string {
  if (!raw) return "";
  return stripUnsafeChars(raw)
    .replace(/javascript\s*:/gi, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function formatStockCredit(photographer: string, provider: StockProvider): string {
  const name = cleanText(photographer, 120) || "Photographer";
  const label = provider === "unsplash" ? "Unsplash" : "Pexels";
  return `${name} · ${label}`.slice(0, 160);
}

export const UNSPLASH_UTM_PARAMS = {
  utm_source: "AzSlides",
  utm_medium: "referral",
} as const;

export function buildUnsplashReferralUrl(rawUrl?: string | null, username?: string | null): string {
  const base = "https://unsplash.com/";
  let target: URL | null = null;
  if (rawUrl) {
    try {
      const candidate = new URL(rawUrl);
      const host = candidate.hostname.toLowerCase();
      if (
        candidate.protocol === "https:" &&
        !candidate.username &&
        !candidate.password &&
        !candidate.port &&
        (host === "unsplash.com" || host === "www.unsplash.com")
      ) {
        target = candidate;
      }
    } catch {
      target = null;
    }
  }
  if (!target && username && /^[a-zA-Z0-9_-]{1,80}$/.test(username.trim())) {
    target = new URL(`/@${username.trim()}`, base);
  }
  if (!target) {
    target = new URL(base);
  }
  target.searchParams.set("utm_source", UNSPLASH_UTM_PARAMS.utm_source);
  target.searchParams.set("utm_medium", UNSPLASH_UTM_PARAMS.utm_medium);
  return target.toString();
}

export function buildPexelsReferralUrl(rawUrl?: string | null): string {
  const fallback = "https://www.pexels.com/";
  if (!rawUrl) return fallback;
  try {
    const candidate = new URL(rawUrl);
    const host = candidate.hostname.toLowerCase();
    if (
      candidate.protocol === "https:" &&
      !candidate.username &&
      !candidate.password &&
      !candidate.port &&
      (host === "pexels.com" || host === "www.pexels.com")
    ) {
      return candidate.toString();
    }
  } catch {
    /* fallback below */
  }
  return fallback;
}

export function isAllowedUnsplashDownloadUrl(rawUrl: string): boolean {
  try {
    const u = new URL(rawUrl);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      !u.port &&
      u.hostname.toLowerCase() === "api.unsplash.com" &&
      u.pathname.startsWith("/photos/")
    );
  } catch {
    return false;
  }
}

export function isAllowedStockCdnUrl(rawUrl: string, provider?: StockProvider): boolean {
  let u: URL;
  try {
    u = new URL(rawUrl);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
  const host = u.hostname.toLowerCase();
  if (provider === "unsplash") {
    return host === "images.unsplash.com" || host === "plus.unsplash.com";
  }
  if (provider === "pexels") {
    return host === "images.pexels.com";
  }
  return (
    host === "images.unsplash.com" || host === "plus.unsplash.com" || host === "images.pexels.com"
  );
}

function buildUnsplashFetchUrl(rawOrRegular: string): string | null {
  try {
    const u = new URL(rawOrRegular);
    if (!isAllowedStockCdnUrl(u.toString(), "unsplash")) return null;
    u.searchParams.set("w", "1280");
    u.searchParams.set("q", "80");
    u.searchParams.set("fm", "jpg");
    u.searchParams.set("fit", "max");
    return u.toString();
  } catch {
    return null;
  }
}

function buildPexelsFetchUrl(originalOrLarge: string): string | null {
  try {
    const u = new URL(originalOrLarge);
    if (!isAllowedStockCdnUrl(u.toString(), "pexels")) return null;
    u.searchParams.set("auto", "compress");
    u.searchParams.set("cs", "tinysrgb");
    u.searchParams.set("w", "1280");
    return u.toString();
  } catch {
    return null;
  }
}

async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
  fetchFn: typeof fetch,
): Promise<Response> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    return await fetchFn(url, { ...init, signal: ac.signal });
  } finally {
    clearTimeout(timer);
  }
}

interface UnsplashPhotoRaw {
  id?: string;
  width?: number;
  height?: number;
  alt_description?: string | null;
  description?: string | null;
  user?: {
    name?: string | null;
    username?: string | null;
    links?: { html?: string | null } | null;
  } | null;
  links?: {
    html?: string | null;
    download_location?: string | null;
  } | null;
  urls?: { small?: string; regular?: string; raw?: string } | null;
}

function mapUnsplashPhoto(item: UnsplashPhotoRaw): StockPhotoResult | null {
  const id = typeof item.id === "string" ? item.id.trim() : "";
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) return null;
  const candidate = item.urls?.raw ?? item.urls?.regular ?? "";
  const fetchUrl = buildUnsplashFetchUrl(candidate);
  if (!fetchUrl) return null;
  const thumbRaw = item.urls?.small ?? fetchUrl;
  const thumbUrl = isAllowedStockCdnUrl(thumbRaw, "unsplash") ? thumbRaw : fetchUrl;
  const photographer = cleanText(item.user?.name, 100) || "Unsplash Creator";
  const alt = cleanText(item.alt_description ?? item.description, 220) || "Stock photo";
  const photographerUrl = buildUnsplashReferralUrl(item.user?.links?.html, item.user?.username);
  const providerUrl = buildUnsplashReferralUrl();
  const rawDownloadLoc = item.links?.download_location?.trim();
  const downloadLocation =
    rawDownloadLoc && isAllowedUnsplashDownloadUrl(rawDownloadLoc)
      ? rawDownloadLoc
      : `https://api.unsplash.com/photos/${encodeURIComponent(id)}/download`;
  return {
    id,
    provider: "unsplash",
    thumbUrl,
    fetchUrl,
    alt,
    credit: formatStockCredit(photographer, "unsplash"),
    photographer,
    photographerUrl,
    providerUrl,
    downloadLocation,
    width: Number(item.width) || 1280,
    height: Number(item.height) || 720,
  };
}

interface PexelsPhotoRaw {
  id?: number | string;
  width?: number;
  height?: number;
  alt?: string | null;
  photographer?: string | null;
  photographer_url?: string | null;
  src?: { medium?: string; large?: string; large2x?: string; original?: string } | null;
}

function mapPexelsPhoto(item: PexelsPhotoRaw): StockPhotoResult | null {
  const id = item.id !== undefined && item.id !== null ? String(item.id).trim() : "";
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(id)) return null;
  const candidate = item.src?.original ?? item.src?.large2x ?? item.src?.large ?? "";
  const fetchUrl = buildPexelsFetchUrl(candidate);
  if (!fetchUrl) return null;
  const thumbRaw = item.src?.medium ?? item.src?.large ?? fetchUrl;
  const thumbUrl = isAllowedStockCdnUrl(thumbRaw, "pexels") ? thumbRaw : fetchUrl;
  const photographer = cleanText(item.photographer, 100) || "Pexels Creator";
  const alt = cleanText(item.alt, 220) || "Stock photo";
  return {
    id,
    provider: "pexels",
    thumbUrl,
    fetchUrl,
    alt,
    credit: formatStockCredit(photographer, "pexels"),
    photographer,
    photographerUrl: buildPexelsReferralUrl(item.photographer_url),
    providerUrl: buildPexelsReferralUrl(),
    width: Number(item.width) || 1280,
    height: Number(item.height) || 720,
  };
}

async function queryUnsplash(
  apiKey: string,
  query: string,
  perPage: number,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<{ ok: boolean; photos: StockPhotoResult[] }> {
  const url = new URL("https://api.unsplash.com/search/photos");
  url.searchParams.set("query", query);
  url.searchParams.set("per_page", String(perPage));
  url.searchParams.set("orientation", "landscape");
  url.searchParams.set("content_filter", "high");
  try {
    const res = await fetchWithTimeout(
      url.toString(),
      {
        headers: {
          Authorization: `Client-ID ${apiKey}`,
          "Accept-Version": "v1",
        },
      },
      timeoutMs,
      fetchFn,
    );
    if (!res.ok) return { ok: false, photos: [] };
    const data = (await res.json().catch(() => null)) as { results?: UnsplashPhotoRaw[] } | null;
    const photos = (data?.results ?? [])
      .map(mapUnsplashPhoto)
      .filter((p): p is StockPhotoResult => p !== null);
    return { ok: true, photos };
  } catch {
    return { ok: false, photos: [] };
  }
}

async function queryPexels(
  apiKey: string,
  query: string,
  perPage: number,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<{ ok: boolean; photos: StockPhotoResult[] }> {
  const url = new URL("https://api.pexels.com/v1/search");
  url.searchParams.set("query", query);
  url.searchParams.set("per_page", String(perPage));
  url.searchParams.set("orientation", "landscape");
  try {
    const res = await fetchWithTimeout(
      url.toString(),
      {
        headers: {
          Authorization: apiKey,
        },
      },
      timeoutMs,
      fetchFn,
    );
    if (!res.ok) return { ok: false, photos: [] };
    const data = (await res.json().catch(() => null)) as { photos?: PexelsPhotoRaw[] } | null;
    const photos = (data?.photos ?? [])
      .map(mapPexelsPhoto)
      .filter((p): p is StockPhotoResult => p !== null);
    return { ok: true, photos };
  } catch {
    return { ok: false, photos: [] };
  }
}

export function stockPhotoCacheKey(provider: StockProvider, photoId: string): string {
  return `stock:photo:${provider}:${photoId}`;
}

async function cacheSearchResults(
  kv: KvLike | undefined,
  cacheKey: string,
  result: StockSearchResponse,
): Promise<void> {
  if (!kv || result.photos.length === 0) return;
  await kv
    .put(cacheKey, JSON.stringify(result), { expirationTtl: STOCK_SEARCH_TTL_SEC })
    .catch(() => undefined);
  await Promise.all(
    result.photos.map((p) =>
      kv
        .put(stockPhotoCacheKey(p.provider, p.id), JSON.stringify(p), {
          expirationTtl: STOCK_PHOTO_TTL_SEC,
        })
        .catch(() => undefined),
    ),
  );
}

export async function searchStockPhotos(
  cfg: StockConfig,
  rawQuery: string,
  opts: StockSearchOptions = {},
): Promise<StockSearchResponse> {
  if (!hasStockConfig(cfg)) {
    return { photos: [], provider: null, configured: false, exhausted: false };
  }
  const query = sanitizeStockQuery(rawQuery);
  if (!query) {
    return { photos: [], provider: null, configured: true, exhausted: false };
  }
  const perPage = Math.max(1, Math.min(15, opts.perPage ?? 9));
  const mode = opts.provider ?? "auto";
  const fetchFn = opts.fetchFn ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 8_000;

  const cacheKey = `stock:q:${mode}:${query.toLowerCase()}:${perPage}`;
  if (opts.kv) {
    const cachedRaw = await opts.kv.get(cacheKey).catch(() => null);
    if (cachedRaw) {
      try {
        const cached = JSON.parse(cachedRaw) as StockSearchResponse;
        if (Array.isArray(cached.photos) && cached.photos.length > 0) {
          return cached;
        }
      } catch {
        /* ignore stale/malformed cache entry */
      }
    }
  }

  const order: StockProvider[] =
    mode === "unsplash" ? ["unsplash"] : mode === "pexels" ? ["pexels"] : ["unsplash", "pexels"];

  let anyAttempted = false;
  let anySucceeded = false;

  for (const prov of order) {
    if (prov === "unsplash" && cfg.unsplashAccessKey) {
      anyAttempted = true;
      const res = await queryUnsplash(cfg.unsplashAccessKey, query, perPage, fetchFn, timeoutMs);
      if (res.ok) {
        anySucceeded = true;
        if (res.photos.length > 0) {
          const out: StockSearchResponse = {
            photos: res.photos,
            provider: "unsplash",
            configured: true,
            exhausted: false,
          };
          await cacheSearchResults(opts.kv, cacheKey, out);
          return out;
        }
      }
    } else if (prov === "pexels" && cfg.pexelsApiKey) {
      anyAttempted = true;
      const res = await queryPexels(cfg.pexelsApiKey, query, perPage, fetchFn, timeoutMs);
      if (res.ok) {
        anySucceeded = true;
        if (res.photos.length > 0) {
          const out: StockSearchResponse = {
            photos: res.photos,
            provider: "pexels",
            configured: true,
            exhausted: false,
          };
          await cacheSearchResults(opts.kv, cacheKey, out);
          return out;
        }
      }
    }
  }

  return {
    photos: [],
    provider: null,
    configured: anyAttempted || hasStockConfig(cfg),
    exhausted: anyAttempted && !anySucceeded,
  };
}

export async function lookupStockPhoto(
  cfg: StockConfig,
  provider: StockProvider,
  photoId: string,
  opts: { fetchFn?: typeof fetch; kv?: KvLike; timeoutMs?: number } = {},
): Promise<StockPhotoResult | null> {
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(photoId)) return null;
  if (opts.kv) {
    const cachedRaw = await opts.kv.get(stockPhotoCacheKey(provider, photoId)).catch(() => null);
    if (cachedRaw) {
      try {
        const parsed = JSON.parse(cachedRaw) as StockPhotoResult;
        if (
          parsed.id === photoId &&
          parsed.provider === provider &&
          isAllowedStockCdnUrl(parsed.fetchUrl, provider)
        ) {
          return parsed;
        }
      } catch {
        /* fall through to upstream lookup */
      }
    }
  }
  const fetchFn = opts.fetchFn ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 8_000;
  try {
    if (provider === "unsplash" && cfg.unsplashAccessKey) {
      const res = await fetchWithTimeout(
        `https://api.unsplash.com/photos/${encodeURIComponent(photoId)}`,
        {
          headers: {
            Authorization: `Client-ID ${cfg.unsplashAccessKey}`,
            "Accept-Version": "v1",
          },
        },
        timeoutMs,
        fetchFn,
      );
      if (!res.ok) return null;
      const raw = (await res.json().catch(() => null)) as UnsplashPhotoRaw | null;
      return raw ? mapUnsplashPhoto(raw) : null;
    }
    if (provider === "pexels" && cfg.pexelsApiKey) {
      const res = await fetchWithTimeout(
        `https://api.pexels.com/v1/photos/${encodeURIComponent(photoId)}`,
        {
          headers: {
            Authorization: cfg.pexelsApiKey,
          },
        },
        timeoutMs,
        fetchFn,
      );
      if (!res.ok) return null;
      const raw = (await res.json().catch(() => null)) as PexelsPhotoRaw | null;
      return raw ? mapPexelsPhoto(raw) : null;
    }
  } catch {
    return null;
  }
  return null;
}

export async function triggerStockDownload(
  cfg: StockConfig | undefined,
  photo: { provider: StockProvider; id: string; downloadLocation?: string },
  opts: { fetchFn?: typeof fetch; timeoutMs?: number } = {},
): Promise<boolean> {
  if (photo.provider !== "unsplash" || !cfg?.unsplashAccessKey) return false;
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(photo.id)) return false;
  const endpoint =
    photo.downloadLocation && isAllowedUnsplashDownloadUrl(photo.downloadLocation)
      ? photo.downloadLocation
      : `https://api.unsplash.com/photos/${encodeURIComponent(photo.id)}/download`;
  const fetchFn = opts.fetchFn ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 4_000;
  try {
    const res = await fetchWithTimeout(
      endpoint,
      {
        method: "GET",
        headers: {
          Authorization: `Client-ID ${cfg.unsplashAccessKey}`,
          "Accept-Version": "v1",
        },
      },
      timeoutMs,
      fetchFn,
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function downloadStockImage(
  fetchUrl: string,
  provider: StockProvider,
  opts: { fetchFn?: typeof fetch; timeoutMs?: number } = {},
): Promise<{ bytes: Uint8Array; mime: AllowedAssetMime } | null> {
  if (!isAllowedStockCdnUrl(fetchUrl, provider)) return null;
  const fetchFn = opts.fetchFn ?? fetch;
  const timeoutMs = opts.timeoutMs ?? 10_000;
  try {
    const res = await fetchWithTimeout(fetchUrl, { method: "GET" }, timeoutMs, fetchFn);
    if (!res.ok) return null;
    const lenHeader = res.headers.get("content-length");
    if (lenHeader && Number(lenHeader) > LIMITS.maxAssetBytes) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > LIMITS.maxAssetBytes) return null;
    const mime = detectImageMime(bytes);
    if (!mime) return null;
    return { bytes, mime };
  } catch {
    return null;
  }
}
