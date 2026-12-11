import type {
  CreateTemplateChoice,
  DeckTemplateChoice,
  DeckTemplateId,
  LayoutId,
  SlideBlock,
  ThemeTokens,
} from "@azslides/shared";
import type { Lang } from "./i18n.ts";

export interface SessionUser {
  id: string;
  googleSub: string | null;
  email: string;
  name: string | null;
  uiLang: Lang;
  deckLang: Lang;
  status: "active" | "blocked";
  onboardingDone: boolean;
  createdAt: string;
}

async function jsonFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { credentials: "include", ...init });
  if (!res.ok) {
    const err = new Error(`${path} -> ${res.status}`) as Error & { status?: number };
    err.status = res.status;
    throw err;
  }
  return (await res.json()) as T;
}

export async function fetchMe(): Promise<SessionUser | null> {
  const res = await fetch("/auth/me", { credentials: "include" });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`/auth/me -> ${res.status}`);
  const body = (await res.json()) as { user: SessionUser };
  return body.user;
}

export const apiLogout = () => jsonFetch("/auth/logout", { method: "POST" });

export const apiLogoutAll = () => jsonFetch("/auth/logout-all", { method: "POST" });

export const apiPatchSettings = (patch: {
  uiLang?: Lang;
  deckLang?: Lang;
  onboardingDone?: boolean;
}) =>
  jsonFetch<{ user: SessionUser }>("/settings", {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(patch),
  });

export const apiDeleteAccount = (confirm: string) =>
  jsonFetch("/account", {
    method: "DELETE",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ confirm }),
  });

export interface AiKeyStatus {
  active: boolean;
  provider?: string;
  model?: string | null;
  expiresAt?: string;
  code?: string;
}

export interface AiKeyPayload {
  provider: string;
  apiKey: string;
  model?: string;
  baseUrl?: string;
  accountId?: string;
}

export interface AiUsage {
  creditStatus: "available" | "reserved" | "used";
  dailySpent: number;
  dailyCap: number;
  date: string;
  /** Phase 6: true in single-owner self-host mode (no sponsor free credit). */
  selfHost?: boolean;
  freeEnabled?: boolean;
}

export interface ServerMeta {
  selfHost: boolean;
  freeEnabled: boolean;
}

export const apiGetMeta = () => aiFetch<ServerMeta>("/meta");

async function aiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { credentials: "include", ...init });
  const body = (await res.json().catch(() => ({}))) as T & { code?: string };
  if (!res.ok) {
    const err = new Error(path) as Error & { code?: string };
    err.code = body.code;
    throw err;
  }
  return body;
}

export interface ProviderModelOption {
  id: string;
  label?: string;
}

export const apiGetAiKey = () => aiFetch<AiKeyStatus>("/ai-key");
export const apiListAiModels = (payload: Omit<AiKeyPayload, "model">) =>
  aiFetch<{ models: ProviderModelOption[] }>("/ai-key/models", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
export const apiTestAiKey = (payload: AiKeyPayload) =>
  aiFetch<{ ok: boolean; provider?: string; model?: string }>("/ai-key/test", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
export const apiActivateAiKey = (payload: AiKeyPayload) =>
  aiFetch<AiKeyStatus>("/ai-key/activate", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
export const apiForgetAiKey = () =>
  aiFetch<{ active: boolean }>("/ai-key/forget", { method: "POST" });
export const apiGetUsage = () => aiFetch<AiUsage>("/ai/usage");

export type DeckTemplate = DeckTemplateId;
export type { CreateTemplateChoice, DeckTemplateChoice, ThemeTokens };
export type SlideLayout = LayoutId;

export interface OutlineItem {
  t: string;
  purpose?: string;
  ly?: SlideLayout;
}

export type DeckSlide = SlideBlock;

export interface DeckContent {
  title: string;
  dlang: Lang;
  template: DeckTemplateId;
  themeTokens?: ThemeTokens;
  layoutMode: "auto" | "manual";
  slides: DeckSlide[];
}

export type JobType = "outline" | "slides" | "revise";
export type JobStatus =
  | "queued"
  | "outlining"
  | "writing"
  | "validating"
  | "done"
  | "failed"
  | "cancelled";

export interface JobPayload {
  slideIndex?: number;
  action?: "shorten" | "clarify" | "custom";
  instruction?: string;
  baseSlide?: DeckSlide | null;
  resultSlide?: DeckSlide | null;
  appliedAt?: string | null;
}

export interface JobInfo {
  id: string;
  deckId: string;
  type: JobType;
  status: JobStatus;
  source: "free" | "byok";
  errorCode: string | null;
  attempt: number;
  payload?: JobPayload | null;
}

export interface DeckInfo {
  id: string;
  title: string;
  deckLang: Lang;
  template: DeckTemplateChoice;
  layoutMode: "auto" | "manual";
  manualLayout: string | null;
  slideCount: number;
  mode: "topic" | "notes";
  inputText: string;
  audience: string | null;
  purpose: string | null;
  source: "free" | "byok";
  status: "draft_outline" | "ready";
  outline: { slides: OutlineItem[] } | null;
  content: DeckContent | null;
  snapshot: DeckContent | null;
  sizeBytes: number;
  creditReserved: boolean;
  warningSlides: number;
  latestJob: JobInfo | null;
  createdAt: string;
  updatedAt: string;
}

export interface DeckQuota {
  count: number;
  maxDecks: number;
  bytes: number;
  maxBytes: number;
}

export interface DeckAsset {
  id: string;
  deckId: string;
  mime: "image/jpeg" | "image/png" | "image/webp";
  bytes: number;
  source: "upload" | "unsplash" | "pexels";
  credit: string | null;
  url: string;
  createdAt: string;
}

export function mediaUrl(assetId: string): string {
  return `/media/${encodeURIComponent(assetId)}`;
}

export interface CreateDeckPayload {
  mode: "topic" | "notes";
  input: string;
  audience?: string;
  purpose?: string;
  slideCount: number;
  deckLang: Lang;
  template: CreateTemplateChoice;
  layoutMode: "auto" | "manual";
  manualLayout?: string;
  source: "free" | "byok";
  idempotencyKey: string;
}

export const apiListDecks = () => aiFetch<{ decks: DeckInfo[]; quota: DeckQuota }>("/decks");
export const apiCreateDeck = (payload: CreateDeckPayload) =>
  aiFetch<{ deck: DeckInfo; job: JobInfo }>("/decks", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
export const apiGetDeck = (id: string) => aiFetch<{ deck: DeckInfo }>(`/decks/${id}`);
export const apiPatchDeck = (
  id: string,
  patch: {
    title?: string;
    template?: DeckTemplateId;
    themeTokens?: ThemeTokens;
    outline?: { slides: OutlineItem[] };
    content?: DeckContent;
  },
) =>
  aiFetch<{ deck: DeckInfo }>(`/decks/${id}`, {
    method: "PATCH",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(patch),
  });
export const apiDuplicateDeck = (id: string) =>
  aiFetch<{ deck: DeckInfo }>(`/decks/${id}/duplicate`, { method: "POST" });
export const apiDeleteDeck = (id: string) =>
  aiFetch<{ ok: boolean }>(`/decks/${id}`, { method: "DELETE" });
export const apiCreateJob = (
  deckId: string,
  payload: {
    type: JobType;
    source: "free" | "byok";
    idempotencyKey: string;
    slideIndex?: number;
    action?: "shorten" | "clarify" | "custom";
    instruction?: string;
  },
) =>
  aiFetch<{ deck: DeckInfo; job: JobInfo }>(`/decks/${deckId}/jobs`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
export const apiGetJob = (id: string) =>
  aiFetch<{ job: JobInfo; deck: DeckInfo | null }>(`/jobs/${id}`);
export const apiCancelJob = (id: string) =>
  aiFetch<{ job: JobInfo }>(`/jobs/${id}/cancel`, { method: "POST" });
export const apiApplyRevision = (deckId: string, jobId: string, force = false) =>
  aiFetch<{ deck: DeckInfo; job: JobInfo }>(`/decks/${deckId}/apply-revision`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jobId, force }),
  });
export const apiUndoRevision = (deckId: string) =>
  aiFetch<{ deck: DeckInfo }>(`/decks/${deckId}/undo-revision`, { method: "POST" });
export const apiRetryJob = (id: string) =>
  aiFetch<{ job: JobInfo }>(`/jobs/${id}/retry`, { method: "POST" });

export const apiListDeckAssets = (deckId: string) =>
  aiFetch<{ assets: DeckAsset[] }>(`/decks/${deckId}/assets`);

export const apiUploadDeckAsset = (deckId: string, file: Blob, filename: string) => {
  const form = new FormData();
  form.append("file", file, filename);
  return aiFetch<{ asset: DeckAsset; quota: DeckQuota }>(`/decks/${deckId}/assets`, {
    method: "POST",
    body: form,
  });
};

export const apiDeleteDeckAsset = (deckId: string, assetId: string) =>
  aiFetch<{ ok: boolean }>(`/decks/${deckId}/assets/${assetId}`, { method: "DELETE" });

export interface StockPhotoItem {
  id: string;
  provider: "unsplash" | "pexels";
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

export const apiSearchStock = (q: string, provider: "auto" | "unsplash" | "pexels" = "auto") =>
  aiFetch<{
    photos: StockPhotoItem[];
    provider: "unsplash" | "pexels" | null;
    configured: boolean;
  }>(`/stock/search?q=${encodeURIComponent(q)}&provider=${encodeURIComponent(provider)}`);

export const apiImportStockAsset = (
  deckId: string,
  payload: {
    provider: "unsplash" | "pexels";
    photoId: string;
    fetchUrl?: string;
    downloadLocation?: string;
    alt?: string;
    credit?: string;
  },
) =>
  aiFetch<{
    asset: DeckAsset;
    alt?: string;
    hotlinkUrl?: string;
    creditUrl?: string;
    providerUrl?: string;
    quota: DeckQuota;
  }>(`/decks/${deckId}/assets/stock`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });

/** Local development only; the API rejects this unless dev login is enabled. */
export const apiDevLogin = (email: string) =>
  jsonFetch<{ user: SessionUser }>("/auth/dev-login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email }),
  });
