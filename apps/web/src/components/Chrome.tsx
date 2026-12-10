import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { type ReactNode, useEffect, useState } from "react";
import { apiLogout } from "../api.ts";
import { bi, t } from "../i18n.ts";
import { useSession } from "../session.tsx";
import { Icon } from "./Icon.tsx";
import { Wordmark } from "./Logo.tsx";
import { LangSwitch, ThemeToggle } from "./ThemeToggle.tsx";

export { Wordmark as Logo };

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

  return (
    <div className="min-h-screen flex flex-col">
      <header className={`nav${scrolled ? " scrolled" : ""}`}>
        <div className="nav-in">
          <Link className="brand" to="/" aria-label="AzSlides">
            <Wordmark />
          </Link>
          <nav className="nav-links" aria-label="AzSlides">
            <a className="navlink hide-sm" href="/#how">
              {t(lang, "nav.how")}
            </a>
            <a className="navlink hide-sm" href="/#examples">
              {t(lang, "nav.examples")}
            </a>
            <a className="navlink hide-sm" href="/#costs">
              {t(lang, "nav.costs")}
            </a>
            <a className="navlink hide-sm" href="/#privacy">
              {t(lang, "nav.privacy")}
            </a>
            <LangSwitch />
            <ThemeToggle />
            {user ? (
              <>
                <Link className="btn ghost" to="/dashboard" style={{ height: 36 }}>
                  {t(lang, "shell.decks")}
                </Link>
                <button
                  type="button"
                  className="btn ghost"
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
              <a href="/#privacy">{t(lang, "nav.privacy")}</a>
              <a href="/#selfhost">{bi(lang, "Self-host", "Self-host")}</a>
            </span>
          </div>
        </footer>
      ) : null}
    </div>
  );
}

/** Backwards-compatible alias (older imports). */
export const Chrome = MarketingChrome;
