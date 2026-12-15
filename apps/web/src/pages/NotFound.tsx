import { Link, useLocation } from "@tanstack/react-router";
import { useEffect } from "react";
import { Icon } from "../components/Icon.tsx";
import { LogoMark } from "../components/Logo.tsx";
import { t } from "../i18n.ts";
import { useSession } from "../session.tsx";

type NotFoundKind = "page" | "deck";

/** Route-level 404 (TanStack passes no props). */
export function NotFoundPage() {
  return <NotFoundView kind="page" />;
}

/** Deck-level 404 shown when a deck is missing, deleted, or private to another account. */
export function DeckNotFoundPage() {
  return <NotFoundView kind="deck" />;
}

function NotFoundView({ kind }: { kind: NotFoundKind }) {
  const { user, lang } = useSession();
  const pathname = useLocation({ select: (l) => l.pathname });
  const isDeck = kind === "deck";

  const badgeKey = isDeck
    ? user
      ? "notFound.deck.badge"
      : "notFound.deck.guestBadge"
    : "notFound.badge";
  const titleLeadKey = isDeck
    ? user
      ? "notFound.deck.titleLead"
      : "notFound.deck.guestTitleLead"
    : "notFound.titleLead";
  const titleEmKey = isDeck
    ? user
      ? "notFound.deck.titleEm"
      : "notFound.deck.guestTitleEm"
    : "notFound.titleEm";
  const bodyKey = isDeck
    ? user
      ? "notFound.deck.bodySignedIn"
      : "notFound.deck.bodyGuest"
    : "notFound.body";
  const kickerKey = isDeck ? "notFound.deck.slideKicker" : "notFound.slideKicker";
  const slideTitleKey = isDeck ? "notFound.deck.slideTitle" : "notFound.slideTitle";
  const slideSubKey = isDeck ? "notFound.deck.slideSub" : "notFound.slideSub";

  const pageTitle =
    lang === "id"
      ? isDeck
        ? user
          ? "404 · Deck tidak ditemukan — AzSlides"
          : "404 · Deck tidak dapat diakses — AzSlides"
        : "404 · Halaman tidak ditemukan — AzSlides"
      : isDeck
        ? user
          ? "404 · Deck not found — AzSlides"
          : "404 · Deck unavailable — AzSlides"
        : "404 · Page not found — AzSlides";

  useEffect(() => {
    const prev = document.title;
    document.title = pageTitle;
    return () => {
      document.title = prev;
    };
  }, [pageTitle]);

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
              {t(lang, badgeKey)}
            </span>
            <code className="nf-path" title={pathname}>
              {pathname}
            </code>
          </div>

          <h1 id="nf-heading" className="h1-display nf-title">
            {t(lang, titleLeadKey)} <em>{t(lang, titleEmKey)}</em>
          </h1>

          <p className="lead">{t(lang, bodyKey)}</p>

          <div className="cta">
            {isDeck ? (
              user ? (
                <>
                  <Link className="btn primary lg" to="/dashboard">
                    <Icon name="layout-grid" size="sm" />
                    {t(lang, "notFound.backDecks")}
                  </Link>
                  <Link className="btn lg" to="/new">
                    <Icon name="sparkles" size="sm" />
                    {t(lang, "notFound.deck.newDeck")}
                  </Link>
                </>
              ) : (
                <>
                  <Link className="btn primary lg" to="/auth">
                    <Icon name="key-round" size="sm" />
                    {t(lang, "notFound.deck.signIn")}
                  </Link>
                  <Link className="btn lg" to="/templates">
                    <Icon name="presentation" size="sm" />
                    {t(lang, "notFound.seeExamples")}
                  </Link>
                </>
              )
            ) : user ? (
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
                <span className="nf-kick">{t(lang, kickerKey)}</span>
                <span className="nf-spark" />
              </div>
              <div className="nf-slide-body">
                <div className="nf-code">404</div>
                <div className="nf-slide-title">{t(lang, slideTitleKey)}</div>
                <div className="nf-slide-sub">{t(lang, slideSubKey)}</div>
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
