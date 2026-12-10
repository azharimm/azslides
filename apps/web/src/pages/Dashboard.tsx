import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  Copy,
  Download,
  Ellipsis,
  KeyRound,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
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
import { type PreviewSlide, SlidePreview } from "../components/SlidePreview.tsx";
import { TEMPLATE_NAMES } from "../examples.ts";
import { t } from "../i18n.ts";
import { downloadDeckPptx } from "../pptx-download.ts";
import { useSession } from "../session.tsx";

type Modal = { kind: "rename" | "duplicate" | "delete"; deck: DeckInfo } | null;

function coverSlide(deck: DeckInfo): PreviewSlide {
  if (deck.content?.slides[0]) return deck.content.slides[0];
  return { ly: "cover", t: deck.title, sub: deck.outline?.slides[0]?.purpose };
}

function ago(lang: string, iso: string): string {
  const mins = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 60_000));
  if (mins < 1) return lang === "id" ? "baru saja" : "just now";
  if (mins < 60) return lang === "id" ? `${mins} mnt lalu` : `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return lang === "id" ? `${hours} jam lalu` : `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return lang === "id" ? `${days} hari lalu` : `${days}d ago`;
  return new Date(iso).toLocaleDateString(lang === "id" ? "id-ID" : "en-US");
}

function mib(bytes: number): string {
  return (bytes / (1024 * 1024)).toFixed(1).replace(".", ",");
}

export function DashboardPage() {
  const { lang, user } = useSession();
  const [decks, setDecks] = useState<DeckInfo[] | null>(null);
  const [quota, setQuota] = useState<DeckQuota | null>(null);
  const [usage, setUsage] = useState<AiUsage | null>(null);
  const [aiKey, setAiKey] = useState<AiKeyStatus | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [sort, setSort] = useState<"recent" | "az">("recent");
  const [query, setQuery] = useState("");
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [modal, setModal] = useState<Modal>(null);
  const [renameValue, setRenameValue] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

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

  const visible = useMemo(() => {
    if (!decks) return [];
    const q = query.trim().toLowerCase();
    const filtered = q ? decks.filter((d) => d.title.toLowerCase().includes(q)) : decks;
    return [...filtered].sort((a, b) =>
      sort === "az" ? a.title.localeCompare(b.title) : b.updatedAt.localeCompare(a.updatedAt),
    );
  }, [decks, sort, query]);

  if (!user) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12">
        <h1 className="text-3xl font-extrabold">{t(lang, "dashboard.title")}</h1>
        <p className="card mt-6 max-w-xl p-5">
          {t(lang, "settings.signInPrompt")}{" "}
          <Link to="/auth" className="font-bold" style={{ color: "var(--accent-ink)" }}>
            {t(lang, "nav.signIn")} →
          </Link>
        </p>
      </div>
    );
  }

  const deckCount = quota?.count ?? decks?.length ?? 0;
  const storageMiB = quota ? quota.bytes / (1024 * 1024) : 0;
  const atLimit = deckCount >= 20;
  const hasFailedDraft =
    decks?.some((d) => d.status === "draft_outline" && d.latestJob?.status === "failed") ?? false;
  const creditUsed = usage?.creditStatus === "used" && aiKey?.active !== true;
  const dailyPaused =
    usage !== null && usage.dailySpent >= usage.dailyCap && usage.creditStatus === "available";

  const doRename = async () => {
    if (modal?.kind !== "rename") return;
    setBusyId(modal.deck.id);
    try {
      const { deck } = await apiPatchDeck(modal.deck.id, {
        title: renameValue.trim() || modal.deck.title,
      });
      setDecks((ds) => (ds ?? []).map((d) => (d.id === deck.id ? deck : d)));
      setModal(null);
      setToast(t(lang, "dashboard.renameTitle"));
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
      setToast(t(lang, "dashboard.afterCopy"));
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

  const openMenu = (deck: DeckInfo) => {
    setRenameValue(deck.title);
    setMenuFor((cur) => (cur === deck.id ? null : deck.id));
  };

  const deckHref = (deck: DeckInfo) =>
    deck.status === "ready" ? `/deck/${deck.id}` : `/new?deck=${deck.id}`;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-3xl font-extrabold">{t(lang, "dashboard.title")}</h1>
        <label className="relative ml-auto hidden sm:block">
          <Search
            size={16}
            className="absolute left-3 top-1/2 -translate-y-1/2"
            style={{ color: "var(--ink-soft)" }}
          />
          <input
            className="field !pl-9"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t(lang, "dashboard.search")}
            aria-label={t(lang, "dashboard.search")}
          />
        </label>
        <Link
          to="/new"
          className="btn-primary"
          aria-disabled={atLimit}
          style={atLimit ? { opacity: 0.5, pointerEvents: "none" } : undefined}
        >
          <Plus size={17} /> {t(lang, "dashboard.create")}
        </Link>
      </div>

      <div className="mt-3 grid max-w-xl gap-3 sm:grid-cols-2">
        <div>
          <div className="text-sm font-bold">
            {t(lang, "dashboard.decksUsage")}{" "}
            <span className="float-right font-mono2">{deckCount} / 20</span>
          </div>
          <div
            className={`bar mt-2 ${deckCount >= 18 ? "warn" : ""}`}
            role="progressbar"
            aria-valuenow={deckCount}
            aria-valuemax={20}
          >
            <i
              style={{ "--p": `${Math.min(100, (deckCount / 20) * 100)}%` } as React.CSSProperties}
            />
          </div>
        </div>
        <div>
          <div className="text-sm font-bold">
            {t(lang, "dashboard.storage")}{" "}
            <span className="float-right font-mono2">
              {lang === "id" ? mib(quota?.bytes ?? 0) : storageMiB.toFixed(1)} / 100 MiB
            </span>
          </div>
          <div
            className={`bar mt-2 ${storageMiB >= 90 ? "warn" : ""}`}
            role="progressbar"
            aria-valuenow={Math.round(storageMiB)}
            aria-valuemax={100}
          >
            <i style={{ "--p": `${Math.min(100, storageMiB)}%` } as React.CSSProperties} />
          </div>
        </div>
      </div>
      <Link to="/settings" className="btn-ghost mt-4 !py-2 text-sm">
        {t(lang, "dashboard.usageLimits")} →
      </Link>

      {creditUsed ? (
        <div className="note mt-6">
          <KeyRound size={18} className="flex-none" />
          <div>
            <b>{t(lang, "dashboard.creditUsedTitle")}</b> {t(lang, "dashboard.creditUsedBody")}
            <div className="mt-3">
              <a href="/settings?tab=provider" className="btn-primary !py-2 text-sm">
                <KeyRound size={15} /> {t(lang, "new.byokTitle")}
              </a>
            </div>
          </div>
        </div>
      ) : null}
      {dailyPaused ? (
        <p className="note warn mt-6">
          <AlertTriangle size={18} className="flex-none" />
          <span>{t(lang, "dashboard.pausedBody")}</span>
        </p>
      ) : null}
      {atLimit ? (
        <p className="note warn mt-6">
          <AlertTriangle size={18} className="flex-none" />
          <span>
            <b>{t(lang, "dashboard.limitBanner")}</b> {t(lang, "dashboard.limitBody")}
          </span>
        </p>
      ) : null}
      {hasFailedDraft ? (
        <p className="note err mt-6">
          <AlertTriangle size={18} className="flex-none" />
          <span>
            <b>{t(lang, "dashboard.failedBanner")}</b> {t(lang, "dashboard.failedBody")}
          </span>
        </p>
      ) : null}

      {loadFailed ? (
        <p className="note err mt-6" role="alert">
          {t(lang, "dashboard.loadFailed")}{" "}
          <button type="button" className="font-bold underline" onClick={() => void reload()}>
            {t(lang, "common.retry")}
          </button>
        </p>
      ) : null}

      {decks === null && !loadFailed ? (
        <p className="mt-10" style={{ color: "var(--ink-soft)" }}>
          {t(lang, "dashboard.loading")}
        </p>
      ) : decks !== null && decks.length === 0 ? (
        <section className="card mt-10 grid items-center gap-6 p-8 lg:grid-cols-2">
          <div>
            <span className="badge spark">
              <Sparkles size={13} />
              {usage?.creditStatus === "used" ? t(lang, "usage.used") : t(lang, "new.freeTitle")}
            </span>
            <h2 className="mt-4 text-2xl font-extrabold">{t(lang, "dashboard.createFirst")}</h2>
            <p className="mt-2" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "dashboard.emptyBody")}
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <Link to="/new" className="btn-primary">
                <Sparkles size={17} /> {t(lang, "dashboard.create")}
              </Link>
              <Link to="/templates" className="btn-ghost">
                {t(lang, "landing.ctaTemplates")}
              </Link>
            </div>
            <p className="mt-4 text-sm" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "dashboard.limitsLine")}
            </p>
          </div>
          <div className="grid gap-3" aria-hidden="true">
            <SlidePreview
              slide={{ ly: "cover", t: "Git Branching, Gently", sub: "" }}
              theme="lesson"
              n={1}
              total={6}
            />
            <SlidePreview
              slide={{ ly: "cover", t: "Web Authentication Basics", sub: "" }}
              theme="technical"
              n={1}
              total={8}
            />
          </div>
        </section>
      ) : (
        <>
          <div className="mt-10 flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-extrabold">
              {t(lang, "dashboard.allDecks")} · {visible.length}
            </h2>
            <div className="seg ml-auto">
              <button
                type="button"
                aria-pressed={sort === "recent"}
                className={sort === "recent" ? "on" : ""}
                onClick={() => setSort("recent")}
              >
                {t(lang, "dashboard.recent")}
              </button>
              <button
                type="button"
                aria-pressed={sort === "az"}
                className={sort === "az" ? "on" : ""}
                onClick={() => setSort("az")}
              >
                {t(lang, "dashboard.az")}
              </button>
            </div>
          </div>

          {visible.length === 0 ? (
            <p className="mt-6" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "dashboard.noMatches")}
            </p>
          ) : (
            <div className="mt-5 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {visible.map((deck) => (
                <DeckCard
                  key={deck.id}
                  deck={deck}
                  lang={lang}
                  href={deckHref(deck)}
                  menuOpen={menuFor === deck.id}
                  busy={busyId === deck.id}
                  onMenu={() => openMenu(deck)}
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
                  to="/new"
                  className="card grid min-h-[220px] place-items-center p-6 text-center font-extrabold"
                  style={{ color: "var(--accent-ink)" }}
                >
                  <span>
                    <Plus size={30} className="mx-auto" />
                    <span className="mt-2 block">{t(lang, "dashboard.create")}</span>
                  </span>
                </Link>
              ) : null}
            </div>
          )}
        </>
      )}

      <p className="mt-10 max-w-3xl text-sm" style={{ color: "var(--ink-soft)" }}>
        {t(lang, "dashboard.privateNote")}
      </p>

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
        <ModalShell onClose={() => setModal(null)}>
          <h3 className="flex items-center gap-2 text-lg font-extrabold">
            <Pencil size={18} /> {t(lang, "dashboard.renameTitle")}
          </h3>
          <p className="mt-1 text-sm" style={{ color: "var(--ink-soft)" }}>
            {t(lang, "dashboard.renameBody")}
          </p>
          <label className="mt-4 block text-sm font-bold" htmlFor="rename-input">
            {t(lang, "dashboard.deckName")}
          </label>
          <input
            id="rename-input"
            className="field mt-2 w-full"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") void doRename();
            }}
          />
          <div className="mt-5 flex justify-end gap-3">
            <button type="button" className="btn-ghost" onClick={() => setModal(null)}>
              {t(lang, "settings.cancel")}
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={busyId !== null || !renameValue.trim()}
              onClick={() => void doRename()}
            >
              {t(lang, "dashboard.saveName")}
            </button>
          </div>
        </ModalShell>
      ) : null}

      {modal?.kind === "duplicate" ? (
        <ModalShell onClose={() => setModal(null)}>
          <h3 className="flex items-center gap-2 text-lg font-extrabold">
            <Copy size={18} /> {t(lang, "dashboard.duplicateTitle")}
          </h3>
          <p className="mt-1 text-sm" style={{ color: "var(--ink-soft)" }}>
            {modal.deck.title}
          </p>
          <p className="mt-3 text-sm" style={{ color: "var(--ink-soft)" }}>
            {t(lang, "dashboard.duplicateBody")}
          </p>
          <p className="note warn mt-4">
            {t(lang, "dashboard.afterCopy")}: {(quota?.count ?? 0) + 1} / 20
          </p>
          <div className="mt-5 flex justify-end gap-3">
            <button type="button" className="btn-ghost" onClick={() => setModal(null)}>
              {t(lang, "settings.cancel")}
            </button>
            <button
              type="button"
              className="btn-primary"
              disabled={busyId !== null || atLimit}
              onClick={() => void doDuplicate()}
            >
              {t(lang, "dashboard.duplicate")}
            </button>
          </div>
        </ModalShell>
      ) : null}

      {modal?.kind === "delete" ? (
        <ModalShell onClose={() => setModal(null)}>
          <h3
            className="flex items-center gap-2 text-lg font-extrabold"
            style={{ color: "var(--danger)" }}
          >
            <Trash2 size={18} /> {t(lang, "dashboard.deleteTitle")}
          </h3>
          <p className="mt-2 text-sm">{t(lang, "dashboard.deleteBody")}</p>
          <p className="mt-2 text-sm" style={{ color: "var(--ink-soft)" }}>
            {t(lang, "dashboard.deleteDetail")}
          </p>
          <div className="mt-5 flex justify-end gap-3">
            <button type="button" className="btn-ghost" onClick={() => setModal(null)}>
              {t(lang, "settings.cancel")}
            </button>
            <button
              type="button"
              className="btn-danger"
              disabled={busyId !== null}
              onClick={() => void doDelete()}
            >
              {t(lang, "dashboard.deleteDeck")}
            </button>
          </div>
        </ModalShell>
      ) : null}
    </div>
  );
}

function ModalShell({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
  return (
    <div
      className="modalwrap"
      role="dialog"
      aria-modal="true"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="card w-full max-w-md p-6">{children}</div>
    </div>
  );
}

function DeckCard({
  deck,
  lang,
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
  lang: "en" | "id";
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
  return (
    <article className="card overflow-visible p-3">
      <a href={href} className="dk-th block" aria-label={deck.title}>
        <SlidePreview slide={coverSlide(deck)} theme={deck.template} n={1} total={slideTotal} />
      </a>
      <div className="px-1 pb-1 pt-3">
        <div className="relative flex items-start gap-2">
          <a
            href={href}
            className="min-w-0 flex-1 truncate font-extrabold hover:underline"
            title={deck.title}
          >
            {deck.title}
          </a>
          <button
            type="button"
            className="btn-ghost flex-none !px-2 !py-1"
            aria-label={t(lang, "dashboard.actions")}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={onMenu}
          >
            <Ellipsis size={17} />
          </button>
          {menuOpen ? (
            <div className="deckmenu" role="menu">
              <button type="button" onClick={onRename}>
                <Pencil size={15} /> {t(lang, "dashboard.rename")}
              </button>
              <button type="button" onClick={onDuplicate}>
                <Copy size={15} /> {t(lang, "dashboard.duplicate")}
              </button>
              {deck.content ? (
                <button type="button" disabled={busy} onClick={onDownload}>
                  <Download size={15} /> {t(lang, "dashboard.download")}
                </button>
              ) : null}
              <button type="button" className="danger" onClick={onDelete}>
                <Trash2 size={15} /> {t(lang, "dashboard.delete")}
              </button>
            </div>
          ) : null}
        </div>
        <div
          className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs"
          style={{ color: "var(--ink-soft)" }}
        >
          <span className="badge lang">{deck.deckLang.toUpperCase()}</span>
          <span>{TEMPLATE_NAMES[deck.template][lang]}</span>
          <span aria-hidden="true">•</span>
          <span>{t(lang, "dashboard.slidesCount", { n: slideTotal })}</span>
          <span aria-hidden="true">•</span>
          <span>{ago(lang, deck.updatedAt)}</span>
        </div>
        {failed ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="badge err">
              <AlertTriangle size={12} /> {t(lang, "dashboard.notCreated")}
            </span>
            <a href={href} className="text-xs font-bold" style={{ color: "var(--accent-ink)" }}>
              {t(lang, "dashboard.retry")} →
            </a>
          </div>
        ) : generating ? (
          <div className="mt-2">
            <span className="badge info">{t(lang, "dashboard.generating")}</span>
          </div>
        ) : deck.status === "draft_outline" ? (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <span className="badge info">{t(lang, "dashboard.outlineDraft")}</span>
            <a href={href} className="text-xs font-bold" style={{ color: "var(--accent-ink)" }}>
              {t(lang, "dashboard.continue")} →
            </a>
          </div>
        ) : deck.warningSlides > 0 ? (
          <div className="mt-2">
            <span className="badge warn">
              <AlertTriangle size={12} /> {t(lang, "dashboard.tooLong", { n: deck.warningSlides })}
            </span>
          </div>
        ) : (
          <div className="mt-2">
            <span className="badge ok">{t(lang, "dashboard.ready")}</span>
          </div>
        )}
      </div>
    </article>
  );
}
