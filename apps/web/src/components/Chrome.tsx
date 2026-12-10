import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { Moon, Presentation, Sparkles, Sun } from "lucide-react";
import type { ReactNode } from "react";
import { apiLogout } from "../api.ts";
import { type Lang, t } from "../i18n.ts";
import { useSession } from "../session.tsx";

export function Logo() {
  return (
    <span className="flex items-center gap-2 font-extrabold text-lg">
      <span
        className="relative grid h-9 w-9 place-items-center rounded-[10px] text-white"
        style={{ background: "linear-gradient(135deg,#7c3aed,#6d28d9)" }}
      >
        <Presentation size={18} />
        <Sparkles size={11} className="absolute -right-1 -top-1" color="#f59e0b" />
      </span>
      <span>
        Az<span style={{ color: "var(--accent)" }}>Slides</span>
      </span>
    </span>
  );
}

export function Chrome({ children }: { children: ReactNode }) {
  const { user, lang, setLang, setUser, theme, toggleTheme } = useSession();
  const navigate = useNavigate();
  const pathname = useLocation({ select: (l) => l.pathname });
  // Presenter mode is a clean stage: no app chrome around the slides.
  if (pathname.startsWith("/present/")) return <>{children}</>;

  const signOut = async () => {
    await apiLogout().catch(() => {});
    setUser(null);
    await navigate({ to: "/" });
  };

  const langBtn = (l: Lang, label: string) => (
    <button type="button" onClick={() => setLang(l)} aria-pressed={lang === l}>
      {label}
    </button>
  );

  return (
    <div className="min-h-screen flex flex-col">
      <header
        className="sticky top-0 z-40"
        style={{
          background: "var(--glass)",
          backdropFilter: "saturate(1.6) blur(14px)",
          WebkitBackdropFilter: "saturate(1.6) blur(14px)",
          borderBottom: "1px solid var(--line)",
        }}
      >
        <div
          className="mx-auto flex max-w-[1200px] items-center gap-4 px-4 sm:px-7"
          style={{ height: 66 }}
        >
          <Link to="/" aria-label="AzSlides home">
            <Logo />
          </Link>
          <nav className="ml-auto hidden items-center gap-1 lg:flex">
            {user ? (
              <>
                <Link to="/" className="navlink" activeProps={{ style: { color: "var(--ink)" } }}>
                  {t(lang, "nav.home")}
                </Link>
                <Link
                  to="/templates"
                  className="navlink"
                  activeProps={{ style: { color: "var(--ink)" } }}
                >
                  {t(lang, "nav.templates")}
                </Link>
                <Link
                  to="/dashboard"
                  className="navlink"
                  activeProps={{ style: { color: "var(--ink)" } }}
                >
                  {t(lang, "nav.dashboard")}
                </Link>
                <Link
                  to="/new"
                  className="navlink"
                  activeProps={{ style: { color: "var(--ink)" } }}
                >
                  {t(lang, "nav.create")}
                </Link>
                <Link
                  to="/settings"
                  className="navlink"
                  activeProps={{ style: { color: "var(--ink)" } }}
                >
                  {t(lang, "nav.settings")}
                </Link>
              </>
            ) : (
              <>
                <a className="navlink" href="/#how">
                  {t(lang, "nav.how")}
                </a>
                <a className="navlink" href="/#examples">
                  {t(lang, "nav.examples")}
                </a>
                <a className="navlink" href="/#cost">
                  {t(lang, "nav.costs")}
                </a>
                <a className="navlink" href="/#privacy">
                  {t(lang, "nav.privacy")}
                </a>
              </>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-2 lg:ml-0">
            <span className="langsw">
              {langBtn("en", "EN")}
              {langBtn("id", "ID")}
            </span>
            <button
              type="button"
              className="btn-ghost hidden !px-3 sm:inline-flex"
              onClick={toggleTheme}
              aria-pressed={theme === "dark"}
              style={{ height: 36 }}
            >
              {theme === "dark" ? <Moon size={16} /> : <Sun size={16} />}
              <span className="hidden xl:inline">
                {theme === "dark" ? t(lang, "nav.themeDark") : t(lang, "nav.themeLight")}
              </span>
            </button>
            {user ? (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => void signOut()}
                style={{ height: 36 }}
              >
                {t(lang, "nav.signOut")}
              </button>
            ) : (
              <>
                <Link to="/auth" className="btn-ghost hidden sm:inline-flex" style={{ height: 36 }}>
                  {t(lang, "nav.signIn")}
                </Link>
                <Link to="/auth" className="btn-primary" style={{ height: 36 }}>
                  <Sparkles size={16} />
                  <span className="hidden sm:inline">{t(lang, "nav.create")}</span>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>
      <main className="flex-1">{children}</main>
      <footer
        className="mx-auto w-full max-w-6xl px-4 py-8 text-sm"
        style={{ color: "var(--ink-soft)" }}
      >
        <p>AzSlides · MIT · {t(lang, "landing.note")}</p>
      </footer>
    </div>
  );
}
