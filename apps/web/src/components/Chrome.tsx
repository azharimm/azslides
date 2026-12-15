import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
import { apiLogout } from "../api.ts";
import { bi, t } from "../i18n.ts";
import { useSession } from "../session.tsx";
import { Icon } from "./Icon.tsx";
import { Wordmark } from "./Logo.tsx";
import { LangSwitch, ThemeToggle } from "./ThemeToggle.tsx";

export { Wordmark as Logo };

export function scrollToLandingSection(id: string) {
  const el = document.getElementById(id);
  if (!el) return;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  el.scrollIntoView({ behavior: reduced ? "auto" : "smooth", block: "start" });
}

/** Marketing chrome (design .nav): glass top nav for landing/templates/auth/
 * onboarding/preview. Signed-in app pages use AppShell instead (P1). */
export function MarketingChrome({ children }: { children: ReactNode }) {
  const { user, lang, setUser } = useSession();
  const navigate = useNavigate();
  const pathname = useLocation({ select: (l) => l.pathname });
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const signOut = async () => {
    await apiLogout().catch(() => {});
    setUser(null);
    await navigate({ to: "/" });
  };

  const goSection = (id: string) => async () => {
    if (pathname !== "/") {
      await navigate({ to: "/" });
      requestAnimationFrame(() => scrollToLandingSection(id));
      return;
    }
    if (window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    scrollToLandingSection(id);
  };

  const goTop = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0 || pathname !== "/")
      return;
    e.preventDefault();
    if (window.location.hash) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: reduced ? "auto" : "smooth" });
  };

  return (
    <div className="min-h-screen flex flex-col">
      <header className={`nav${scrolled ? " scrolled" : ""}`}>
        <div className="nav-in">
          <Link className="brand" to="/" aria-label="AzSlides" onClick={goTop}>
            <Wordmark />
          </Link>
          <nav className="nav-links" aria-label="AzSlides">
            <button
              type="button"
              className="navlink hide-sm"
              onClick={() => void goSection("how")()}
            >
              {t(lang, "nav.how")}
            </button>
            <button
              type="button"
              className="navlink hide-sm"
              onClick={() => void goSection("examples")()}
            >
              {t(lang, "nav.examples")}
            </button>
            <button
              type="button"
              className="navlink hide-sm"
              onClick={() => void goSection("costs")()}
            >
              {t(lang, "nav.costs")}
            </button>
            <button
              type="button"
              className="navlink hide-sm"
              onClick={() => void goSection("privacy")()}
            >
              {t(lang, "nav.privacy")}
            </button>
            <LangSwitch />
            <ThemeToggle />
            {user ? (
              <>
                <Link className="btn ghost" to="/dashboard" style={{ height: 36 }}>
                  {t(lang, "shell.decks")}
                </Link>
                <button
                  type="button"
                  className="btn ghost hide-sm"
                  onClick={() => void signOut()}
                  style={{ height: 36 }}
                >
                  {t(lang, "nav.signOut")}
                </button>
              </>
            ) : (
              <>
                <Link className="btn ghost hide-sm" to="/auth" style={{ height: 36 }}>
                  {t(lang, "nav.signIn")}
                </Link>
                <Link className="btn primary nav-cta" to="/auth" style={{ height: 36 }}>
                  <Icon name="sparkles" size="sm" />
                  <span>{t(lang, "nav.create")}</span>
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      {pathname === "/" ? (
        <footer className="foot">
          <div className="wrap foot-in">
            <Wordmark />
            <span className="muted small">
              {bi(lang, "Open source. PPTX you own.", "Open source. PPTX milikmu.")}
            </span>
            <span className="foot-l">
              <button type="button" onClick={() => void goSection("privacy")()}>
                {t(lang, "nav.privacy")}
              </button>
              <button type="button" onClick={() => void goSection("selfhost")()}>
                {bi(lang, "Self-host", "Self-host")}
              </button>
            </span>
          </div>
        </footer>
      ) : null}
    </div>
  );
}

/** Backwards-compatible alias (older imports). */
export const Chrome = MarketingChrome;
