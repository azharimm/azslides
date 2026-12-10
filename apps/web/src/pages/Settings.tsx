import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { apiDeleteAccount, apiLogoutAll, apiPatchSettings } from "../api.ts";
import { ProviderSettings } from "../components/ProviderSettings.tsx";
import { UsagePanel } from "../components/UsagePanel.tsx";
import { type Lang, t } from "../i18n.ts";
import { useSession } from "../session.tsx";

export function SettingsPage() {
  const { lang, deckLang, setLang, setDeckLang, user, setUser } = useSession();
  const navigate = useNavigate();
  const tabParam = new URLSearchParams(window.location.search).get("tab");
  const initialTab =
    tabParam === "privacy" || tabParam === "provider" || tabParam === "usage"
      ? tabParam
      : "account";
  const [tab, setTab] = useState<"account" | "privacy" | "provider" | "usage">(initialTab);
  const [saved, setSaved] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const confirmWord = lang === "id" ? "HAPUS" : "DELETE";

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14">
        <p className="card p-6">
          {t(lang, "settings.signInPrompt")}{" "}
          <Link to="/auth" className="font-bold" style={{ color: "var(--accent-ink)" }}>
            {t(lang, "nav.signIn")} →
          </Link>
        </p>
      </div>
    );
  }

  const save = async () => {
    const { user: updated } = await apiPatchSettings({ uiLang: lang, deckLang });
    setUser(updated);
    setSaved(true);
  };

  const signOutEverywhere = async () => {
    await apiLogoutAll().catch(() => {});
    setUser(null);
    await navigate({ to: "/" });
  };

  const doDelete = async () => {
    setDeleteBusy(true);
    try {
      await apiDeleteAccount(confirmText);
      setUser(null);
      await navigate({ to: "/" });
    } catch {
      setDeleteBusy(false);
    }
  };

  const tabBtn = (value: "account" | "privacy" | "provider" | "usage", label: string) => (
    <button
      type="button"
      onClick={() => setTab(value)}
      aria-pressed={tab === value}
      className="rounded-lg px-4 py-2 font-bold"
      style={{
        background: tab === value ? "var(--accent-soft)" : "transparent",
        color: tab === value ? "var(--accent-ink)" : "var(--ink-soft)",
      }}
    >
      {label}
    </button>
  );

  const langSelect = (value: Lang, onChange: (l: Lang) => void, label: string) => (
    <label className="block">
      <span className="text-sm font-bold">{label}</span>
      <select
        className="field mt-1 w-full"
        value={value}
        onChange={(e) => onChange(e.target.value as Lang)}
      >
        <option value="en">English</option>
        <option value="id">Bahasa Indonesia</option>
      </select>
    </label>
  );

  return (
    <div className="mx-auto max-w-3xl px-4 py-12">
      <h1 className="text-3xl font-extrabold">{t(lang, "nav.settings")}</h1>
      <div className="mt-5 flex flex-wrap gap-2">
        {tabBtn("account", t(lang, "settings.account"))}
        {tabBtn("provider", t(lang, "provider.title"))}
        {tabBtn("usage", t(lang, "usage.title"))}
        {tabBtn("privacy", t(lang, "settings.privacy"))}
      </div>

      {tab === "provider" ? (
        <div className="mt-5">
          <ProviderSettings />
        </div>
      ) : tab === "usage" ? (
        <div className="mt-5">
          <UsagePanel />
        </div>
      ) : tab === "account" ? (
        <div className="mt-5 grid gap-5">
          <section className="card p-6">
            <h2 className="font-extrabold">{t(lang, "settings.googleAccount")}</h2>
            <p className="mt-1" style={{ color: "var(--ink-soft)" }}>
              {user.name ? `${user.name} · ` : ""}
              {user.email} ·{" "}
              <span className="font-bold" style={{ color: "var(--accent-ink)" }}>
                {user.googleSub ? t(lang, "settings.connected") : t(lang, "settings.devAccount")}
              </span>
            </p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {langSelect(lang, setLang, t(lang, "lang.ui"))}
              {langSelect(deckLang, setDeckLang, t(lang, "lang.deck"))}
            </div>
            <p className="mt-2 text-sm" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "settings.languageHelp")}
            </p>
            <div className="mt-4 flex items-center gap-3">
              <button type="button" className="btn-primary" onClick={() => void save()}>
                {t(lang, "settings.save")}
              </button>
              {saved ? (
                <span className="text-sm font-semibold" style={{ color: "var(--accent-ink)" }}>
                  {t(lang, "settings.saved")}
                </span>
              ) : null}
            </div>
          </section>

          <section className="card p-6">
            <h2 className="font-extrabold">{t(lang, "settings.signOutEverywhere")}</h2>
            <p className="mt-1" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "settings.signOutEverywhereBody")}
            </p>
            <button
              type="button"
              className="btn-danger mt-4"
              onClick={() => void signOutEverywhere()}
            >
              {t(lang, "settings.signOutEverywhere")}
            </button>
          </section>
        </div>
      ) : (
        <div className="mt-5 grid gap-5">
          <section className="card p-6">
            <h2 className="font-extrabold">{t(lang, "settings.retentionTitle")}</h2>
            <p className="mt-1" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "settings.retentionBody")}
            </p>
          </section>
          <section className="card p-6" style={{ borderColor: "var(--danger)" }}>
            <h2 className="font-extrabold" style={{ color: "var(--danger)" }}>
              {t(lang, "settings.deleteTitle")}
            </h2>
            <p className="mt-1" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "settings.deleteBody", { word: confirmWord })}{" "}
              {t(lang, "settings.deleteWarning")}
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <input
                className="field font-mono2"
                value={confirmText}
                onChange={(e) => setConfirmText(e.target.value)}
                placeholder={t(lang, "settings.deletePlaceholder", { word: confirmWord })}
                aria-label={t(lang, "settings.deletePlaceholder", { word: confirmWord })}
              />
              <button
                type="button"
                className="btn-danger"
                disabled={confirmText !== confirmWord || deleteBusy}
                onClick={() => void doDelete()}
              >
                {t(lang, "settings.deleteButton")}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
