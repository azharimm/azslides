import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { Presentation, Sparkles } from "lucide-react";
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
  const { user, lang, setLang, setUser } = useSession();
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
    <button
      type="button"
      onClick={() => setLang(l)}
      aria-pressed={lang === l}
      className="px-2 py-1 rounded-md text-sm font-bold"
      style={{
        background: lang === l ? "var(--accent-soft)" : "transparent",
        color: lang === l ? "var(--accent-ink)" : "var(--ink-soft)",
      }}
    >
      {label}
    </button>
  );

  return (
    <div className="min-h-screen flex flex-col">
      <header
        className="sticky top-0 z-10 backdrop-blur"
        style={{
          background: "color-mix(in srgb, var(--canvas) 85%, transparent)",
          borderBottom: "1px solid var(--line)",
        }}
      >
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-4 py-3">
          <Link to="/" aria-label="AzSlides home">
            <Logo />
          </Link>
          <nav
            className="ml-4 hidden sm:flex gap-4 text-sm font-semibold"
            style={{ color: "var(--ink-soft)" }}
          >
            <Link to="/" activeProps={{ style: { color: "var(--ink)" } }}>
              {t(lang, "nav.home")}
            </Link>
            <Link to="/templates" activeProps={{ style: { color: "var(--ink)" } }}>
              {t(lang, "nav.templates")}
            </Link>
            {user ? (
              <>
                <Link to="/dashboard" activeProps={{ style: { color: "var(--ink)" } }}>
                  {t(lang, "nav.dashboard")}
                </Link>
                <Link to="/new" activeProps={{ style: { color: "var(--ink)" } }}>
                  {t(lang, "nav.create")}
                </Link>
                <Link to="/settings" activeProps={{ style: { color: "var(--ink)" } }}>
                  {t(lang, "nav.settings")}
                </Link>
              </>
            ) : null}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {langBtn("en", "EN")}
            {langBtn("id", "ID")}
            {user ? (
              <button type="button" className="btn-ghost !py-2" onClick={() => void signOut()}>
                {t(lang, "nav.signOut")}
              </button>
            ) : (
              <>
                <Link to="/auth" className="btn-ghost !py-2 hidden sm:inline-flex">
                  {t(lang, "nav.signIn")}
                </Link>
                <Link to="/auth" className="btn-primary !py-2">
                  {t(lang, "nav.create")}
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
