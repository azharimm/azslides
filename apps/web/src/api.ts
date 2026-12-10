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
  if (!res.ok) throw new Error(`${path} -> ${res.status}`);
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

/** Local development only; the API rejects this unless dev login is enabled. */
export const apiDevLogin = (email: string) =>
  jsonFetch<{ user: SessionUser }>("/auth/dev-login", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email }),
  });
