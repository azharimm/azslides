import { Link } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  type AiKeyStatus,
  type AiUsage,
  apiDeleteDeck,
  apiDuplicateDeck,
  apiGetAiKey,
  apiGetUsage,
  apiListDecks,
  apiPatchDeck,
  type DeckInfo,
  type DeckQuota,
} from "../api.ts";
import { AppTopbar } from "../components/AppTopbar.tsx";
import { Icon } from "../components/Icon.tsx";
import { Modal } from "../components/Modal.tsx";
import {
  DeckOverflowProbe,
  type OverflowProbeDeck,
  type PreviewSlide,
  SlidePreview,
} from "../components/SlidePreview.tsx";
import { templateDisplayName } from "../examples.ts";
import { type Lang, t } from "../i18n.ts";
import { downloadDeckPptx } from "../pptx-download.ts";
import { useSession } from "../session.tsx";

type ModalState = { kind: "rename" | "duplicate" | "delete"; deck: DeckInfo } | null;

function coverSlide(deck: DeckInfo): PreviewSlide {
  if (deck.content?.slides[0]) return deck.content.slides[0];
  return { ly: "cover", t: deck.title, sub: deck.outline?.slides[0]?.purpose };
}

function ago(lang: Lang, iso: string): string {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (mins < 1) return lang === "id" ? "baru saja" : "just now";
  if (mins < 60) return lang === "id" ? `${mins} mnt lalu` : `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return lang === "id" ? `${hours} jam lalu` : `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return lang === "id" ? `${days} hari lalu` : `${days}d ago`;
  return new Date(iso).toLocaleDateString(lang === "id" ? "id-ID" : "en-US");
}

function DashboardSkeleton({ label }: { label: string }) {
  return (
    <section aria-busy="true" aria-label={label}>
      <span className="sr-only">{label}</span>
      <div className="usage card usage-skel">
        <div className="u-i">
          <div className="u-t">
            <span className="sk" style={{ height: 14, width: 92 }} />
            <span className="sk" style={{ height: 14, width: 44 }} />
          </div>
          <div className="sk" style={{ height: 8, width: "100%", borderRadius: 999 }} />
        </div>
        <span className="sk" style={{ height: 32, width: 128, borderRadius: 10 }} />
      </div>
      <div className="dhead">
        <span className="sk" style={{ height: 20, width: 140 }} />
        <span className="sk" style={{ height: 32, width: 120, borderRadius: 10 }} />
      </div>
      <div className="dgrid">
        {[0, 1, 2, 3].map((k) => (
          <article key={k} className="dk dk-skel" aria-hidden="true">
            <div className="dk-th">
              <div className="sk dk-sk-thumb" />
            </div>
            <div className="dk-bd">
              <div className="sk" style={{ height: 15, width: k % 2 === 0 ? "78%" : "64%" }} />
              <div className="sk" style={{ height: 12, width: "44%" }} />
              <div style={{ display: "flex", gap: 8, marginTop: 2 }}>
                <div className="sk" style={{ height: 11, width: 56 }} />
                <div className="sk" style={{ height: 11, width: 48 }} />
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export function DashboardPage() {
  const { lang, user, authReady } = useSession();
  const [decks, setDecks] = useState<DeckInfo[] | null>(null);
  const [quota, setQuota] = useState<DeckQuota | null>(null);
  const [usage, setUsage] = useState<AiUsage | null>(null);
  const [aiKey, setAiKey] = useState<AiKeyStatus | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [sort, setSort] = useState<"recent" | "az">("recent");
  const [query, setQuery] = useState("");
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [modal, setModal] = useState<ModalState>(null);
  const [renameValue, setRenameValue] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [measuredWarnings, setMeasuredWarnings] = useState<Record<string, number>>({});

  const probeDecks = useMemo<OverflowProbeDeck[]>(() => {
    if (!decks) return [];
    const out: OverflowProbeDeck[] = [];
    for (const d of decks) {
      const failed = d.status === "draft_outline" && d.latestJob?.status === "failed";
      const generating =
        d.latestJob &&
        ["queued", "outlining", "writing", "validating"].includes(d.latestJob.status);
      if (!failed && !generating && d.status !== "draft_outline" && d.content) {
        out.push({
          id: d.id,
          slides: d.content.slides,
          template: d.content.template ?? d.template,
          themeTokens: d.content.themeTokens,
        });
      }
    }
    return out;
  }, [decks]);

  const onProbeMeasure = useCallback((byDeck: Record<string, Record<number, boolean>>) => {
    setMeasuredWarnings((prev) => {
      let changed = false;
      const next: Record<string, number> = { ...prev };
      for (const [id, map] of Object.entries(byDeck)) {
        const count = Object.values(map).filter(Boolean).length;
        if (next[id] !== count) {
          next[id] = count;
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  const reload = useCallback(async () => {
    try {
      const [list, u, k] = await Promise.all([
        apiListDecks(),
        apiGetUsage().catch(() => null),
        apiGetAiKey().catch(() => null),
      ]);
      setDecks(list.decks);
      setQuota(list.quota);
      setUsage(u);
      setAiKey(k);
      setLoadFailed(false);
    } catch {
      setLoadFailed(true);
    }
  }, []);

  useEffect(() => {
    if (user) void reload();
  }, [user, reload]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!menuFor) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as Element).closest("[data-menu-wrap]")) setMenuFor(null);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [menuFor]);

  const visible = useMemo(() => {
    if (!decks) return [];
    const q = query.trim().toLowerCase();
    const filtered = q ? decks.filter((d) => d.title.toLowerCase().includes(q)) : decks;
    return [...filtered].sort((a, b) =>
      sort === "az" ? a.title.localeCompare(b.title) : b.updatedAt.localeCompare(a.updatedAt),
    );
  }, [decks, sort, query]);

  if (!authReady) {
    return (
      <div className="content">
        <DashboardSkeleton label={t(lang, "dashboard.loading")} />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="content">
        <p className="card pad">
          {t(lang, "settings.signInPrompt")}{" "}
          <Link to="/auth" className="font-bold" style={{ color: "var(--accent-ink)" }}>
            {t(lang, "nav.signIn")} →
          </Link>
        </p>
      </div>
    );
  }

  const deckCount = quota?.count ?? decks?.length ?? 0;
  const deckPct = Math.min(100, (deckCount / 20) * 100);
  const atLimit = deckCount >= 20;
  const hasFailedDraft =
    decks?.some((d) => d.status === "draft_outline" && d.latestJob?.status === "failed") ?? false;
  const creditUsed = usage?.creditStatus === "used" && aiKey?.active !== true;
  const dailyPaused =
    usage !== null && usage.dailySpent >= usage.dailyCap && usage.creditStatus === "available";
  const empty = decks !== null && decks.length === 0;

  const doRename = async () => {
    if (modal?.kind !== "rename") return;
    setBusyId(modal.deck.id);
    try {
      const { deck } = await apiPatchDeck(modal.deck.id, {
        title: renameValue.trim() || modal.deck.title,
      });
      setDecks((ds) => (ds ?? []).map((d) => (d.id === deck.id ? deck : d)));
      setModal(null);
      setToast(t(lang, "dashboard.renamedToast"));
    } catch {
      setLoadFailed(true);
    } finally {
      setBusyId(null);
    }
  };

  const doDuplicate = async () => {
    if (modal?.kind !== "duplicate") return;
    setBusyId(modal.deck.id);
    try {
      const { deck } = await apiDuplicateDeck(modal.deck.id);
      setDecks((ds) => [deck, ...(ds ?? [])]);
      setQuota((q) => (q ? { ...q, count: q.count + 1, bytes: q.bytes + deck.sizeBytes } : q));
      setModal(null);
      setToast(t(lang, "dashboard.copiedToast"));
    } catch {
      setLoadFailed(true);
    } finally {
      setBusyId(null);
    }
  };

  const doDelete = async () => {
    if (modal?.kind !== "delete") return;
    setBusyId(modal.deck.id);
    try {
      await apiDeleteDeck(modal.deck.id);
      setDecks((ds) => (ds ?? []).filter((d) => d.id !== modal.deck.id));
      setQuota((q) => (q ? { ...q, count: Math.max(0, q.count - 1) } : q));
      setModal(null);
      setToast(t(lang, "dashboard.deletedToast"));
    } catch {
      setLoadFailed(true);
    } finally {
      setBusyId(null);
    }
  };

  const doDownload = async (deck: DeckInfo) => {
    setMenuFor(null);
    if (!deck.content) return;
    setBusyId(deck.id);
    try {
      await downloadDeckPptx(deck.content);
    } catch {
      setToast(t(lang, "deck.exportFailed"));
    } finally {
      setBusyId(null);
    }
  };

  const deckHref = (deck: DeckInfo) =>
    deck.status === "ready" ? `/deck/${deck.id}` : `/new?deck=${deck.id}&resume=1`;

  const banners = (
    <>
      {creditUsed ? (
        <div className="note accent banner">
          <Icon name="key-round" />
          <div>
            <b>{t(lang, "dashboard.creditUsedTitle")}</b> {t(lang, "dashboard.creditUsedBody")}
            <div className="acts">
              <Link className="btn sm primary" to="/settings" search={{ tab: "provider" }}>
                <Icon name="key-round" size="sm" />
                {t(lang, "shell.useOwnKey")}
              </Link>
              <Link className="btn sm" to="/settings" search={{ tab: "usage" }}>
                {t(lang, "dashboard.whatCounts")}
              </Link>
            </div>
          </div>
        </div>
      ) : null}
      {dailyPaused ? (
        <div className="note warn banner">
          <Icon name="clock" />
          <div>
            <b>{t(lang, "dashboard.pausedTitle")}</b> {t(lang, "dashboard.pausedBody")}
            <div className="acts">
              <Link className="btn sm" to="/settings" search={{ tab: "provider" }}>
                {t(lang, "shell.useOwnKey")}
              </Link>
            </div>
          </div>
        </div>
      ) : null}
      {atLimit ? (
        <div className="note warn banner">
          <Icon name="triangle-alert" />
          <div>
            <b>{t(lang, "dashboard.limitBanner")}</b> {t(lang, "dashboard.limitBody")}
          </div>
        </div>
      ) : null}
      {hasFailedDraft ? (
        <div className="note err banner">
          <Icon name="circle-alert" />
          <div>
            <b>{t(lang, "dashboard.failedBanner")}</b> {t(lang, "dashboard.failedBody")}
          </div>
        </div>
      ) : null}
      {loadFailed ? (
        <div className="note err banner" role="alert">
          <Icon name="circle-alert" />
          <div>
            {t(lang, "dashboard.loadFailed")}{" "}
            <button type="button" className="font-bold underline" onClick={() => void reload()}>
              {t(lang, "common.retry")}
            </button>
          </div>
        </div>
      ) : null}
    </>
  );

  const usageCard = (
    <div className="usage card">
      <div className="u-i">
        <div className="u-t">
          {t(lang, "dashboard.decksUsage")}
          <span>{deckCount} / 20</span>
        </div>
        <div className={`bar${deckPct >= 90 ? " warn" : ""}`}>
          <i style={{ "--p": `${deckPct}%` } as React.CSSProperties} />
        </div>
      </div>
      <Link className="btn sm ghost" to="/settings" search={{ tab: "usage" }}>
        {t(lang, "dashboard.usageLimits")}
        <Icon name="arrow-right" size="sm" />
      </Link>
    </div>
  );

  return (
    <>
      <AppTopbar titleKey="dashboard.title">
        <label className="search hide-sm">
          <Icon name="search" />
          <input
            className="field input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(lang, "dashboard.search")}
            aria-label={t(lang, "dashboard.search")}
          />
        </label>
        <Link
          to="/new"
          className="btn primary"
          aria-disabled={atLimit}
          style={atLimit ? { opacity: 0.5, pointerEvents: "none" } : undefined}
        >
          <Icon name="plus" />
          <span className="hide-sm">{t(lang, "dashboard.create")}</span>
        </Link>
      </AppTopbar>

      <div className="content">
        <div id="banner">{banners}</div>

        {decks === null && !loadFailed ? (
          <DashboardSkeleton label={t(lang, "dashboard.loading")} />
        ) : empty ? (
          <section className="empty">
            <div>
              <span className={`badge${usage?.creditStatus === "available" ? " spark" : ""}`}>
                <Icon name="sparkles" size="sm" />
                {usage?.creditStatus === "available"
                  ? t(lang, "shell.creditAvailableTitle")
                  : t(lang, "dashboard.freeUsed")}
              </span>
              <h2>{t(lang, "dashboard.createFirst")}</h2>
              <p className="muted">{t(lang, "dashboard.emptyBody")}</p>
              <div
                className="cta"
                style={{ display: "flex", gap: 10, marginTop: 20, flexWrap: "wrap" }}
              >
                <Link className="btn primary lg" to="/new">
                  <Icon name="sparkles" />
                  {t(lang, "dashboard.create")}
                </Link>
                <Link className="btn lg" to="/templates">
                  {t(lang, "dashboard.seeExamples")}
                </Link>
              </div>
              <p className="tiny muted" style={{ marginTop: 14 }}>
                {t(lang, "dashboard.limitsLine")}
              </p>
            </div>
            <div className="stack" aria-hidden="true">
              <SlidePreview
                frame
                slide={{ ly: "cover", t: "Git Branching, Gently", sub: "" }}
                theme="lesson"
                n={1}
                total={6}
              />
              <SlidePreview
                frame
                slide={{ ly: "cover", t: "Minimal Deck", sub: "" }}
                theme="minimal"
                n={1}
                total={6}
              />
              <SlidePreview
                frame
                slide={{ ly: "cover", t: "Web Authentication Basics", sub: "" }}
                theme="technical"
                n={1}
                total={8}
              />
            </div>
          </section>
        ) : (
          <>
            {usageCard}
            <div className="dhead">
              <h2>
                {t(lang, "dashboard.allDecks")} · {visible.length}
              </h2>
              <div className="seg sm">
                <button
                  type="button"
                  className={sort === "recent" ? "on" : ""}
                  onClick={() => setSort("recent")}
                >
                  {t(lang, "dashboard.recent")}
                </button>
                <button
                  type="button"
                  className={sort === "az" ? "on" : ""}
                  onClick={() => setSort("az")}
                >
                  {t(lang, "dashboard.az")}
                </button>
              </div>
            </div>

            {visible.length === 0 ? (
              <p className="muted" style={{ marginTop: 20 }}>
                {t(lang, "dashboard.noMatches")}
              </p>
            ) : (
              <div className="dgrid">
                {visible.map((deck, i) => (
                  <DeckCard
                    key={deck.id}
                    deck={deck}
                    warningCount={
                      deck.id in measuredWarnings
                        ? (measuredWarnings[deck.id] ?? 0)
                        : deck.content
                          ? 0
                          : deck.warningSlides
                    }
                    lang={lang}
                    index={i}
                    href={deckHref(deck)}
                    menuOpen={menuFor === deck.id}
                    busy={busyId === deck.id}
                    onMenu={() => setMenuFor((cur) => (cur === deck.id ? null : deck.id))}
                    onRename={() => {
                      setMenuFor(null);
                      setRenameValue(deck.title);
                      setModal({ kind: "rename", deck });
                    }}
                    onDuplicate={() => {
                      setMenuFor(null);
                      setModal({ kind: "duplicate", deck });
                    }}
                    onDelete={() => {
                      setMenuFor(null);
                      setModal({ kind: "delete", deck });
                    }}
                    onDownload={() => void doDownload(deck)}
                  />
                ))}
                {!atLimit ? (
                  <Link
                    className="dk new"
                    to="/new"
                    style={{ "--td": `${visible.length * 0.05}s` } as React.CSSProperties}
                  >
                    <span className="plus">
                      <Icon name="plus" size="lg" />
                    </span>
                    {t(lang, "dashboard.create")}
                  </Link>
                ) : null}
              </div>
            )}
          </>
        )}

        {empty ? usageCard : null}

        <p className="ret tiny muted">
          <Icon name="info" size="sm" />
          {t(lang, "dashboard.privateNote")}
        </p>
      </div>

      {toast ? (
        <p
          className="note fixed bottom-5 right-5 z-50 shadow-lg"
          role="status"
          style={{ maxWidth: 360 }}
        >
          {toast}
        </p>
      ) : null}

      {modal?.kind === "rename" ? (
        <Modal
          onClose={() => setModal(null)}
          icon="pencil"
          title={t(lang, "dashboard.renameTitle")}
          subtitle={t(lang, "dashboard.renameBody")}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setModal(null)}>
                {t(lang, "settings.cancel")}
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={busyId !== null || !renameValue.trim()}
                onClick={() => void doRename()}
              >
                {t(lang, "dashboard.saveName")}
              </button>
            </>
          }
        >
          <div className="fld">
            <label className="label" htmlFor="rn">
              {t(lang, "dashboard.deckName")}
            </label>
            <input
              id="rn"
              className="field"
              value={renameValue}
              onChange={(e) => setRenameValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void doRename();
              }}
            />
          </div>
        </Modal>
      ) : null}

      {modal?.kind === "duplicate" ? (
        <Modal
          onClose={() => setModal(null)}
          icon="copy"
          title={t(lang, "dashboard.duplicateTitle")}
          subtitle={modal.deck.title}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setModal(null)}>
                {t(lang, "settings.cancel")}
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={busyId !== null || atLimit}
                onClick={() => void doDuplicate()}
              >
                <Icon name="copy" size="sm" />
                {t(lang, "dashboard.duplicate")}
              </button>
            </>
          }
        >
          {atLimit ? (
            <div className="note warn">
              <Icon name="triangle-alert" />
              <div>{t(lang, "dashboard.dupFull")}</div>
            </div>
          ) : (
            <div className="note">
              <Icon name="info" />
              <div>
                {t(lang, "dashboard.duplicateBody")}
                <br />
                <span className="muted small">
                  {t(lang, "dashboard.afterCopy")}: <b>{(quota?.count ?? 0) + 1} / 20</b>{" "}
                  {t(lang, "dashboard.decksWord")}
                </span>
              </div>
            </div>
          )}
        </Modal>
      ) : null}

      {modal?.kind === "delete" ? (
        <Modal
          onClose={() => setModal(null)}
          icon="trash-2"
          iconClass="err"
          title={t(lang, "dashboard.deleteTitle")}
          subtitle={modal.deck.title}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setModal(null)}>
                {t(lang, "settings.cancel")}
              </button>
              <button
                type="button"
                className="btn danger"
                disabled={busyId !== null}
                onClick={() => void doDelete()}
              >
                <Icon name="trash-2" size="sm" />
                {t(lang, "dashboard.deleteDeck")}
              </button>
            </>
          }
        >
          <ul className="dl">
            <li>
              <Icon name="lock" size="sm" />
              {t(lang, "dashboard.del1")}
            </li>
            <li>
              <Icon name="clock" size="sm" />
              {t(lang, "dashboard.del2")}
            </li>
            <li>
              <Icon name="sparkles" size="sm" />
              {t(lang, "dashboard.del3")}
            </li>
          </ul>
        </Modal>
      ) : null}

      <DeckOverflowProbe decks={probeDecks} onMeasure={onProbeMeasure} />
    </>
  );
}

function DeckCard({
  deck,
  warningCount,
  lang,
  index,
  href,
  menuOpen,
  busy,
  onMenu,
  onRename,
  onDuplicate,
  onDelete,
  onDownload,
}: {
  deck: DeckInfo;
  warningCount: number;
  lang: Lang;
  index: number;
  href: string;
  menuOpen: boolean;
  busy: boolean;
  onMenu: () => void;
  onRename: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onDownload: () => void;
}) {
  const failed = deck.status === "draft_outline" && deck.latestJob?.status === "failed";
  const generating =
    deck.latestJob &&
    ["queued", "outlining", "writing", "validating"].includes(deck.latestJob.status);
  const slideTotal = deck.content?.slides.length ?? deck.outline?.slides.length ?? deck.slideCount;
  const warnText =
    !failed && !generating && deck.status !== "draft_outline" && warningCount > 0
      ? t(lang, "dashboard.tooLong", { n: warningCount })
      : null;
  return (
    <article
      className={`dk${failed ? " fail" : ""}`}
      style={{ "--td": `${index * 0.05}s` } as React.CSSProperties}
    >
      <a className="dk-th" href={href} aria-label={deck.title}>
        <span className="ghost2" />
        <span className="ghost1" />
        <SlidePreview
          frame
          slide={coverSlide(deck)}
          theme={deck.template}
          themeTokens={deck.content?.themeTokens}
          n={1}
          total={slideTotal}
        />
        {warnText ? (
          <span className="warn" title={warnText}>
            <Icon name="triangle-alert" />
            <span className="sr-only">{warnText}</span>
          </span>
        ) : null}
      </a>
      <div className="dk-bd">
        <div className="dk-t">
          <a href={href}>{deck.title}</a>
          <span data-menu-wrap data-open={menuOpen}>
            <button
              type="button"
              className="btn icon sm ghost"
              aria-label={t(lang, "dashboard.actions")}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={onMenu}
            >
              <Icon name="ellipsis" />
            </button>
            {menuOpen ? (
              <div className="menu" role="menu" style={{ top: "calc(100% + 4px)", right: 0 }}>
                <a href={href}>
                  <Icon name="square-pen" size="sm" />
                  {t(lang, "dashboard.openEditor")}
                </a>
                {deck.content ? (
                  <button type="button" disabled={busy} onClick={onDownload}>
                    <Icon name="download" size="sm" />
                    {t(lang, "dashboard.download")}
                  </button>
                ) : null}
                <button type="button" onClick={onRename}>
                  <Icon name="pencil" size="sm" />
                  {t(lang, "dashboard.rename")}
                </button>
                <button type="button" onClick={onDuplicate}>
                  <Icon name="copy" size="sm" />
                  {t(lang, "dashboard.duplicate")}
                </button>
                <hr />
                <button type="button" className="danger" onClick={onDelete}>
                  <Icon name="trash-2" size="sm" />
                  {t(lang, "dashboard.delete")}
                </button>
              </div>
            ) : null}
          </span>
        </div>
        <div className="dk-m">
          <span className="badge lang" title={t(lang, "lang.deck")}>
            {deck.deckLang.toUpperCase()}
          </span>
          <span>{templateDisplayName(deck.template, lang)}</span>
          <span className="sep">•</span>
          <span>{t(lang, "dashboard.slidesCount", { n: slideTotal })}</span>
          <span className="sep">•</span>
          <span>{ago(lang, deck.updatedAt)}</span>
        </div>
        {failed ? (
          <div>
            <span className="badge err">
              <Icon name="circle-alert" size="sm" />
              {t(lang, "dashboard.notCreated")}
            </span>{" "}
            <a
              className="lnk small"
              href={href}
              style={{ color: "var(--accent)", fontWeight: 700 }}
            >
              {t(lang, "dashboard.retry")}
            </a>
          </div>
        ) : generating ? (
          <div>
            <span className="badge info">
              <Icon name="list-ordered" size="sm" />
              {t(lang, "dashboard.generating")}
            </span>
          </div>
        ) : deck.status === "draft_outline" ? (
          <div>
            <span className="badge info">
              <Icon name="list-ordered" size="sm" />
              {t(lang, "dashboard.outlineDraft")}
            </span>{" "}
            <a
              className="lnk small"
              href={href}
              style={{ color: "var(--accent)", fontWeight: 700 }}
            >
              {t(lang, "dashboard.continue")}
            </a>
          </div>
        ) : null}
      </div>
    </article>
  );
}
