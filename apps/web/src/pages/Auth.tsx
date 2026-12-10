import { Link, useNavigate } from "@tanstack/react-router";
import { CircleCheck, Database, KeyRound, Sparkles } from "lucide-react";
import { useState } from "react";
import { apiDevLogin } from "../api.ts";
import { SlidePreview } from "../components/SlidePreview.tsx";
import { SHOWCASE } from "../examples.ts";
import { type StringKey, t } from "../i18n.ts";
import { useSession } from "../session.tsx";

const STATE_KEYS: Record<string, StringKey> = {
  redirecting: "auth.redirecting",
  cancelled: "auth.cancelled",
  error: "auth.error",
  blocked: "auth.blocked",
  created: "auth.created",
};

function GoogleIcon() {
  // Official Google "G" paths (Wikimedia, public domain) as used in the design mockups.
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path
        fill="#FFC107"
        d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 13 4 4 13 4 24s9 20 20 20 20-9 20-20c0-1.3-.1-2.6-.4-3.9z"
      />
      <path
        fill="#FF3D00"
        d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3l5.7-5.7C34.3 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37.3 39 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"
      />
    </svg>
  );
}

export function AuthPage() {
  const { lang, refresh, setUser } = useSession();
  const navigate = useNavigate();
  const [devBusy, setDevBusy] = useState(false);
  const [devError, setDevError] = useState(false);
  const state = new URLSearchParams(window.location.search).get("state") ?? "";
  const noticeKey = STATE_KEYS[state];
  const isError = state === "error" || state === "blocked" || state === "cancelled";

  const devLogin = async () => {
    setDevBusy(true);
    setDevError(false);
    try {
      const { user } = await apiDevLogin(`dev-${Date.now()}@example.com`);
      setUser(user);
      await refresh();
      await navigate({ to: user.onboardingDone ? "/dashboard" : "/onboarding" });
    } catch {
      setDevError(true);
    } finally {
      setDevBusy(false);
    }
  };

  return (
    <main className="auth" id="main">
      <section className="auth-form">
        <div className="card af-card">
          <span className="badge spark">
            <Sparkles size={13} /> {t(lang, "auth.before1T")}
          </span>
          <h1>{t(lang, "auth.title")}</h1>
          <p style={{ color: "var(--ink-soft)" }}>{t(lang, "auth.body")}</p>
          {noticeKey ? (
            <p
              className="mt-4 rounded-xl p-3 text-sm font-semibold"
              role="status"
              style={{
                background: isError ? "var(--danger-soft)" : "var(--accent-soft)",
                color: isError ? "var(--danger)" : "var(--accent-ink)",
              }}
            >
              {t(lang, noticeKey)}
            </p>
          ) : null}
          <p
            className="mt-4 text-sm rounded-xl p-3.5"
            style={{
              color: "var(--ink-soft)",
              background: "color-mix(in srgb, var(--ink) 4%, transparent)",
              border: "1px solid var(--line)",
            }}
          >
            {t(lang, "auth.policy")}
          </p>
          {/* Full-page navigation: the API starts the Google OAuth dance. */}
          <a
            href="/auth/google"
            className="mt-5 flex w-full items-center justify-center gap-3 rounded-xl border px-4 py-3 font-semibold hover:shadow-sm"
            style={{ background: "#fff", borderColor: "#747775", color: "#1f1f1f" }}
          >
            <GoogleIcon /> {t(lang, "auth.google")}
          </a>
          {import.meta.env.DEV ? (
            <div className="mt-3">
              <button
                type="button"
                className="btn-ghost w-full justify-center"
                disabled={devBusy}
                onClick={() => void devLogin()}
              >
                {devBusy ? t(lang, "common.loading") : t(lang, "auth.devLogin")}
              </button>
              {devError ? (
                <p className="mt-2 text-sm font-semibold" style={{ color: "var(--danger)" }}>
                  {t(lang, "common.retry")}: API dev-login tidak aktif (jalankan API lokal).
                </p>
              ) : null}
            </div>
          ) : null}
          <p className="mt-5 text-sm">
            <Link to="/" style={{ color: "var(--accent-ink)" }}>
              ← {t(lang, "auth.backHome")}
            </Link>
          </p>
        </div>
      </section>
      <aside className="auth-side" aria-label={t(lang, "auth.beforeTitle")}>
        <div className="as-in">
          <div className="as-deck" aria-hidden="true">
            <div className="as-frame">
              <SlidePreview slide={SHOWCASE.technical.cover} theme="technical" />
            </div>
            <div className="as-frame">
              <SlidePreview slide={SHOWCASE.minimal.body} theme="minimal" />
            </div>
            <div className="as-frame">
              <SlidePreview slide={SHOWCASE.lesson.body} theme="lesson" />
            </div>
          </div>
          <div className="as-pol">
            <h3>{t(lang, "auth.beforeTitle")}</h3>
            <ul className="as-list">
              <li>
                <span className="pi spark">
                  <Sparkles size={17} />
                </span>
                <div>
                  <b>{t(lang, "auth.before1T")}</b>
                  <small>{t(lang, "auth.before1B")}</small>
                </div>
              </li>
              <li>
                <span className="pi">
                  <KeyRound size={17} />
                </span>
                <div>
                  <b>{t(lang, "auth.before2T")}</b>
                  <small>{t(lang, "auth.before2B")}</small>
                </div>
              </li>
              <li>
                <span className="pi ok">
                  <CircleCheck size={17} />
                </span>
                <div>
                  <b>{t(lang, "auth.before3T")}</b>
                  <small>{t(lang, "auth.before3B")}</small>
                </div>
              </li>
              <li>
                <span className="pi">
                  <Database size={17} />
                </span>
                <div>
                  <b>{t(lang, "auth.before4T")}</b>
                  <small>{t(lang, "auth.before4B")}</small>
                </div>
              </li>
            </ul>
          </div>
        </div>
      </aside>
    </main>
  );
}
