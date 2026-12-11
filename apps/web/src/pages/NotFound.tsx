import { Link, useLocation } from "@tanstack/react-router";
import { useEffect } from "react";
import { Icon } from "../components/Icon.tsx";
import { LogoMark } from "../components/Logo.tsx";
import { t } from "../i18n.ts";
import { useSession } from "../session.tsx";

/** Custom 404 page matching the AzSlides marketing hero & slide-card language. */
export function NotFoundPage() {
  const { user, lang } = useSession();
  const pathname = useLocation({ select: (l) => l.pathname });

  useEffect(() => {
    const prev = document.title;
    document.title =
      lang === "id"
        ? "404 · Halaman tidak ditemukan — AzSlides"
        : "404 · Page not found — AzSlides";
    return () => {
      document.title = prev;
    };
  }, [lang]);

  return (
    <section className="nf-page" aria-labelledby="nf-heading">
      <div className="hero-bg" aria-hidden="true">
        <div className="glow g1" />
        <div className="glow g2" />
        <div className="dots" />
      </div>

      <div className="wrap nf-in">
        <div className="nf-copy">
          <div className="nf-meta">
            <span className="badge spark">
              <Icon name="circle-alert" size="sm" />
              {t(lang, "notFound.badge")}
            </span>
            <code className="nf-path" title={pathname}>
              {pathname}
            </code>
          </div>

          <h1 id="nf-heading" className="h1-display nf-title">
            {t(lang, "notFound.titleLead")} <em>{t(lang, "notFound.titleEm")}</em>
          </h1>

          <p className="lead">{t(lang, "notFound.body")}</p>

          <div className="cta">
            {user ? (
              <>
                <Link className="btn primary lg" to="/dashboard">
                  <Icon name="layout-grid" size="sm" />
                  {t(lang, "notFound.backDecks")}
                </Link>
                <Link className="btn lg" to="/">
                  <Icon name="arrow-left" size="sm" />
                  {t(lang, "notFound.backHome")}
                </Link>
              </>
            ) : (
              <>
                <Link className="btn primary lg" to="/">
                  <Icon name="arrow-left" size="sm" />
                  {t(lang, "notFound.backHome")}
                </Link>
                <Link className="btn lg" to="/templates">
                  <Icon name="presentation" size="sm" />
                  {t(lang, "notFound.seeExamples")}
                </Link>
              </>
            )}
          </div>
        </div>

        <div className="nf-art" aria-hidden="true">
          <div className="nf-stack">
            <div className="nf-ghost">
              <span>?</span>
            </div>
            <div className="sframe nf-slide">
              <div className="nf-slide-top">
                <span className="nf-kick">{t(lang, "notFound.slideKicker")}</span>
                <span className="nf-spark" />
              </div>
              <div className="nf-slide-body">
                <div className="nf-code">404</div>
                <div className="nf-slide-title">{t(lang, "notFound.slideTitle")}</div>
                <div className="nf-slide-sub">{t(lang, "notFound.slideSub")}</div>
                <div className="nf-bars">
                  <span />
                  <span />
                </div>
              </div>
              <div className="nf-slide-foot">
                <span className="nf-brand">
                  <LogoMark className="nf-logo" />
                  <span>AzSlides</span>
                </span>
                <span className="mono">404 / 404</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
