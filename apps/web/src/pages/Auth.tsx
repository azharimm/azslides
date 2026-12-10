import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { apiDevLogin } from "../api.ts";
import { Icon } from "../components/Icon.tsx";
import { SlidePreview } from "../components/SlidePreview.tsx";
import { AUTH_ID_SLIDES, EXAMPLES } from "../examples.ts";
import { t } from "../i18n.ts";
import { useSession } from "../session.tsx";

type AuthState = "google" | "redirecting" | "cancelled" | "error" | "blocked" | "created";

const KNOWN_STATES: AuthState[] = [
  "google",
  "redirecting",
  "cancelled",
  "error",
  "blocked",
  "created",
];

/** Old web-form flow states now collapse to the single Google view (design auth.js). */
const LEGACY_STATES = new Set([
  "signup",
  "signin",
  "verify",
  "verified",
  "forgot",
  "forgot-sent",
  "reset",
  "reset-expired",
]);

function readState(): AuthState {
  const raw = new URLSearchParams(window.location.search).get("state") ?? "";
  if (LEGACY_STATES.has(raw)) return "google";
  return (KNOWN_STATES as string[]).includes(raw) ? (raw as AuthState) : "google";
}

/** Official Google sign-in button (Google Identity branding guidelines). */
function GoogleButton({ label, busy = false }: { label: string; busy?: boolean }) {
  if (busy) {
    return (
      <span className="gbtn busy" aria-disabled="true">
        <span className="g-spin" aria-hidden="true" />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <a className="gbtn" href="/auth/google">
      <img className="g-logo" src="/brand/providers/google-g.svg" alt="" width={20} height={20} />
      <span>{label}</span>
    </a>
  );
}

export function AuthPage() {
  const { lang, refresh, setUser } = useSession();
  const [state, setState] = useState<AuthState>(readState);
  const [devBusy, setDevBusy] = useState(false);
  const [devError, setDevError] = useState(false);
  const devEnabled =
    import.meta.env.DEV && new URLSearchParams(window.location.search).get("dev") === "1";

  const go = (next: AuthState) => {
    setState(next);
    const url = next === "google" ? "/auth" : `/auth?state=${next}`;
    window.history.replaceState(null, "", url);
  };

  const devLogin = async () => {
    setDevBusy(true);
    setDevError(false);
    try {
      const { user } = await apiDevLogin(`dev-${Date.now()}@example.com`);
      setUser(user);
      await refresh();
      window.location.href = user.onboardingDone ? "/dashboard" : "/onboarding";
    } catch {
      setDevError(true);
    } finally {
      setDevBusy(false);
    }
  };

  const policy = <p className="g-policy">{t(lang, "auth.policyGoogle")}</p>;

  const view: Record<AuthState, () => React.ReactNode> = {
    google: () => (
      <>
        <span className="badge spark">
          <Icon name="sparkles" /> {t(lang, "auth.before1T")}
        </span>
        <h1>{t(lang, "auth.title")}</h1>
        <p className="muted">{t(lang, "auth.googleBody")}</p>
        <div className="g-stack">
          {policy}
          <GoogleButton label={t(lang, "auth.google")} />
        </div>
      </>
    ),
    redirecting: () => (
      <>
        <div className="af-ic">
          <Icon name="loader-circle" className="spin" />
        </div>
        <h1>{t(lang, "auth.redirecting")}</h1>
        <p className="muted">{t(lang, "auth.redirectingBody")}</p>
        <div className="g-stack">
          <GoogleButton label={t(lang, "auth.google")} busy />
        </div>
        <p className="alt">
          <button type="button" className="lnk" onClick={() => go("google")}>
            <Icon name="arrow-left" size="sm" /> {t(lang, "auth.cancel")}
          </button>
        </p>
      </>
    ),
    cancelled: () => (
      <>
        <div className="af-ic warn">
          <Icon name="ban" />
        </div>
        <h1>{t(lang, "auth.cancelledTitle")}</h1>
        <p className="muted">{t(lang, "auth.cancelledBody")}</p>
        <div className="g-stack">
          {policy}
          <GoogleButton label={t(lang, "auth.google")} />
        </div>
      </>
    ),
    error: () => (
      <>
        <div className="af-ic err">
          <Icon name="circle-alert" />
        </div>
        <h1>{t(lang, "auth.errorTitle")}</h1>
        <p className="muted">{t(lang, "auth.errorBody")}</p>
        <div className="g-stack">
          {policy}
          <GoogleButton label={t(lang, "auth.googleRetry")} />
        </div>
      </>
    ),
    blocked: () => (
      <>
        <div className="af-ic err">
          <Icon name="octagon-x" />
        </div>
        <h1>{t(lang, "auth.blockedTitle")}</h1>
        <p className="muted">
          {t(lang, "auth.blockedBodyPre")} <b>demo@example.com</b> {t(lang, "auth.blockedBodyPost")}
        </p>
        <div className="g-stack">
          <Link className="btn lg" to="/">
            <Icon name="arrow-left" />
            {t(lang, "auth.backHome")}
          </Link>
        </div>
      </>
    ),
    created: () => (
      <>
        <div className="af-ic ok">
          <Icon name="badge-check" />
        </div>
        <h1>{t(lang, "auth.createdTitle")}</h1>
        <p className="muted">
          {t(lang, "auth.createdBodyPre")} <b>demo@example.com</b>.{" "}
          {t(lang, "auth.createdBodyPost")}
        </p>
        <Link className="btn primary lg" style={{ marginTop: 22, width: "100%" }} to="/onboarding">
          {t(lang, "auth.createdCta")}
          <Icon name="arrow-right" />
        </Link>
      </>
    ),
  };

  return (
    <main className="auth" id="main">
      <section className="auth-form">
        <div className="af-card card" id="view" aria-live="polite">
          <div className="af-view">{view[state]()}</div>
          {devEnabled ? (
            <div className="mt-3">
              <button
                type="button"
                className="btn ghost w-full justify-center"
                disabled={devBusy}
                onClick={() => void devLogin()}
              >
                {devBusy ? t(lang, "common.loading") : t(lang, "auth.devLogin")}
              </button>
              {devError ? (
                <p className="mt-2 text-sm font-semibold" style={{ color: "var(--danger)" }}>
                  {t(lang, "common.retry")}: dev-login API not reachable.
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </section>
      <aside className="auth-side" aria-label={t(lang, "auth.beforeTitle")}>
        <div className="as-in">
          <div className="as-deck" aria-hidden="true">
            <SlidePreview frame slide={AUTH_ID_SLIDES[0]} theme="technical" n={1} total={8} />
            <SlidePreview
              frame
              slide={EXAMPLES.minimal.slides[1]}
              theme="minimal"
              n={2}
              total={6}
            />
            <SlidePreview frame slide={EXAMPLES.lesson.slides[2]} theme="lesson" n={3} total={6} />
          </div>
          <div className="as-pol card">
            <h3>{t(lang, "auth.beforeTitle")}</h3>
            <ul className="as-list">
              <li>
                <span className="pi spark">
                  <Icon name="sparkles" />
                </span>
                <div>
                  <b>{t(lang, "auth.before1T")}</b>
                  <small>{t(lang, "auth.before1B")}</small>
                </div>
              </li>
              <li>
                <span className="pi">
                  <Icon name="key-round" />
                </span>
                <div>
                  <b>{t(lang, "auth.before2T")}</b>
                  <small>{t(lang, "auth.before2B")}</small>
                </div>
              </li>
              <li>
                <span className="pi ok">
                  <Icon name="circle-check" />
                </span>
                <div>
                  <b>{t(lang, "auth.before3T")}</b>
                  <small>{t(lang, "auth.before3B")}</small>
                </div>
              </li>
              <li>
                <span className="pi">
                  <Icon name="database" />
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
