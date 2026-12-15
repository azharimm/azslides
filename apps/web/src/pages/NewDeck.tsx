import {
  type CreateTemplateChoice,
  getPresetTokens,
  isCoreTemplate,
  MIDDLE_LAYOUTS,
} from "@azslides/shared";
import { Link } from "@tanstack/react-router";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type AiKeyStatus,
  type AiUsage,
  apiCancelJob,
  apiCreateDeck,
  apiCreateJob,
  apiGetAiKey,
  apiGetDeck,
  apiGetJob,
  apiGetUsage,
  apiPatchDeck,
  apiRetryJob,
  type DeckInfo,
  type JobInfo,
  type OutlineItem,
  type SlideLayout,
} from "../api.ts";
import { Icon, type IconName } from "../components/Icon.tsx";
import { Modal } from "../components/Modal.tsx";
import {
  DeckOverflowProbe,
  type OverflowProbeDeck,
  type PreviewSlide,
  SlidePreview,
} from "../components/SlidePreview.tsx";
import {
  AUTH_EN_SLIDES,
  AUTH_ID_SLIDES,
  CORE_TEMPLATE_ORDER,
  TEMPLATE_DESC,
  TEMPLATE_NAMES,
  TEMPLATE_ORDER,
  templateDisplayName,
} from "../examples.ts";
import { type Lang, STRINGS, type StringKey, t } from "../i18n.ts";
import { useSession } from "../session.tsx";

const MAX_CHARS = 12_000;
const ACTIVE = ["queued", "outlining", "writing", "validating"];

/** Preview layout cycle for auto decks without a per-slide override. */
const AUTO_LY: SlideLayout[] = [
  "cover",
  "bullets",
  "stats",
  "diagram",
  "cards",
  "timeline",
  "two",
  "table",
  "callout",
  "end",
];

/** Design representative body slide per template thumbnail (new.js {technical:3,...}). */
const TEMPLATE_THUMB: Record<string, number> = {
  minimal: 1,
  technical: 3,
  editorial: 6,
  lesson: 2,
  pitch: 4,
  ocean: 3,
  forest: 1,
  sunset: 4,
  paper: 6,
  sage: 2,
  mono: 1,
  cobalt: 4,
  noir: 6,
  berry: 2,
  sand: 5,
};

/** Stable keys for the fixed skeleton strips/grid (avoids array-index keys). */
const SKELETON_KEYS = ["k1", "k2", "k3", "k4", "k5", "k6", "k7", "k8", "k9", "k10"] as const;

const LAYOUT_ICON: Record<SlideLayout, IconName> = {
  cover: "presentation",
  bullets: "list",
  two: "columns-2",
  code: "code",
  diagram: "workflow",
  quote: "text-quote",
  stats: "bar-chart-3",
  timeline: "git-commit-horizontal",
  table: "table-2",
  cards: "layout-grid",
  callout: "megaphone",
  split: "panel-right",
  media: "image",
  end: "flag",
};

const PROVIDER_LABELS: Record<string, string> = {
  openai: "OpenAI",
  anthropic: "Anthropic",
  google: "Google",
  gemini: "Google",
  deepseek: "DeepSeek",
  "workers-ai": "Workers AI",
  cloudflare: "Workers AI",
  compat: "OpenAI-compatible",
  "openai-compatible": "OpenAI-compatible",
};

function countChars(s: string): number {
  return Array.from(s).length;
}

function errorCodeOf(err: unknown): string {
  if (err && typeof err === "object" && "code" in err && typeof err.code === "string") {
    return err.code;
  }
  return "default";
}

export function jobErrorText(
  lang: Lang,
  code: string | null,
  source: "free" | "byok" = "byok",
): string {
  if (!code) return t(lang, "job.err.default");
  if (code === "config" && source === "free") {
    return t(lang, "job.err.config");
  }
  const providerKeys = [
    "rejected",
    "billing",
    "model",
    "rate",
    "timeout",
    "expired",
    "invalid",
    "truncated",
    "config",
  ];
  if (providerKeys.includes(code)) {
    return t(lang, `provider.err.${code}` as StringKey);
  }
  const key = `job.err.${code}` as StringKey;
  if (key in STRINGS.en) return t(lang, key);
  return t(lang, "job.err.default");
}

/** Design topbar 1-2-3 stepper (new.js steps()). */
function Steps({ lang, step }: { lang: Lang; step: number }) {
  const labels: StringKey[] = ["new.stepInput", "new.stepOutline", "new.stepSlides"];
  return (
    <div className="steps hide-sm" id="steps">
      {labels.map((key, i) => {
        const n = i + 1;
        const cls = n === step ? "on" : n < step ? "done" : "";
        return (
          <Fragment key={key}>
            {i > 0 ? <span className="step-sep" aria-hidden="true" /> : null}
            <span className={`step ${cls}`}>
              <span className="n">{n < step ? <Icon name="check" size="sm" /> : n}</span>
              <span className="t">{t(lang, key)}</span>
            </span>
          </Fragment>
        );
      })}
    </div>
  );
}

type Source = "free" | "byok" | null;

/** Design AI-source radio group (new.js srcBox()). */
function SourceBox({
  lang,
  source,
  setSource,
  creditState,
  hasKey,
  provider,
  onAddKey,
}: {
  lang: Lang;
  source: Source;
  setSource: (s: "free" | "byok") => void;
  creditState: "available" | "reserved" | "used" | "paused" | "selfhost";
  hasKey: boolean;
  provider: string;
  onAddKey: () => void;
}) {
  const canFree = creditState === "available" || creditState === "reserved";
  const freeWhy =
    creditState === "selfhost"
      ? t(lang, "new.freeSelfHost")
      : creditState === "paused"
        ? t(lang, "new.freePaused")
        : t(lang, "new.freeUsed");
  return (
    <div className="fld">
      <span className="label">
        <Icon name="wand-sparkles" /> {t(lang, "new.aiForDeck")}
      </span>
      <button
        type="button"
        className={`srcopt${canFree ? "" : " dis"}`}
        aria-pressed={source === "free"}
        aria-disabled={!canFree}
        onClick={() => {
          if (canFree) setSource("free");
        }}
      >
        <span className="ri" aria-hidden="true" />
        <b>
          {t(lang, "new.freeTitle")}
          {creditState === "available" ? (
            <span className="badge spark">{t(lang, "new.freeAvailable")}</span>
          ) : null}
          {creditState === "reserved" ? (
            <span className="badge info">{t(lang, "new.freeReserved")}</span>
          ) : null}
        </b>
        <small>{canFree ? t(lang, "new.freeNote") : freeWhy}</small>
      </button>
      <button
        type="button"
        className="srcopt"
        aria-pressed={source === "byok"}
        onClick={() => setSource("byok")}
      >
        <span className="ri" aria-hidden="true" />
        <b>
          {t(lang, "new.byokTitle")}
          {hasKey ? (
            <span className="badge ok">
              {provider} · {t(lang, "new.byokReady")}
            </span>
          ) : (
            <span className="badge">{t(lang, "new.byokNotSet")}</span>
          )}
        </b>
        {hasKey ? null : <small>{t(lang, "new.byokNote")}</small>}
      </button>

      {creditState === "paused" ? (
        <div className="note warn">
          <Icon name="clock" />
          <div>{t(lang, "new.freePausedBody")}</div>
        </div>
      ) : null}
      {source === "byok" && !hasKey ? (
        <div className="note accent">
          <Icon name="key-round" />
          <div>
            {t(lang, "new.keyRequired")}
            <div className="acts">
              <button type="button" className="btn sm primary" onClick={onAddKey}>
                <Icon name="plus" /> {t(lang, "new.addKey")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {source === null ? (
        <div className="note accent">
          <Icon name="key-round" />
          <div>
            <b>{t(lang, "new.freeUsedTitle")}</b> {t(lang, "new.freeUsedBody")}
            <div className="acts">
              <button type="button" className="btn sm primary" onClick={onAddKey}>
                <Icon name="key-round" /> {t(lang, "new.useOwnKey")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Limits({
  lang,
  chars,
  overLimit,
  slideCount,
  byok,
  provider,
}: {
  lang: Lang;
  chars: number;
  overLimit: boolean;
  slideCount: number;
  byok: boolean;
  provider: string;
}) {
  return (
    <ul className="lims">
      <li>
        <Icon name="file-text" />
        <span>
          <b style={overLimit ? { color: "var(--danger)" } : undefined}>
            {chars.toLocaleString()} / {MAX_CHARS.toLocaleString()}
          </b>{" "}
          {t(lang, "new.characters")}
        </span>
      </li>
      <li>
        <Icon name="list-ordered" />
        <span>
          <b>{slideCount}</b> {t(lang, "new.slidesIncl")}
        </span>
      </li>
      <li>
        <Icon name="presentation" />
        <span>{t(lang, "new.noImages")}</span>
      </li>
      <li>
        <Icon name="wand-sparkles" />
        <span>
          {byok ? t(lang, "new.providerRuns", { provider }) : t(lang, "new.platformRuns")}
        </span>
      </li>
    </ul>
  );
}

interface OutlineRow {
  id: string;
  item: OutlineItem;
}

type View = "input" | "job" | "outline" | "failed" | "done";

export function NewDeckPage() {
  const { user, authReady, lang, deckLang } = useSession();
  const [view, setView] = useState<View>("input");
  const [mode, setMode] = useState<"topic" | "notes">("notes");
  const [input, setInput] = useState("");
  const [audience, setAudience] = useState("");
  const [purpose, setPurpose] = useState("");
  const [slideCount, setSlideCount] = useState(8);
  const [formLang, setFormLang] = useState<Lang>(deckLang);
  const [template, setTemplate] = useState<CreateTemplateChoice>("auto");
  const [showThemeLibrary, setShowThemeLibrary] = useState(false);
  const [themeFilter, setThemeFilter] = useState<"all" | "light" | "dark">("all");
  const [layoutMode, setLayoutMode] = useState<"auto" | "manual">("auto");
  const [manualLayout, setManualLayout] = useState<SlideLayout>("bullets");
  const [source, setSource] = useState<Source>("free");
  const [usage, setUsage] = useState<AiUsage | null>(null);
  const [aiKey, setAiKey] = useState<AiKeyStatus | null>(null);
  const [deck, setDeck] = useState<DeckInfo | null>(null);
  const [job, setJob] = useState<JobInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [resumed, setResumed] = useState(false);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [outlineRows, setOutlineRows] = useState<OutlineRow[]>([]);
  const [outlineMsg, setOutlineMsg] = useState<string | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);
  const [doneWarnCount, setDoneWarnCount] = useState(0);
  const createIdem = useRef(crypto.randomUUID());
  const slidesIdem = useRef(crypto.randomUUID());
  const saveTimer = useRef<number | undefined>(undefined);
  const dirtyRef = useRef(false);
  const outlineRef = useRef<OutlineItem[]>([]);
  const syncedOutlineRef = useRef<DeckInfo["outline"]>(null);
  const saveSeqRef = useRef(0);
  const dragIdx = useRef<number | null>(null);
  const resumedDeckRef = useRef<string | null>(null);
  const deckRef = useRef<DeckInfo | null>(null);
  deckRef.current = deck;
  const outline = outlineRows.map((r) => r.item);

  const chars = countChars(input);

  const doneProbeDecks = useMemo<OverflowProbeDeck[]>(() => {
    if (view !== "done" || !deck?.content) return [];
    return [
      {
        id: deck.id,
        slides: deck.content.slides,
        template: deck.content.template ?? deck.template,
        themeTokens: deck.content.themeTokens,
      },
    ];
  }, [view, deck]);

  const onDoneProbeMeasure = useCallback(
    (byDeck: Record<string, Record<number, boolean>>) => {
      if (!deck) return;
      const map = byDeck[deck.id];
      if (!map) return;
      const count = Object.values(map).filter(Boolean).length;
      setDoneWarnCount((prev) => (prev === count ? prev : count));
    },
    [deck],
  );
  const overLimit = chars > MAX_CHARS;
  const creditStatus = usage?.creditStatus ?? "available";
  const dailyPaused =
    usage !== null && usage.dailySpent >= usage.dailyCap && creditStatus === "available";
  const selfHost = usage?.selfHost === true || usage?.freeEnabled === false;
  const creditState: "available" | "reserved" | "used" | "paused" | "selfhost" = selfHost
    ? "selfhost"
    : dailyPaused && creditStatus === "available"
      ? "paused"
      : creditStatus;
  const canFree = creditState === "available" || creditState === "reserved";
  const hasKey = aiKey?.active === true;
  const provider =
    (aiKey?.provider && PROVIDER_LABELS[aiKey.provider]) || aiKey?.provider || "OpenAI";
  const sourceOk = (source === "free" && canFree) || (source === "byok" && hasKey);

  const applyDeckAndJob = useCallback((d: DeckInfo | null, j: JobInfo | null) => {
    if (d) setDeck(d);
    if (j) setJob(j);
    if (!d) return;
    if (j && ACTIVE.includes(j.status)) {
      setView("job");
    } else if (j?.status === "failed" || j?.status === "cancelled") {
      setView("failed");
    } else if (d.status === "ready" && d.content) {
      setView("done");
    } else if (d.outline) {
      setView("outline");
    } else {
      setView("input");
    }
  }, []);

  // Initial load: usage/key defaults + resume from ?deck=<id>.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    void (async () => {
      try {
        const [u, k] = await Promise.all([apiGetUsage(), apiGetAiKey()]);
        if (cancelled) return;
        setUsage(u);
        setAiKey(k);
        const paused = u.dailySpent >= u.dailyCap && u.creditStatus === "available";
        const free =
          u.selfHost !== true &&
          u.freeEnabled !== false &&
          (u.creditStatus === "available" || u.creditStatus === "reserved") &&
          !paused;
        if (free) setSource("free");
        else if (k.active) setSource("byok");
        else setSource(null);
      } catch {
        /* offline defaults keep the form usable */
      }
      const params = new URLSearchParams(window.location.search);
      const deckId = params.get("deck");
      const wantResume = params.get("resume") === "1";
      if (deckId && resumedDeckRef.current !== deckId) {
        resumedDeckRef.current = deckId;
        try {
          const { deck: loaded } = await apiGetDeck(deckId);
          if (cancelled) return;
          setResumed(wantResume);
          setSource(loaded.source);
          applyDeckAndJob(loaded, loaded.latestJob);
        } catch {
          if (!cancelled) setFormError(jobErrorText(lang, "default"));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user, lang, applyDeckAndJob]);

  // Polling while a job is active. Refresh-safe: never creates a new job.
  const activeJobId = job?.id;
  const activeJobStatus = job?.status;
  useEffect(() => {
    if (!activeJobId || !activeJobStatus || !ACTIVE.includes(activeJobStatus)) return;
    const timer = window.setInterval(() => {
      void (async () => {
        try {
          const res = await apiGetJob(activeJobId);
          setJob(res.job);
          if (res.deck) applyDeckAndJob(res.deck, res.job);
          else if (!ACTIVE.includes(res.job.status)) applyDeckAndJob(deckRef.current, res.job);
        } catch {
          /* keep last known status; next tick retries */
        }
      })();
    }, 1800);
    return () => window.clearInterval(timer);
  }, [activeJobId, activeJobStatus, applyDeckAndJob]);

  useEffect(() => () => window.clearTimeout(saveTimer.current), []);

  // Sync outline editor when arriving at the outline step (never clobbering local edits after our own save).
  useEffect(() => {
    if (view !== "outline") {
      syncedOutlineRef.current = null;
      return;
    }
    if (!deck?.outline || deck.outline === syncedOutlineRef.current) return;
    syncedOutlineRef.current = deck.outline;
    const rows = deck.outline.slides.map((s) => ({ id: crypto.randomUUID(), item: { ...s } }));
    outlineRef.current = rows.map((r) => r.item);
    setOutlineRows(rows);
    dirtyRef.current = false;
  }, [view, deck?.outline]);

  const saveOutlineNow = useCallback(async () => {
    const currentDeck = deckRef.current;
    if (!currentDeck) return;
    window.clearTimeout(saveTimer.current);
    const slides = outlineRef.current;
    const seq = ++saveSeqRef.current;
    try {
      const { deck: saved } = await apiPatchDeck(currentDeck.id, { outline: { slides } });
      if (seq !== saveSeqRef.current) return;
      syncedOutlineRef.current = saved.outline ?? null;
      setDeck(saved);
      if (outlineRef.current === slides) {
        dirtyRef.current = false;
      }
    } catch {
      /* keep the draft local; the next edit retries the save */
    }
  }, []);

  const scheduleSave = useCallback(
    (nextRows: OutlineRow[], delayMs = 500) => {
      const slides = nextRows.map((r) => r.item);
      outlineRef.current = slides;
      setOutlineRows(nextRows);
      dirtyRef.current = true;
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => void saveOutlineNow(), delayMs);
    },
    [saveOutlineNow],
  );

  const submitCreateOutline = async () => {
    setFormError(null);
    if (chars === 0) {
      setFormError(t(lang, "new.emptyInput"));
      return;
    }
    if (overLimit) return;
    if (!sourceOk) return;
    setBusy(true);
    try {
      const res = await apiCreateDeck({
        mode,
        input,
        audience: audience.trim() || undefined,
        purpose: purpose.trim() || undefined,
        slideCount,
        deckLang: formLang,
        template,
        layoutMode,
        manualLayout: layoutMode === "manual" ? manualLayout : undefined,
        source: source === "byok" ? "byok" : "free",
        idempotencyKey: createIdem.current,
      });
      createIdem.current = crypto.randomUUID();
      slidesIdem.current = crypto.randomUUID();
      setDeck(res.deck);
      setJob(res.job);
      setView("job");
    } catch (err) {
      const code = errorCodeOf(err);
      const activeSource = source === "byok" ? "byok" : "free";
      setFormError(jobErrorText(lang, code, activeSource));
      if (code === "no_key" || (code === "config" && activeSource === "byok")) {
        setShowKeyModal(true);
      }
    } finally {
      setBusy(false);
    }
  };

  const submitSlides = async () => {
    if (!deck) return;
    setOutlineMsg(null);
    if (!sourceOk) {
      setShowKeyModal(true);
      return;
    }
    setBusy(true);
    try {
      if (dirtyRef.current) await saveOutlineNow();
      const res = await apiCreateJob(deck.id, {
        type: "slides",
        source: deck.source,
        idempotencyKey: slidesIdem.current,
      });
      slidesIdem.current = crypto.randomUUID();
      setDeck(res.deck);
      setJob(res.job);
      setView("job");
    } catch (err) {
      setOutlineMsg(jobErrorText(lang, errorCodeOf(err), deck.source));
    } finally {
      setBusy(false);
    }
  };

  const regenerateOutline = async () => {
    if (!deck) return;
    if (!hasKey) {
      setShowKeyModal(true);
      return;
    }
    setBusy(true);
    setOutlineMsg(null);
    try {
      if (dirtyRef.current) await saveOutlineNow();
      const res = await apiCreateJob(deck.id, {
        type: "outline",
        source: "byok",
        idempotencyKey: crypto.randomUUID(),
      });
      setSource("byok");
      setDeck(res.deck);
      setJob(res.job);
      setView("job");
    } catch (err) {
      setOutlineMsg(jobErrorText(lang, errorCodeOf(err), "byok"));
    } finally {
      setBusy(false);
    }
  };

  const cancelJob = async () => {
    if (!job) return;
    setBusy(true);
    try {
      const { job: cancelled } = await apiCancelJob(job.id);
      setJob(cancelled);
      if (cancelled.type === "slides" && deck?.outline) {
        setView("outline");
      } else {
        setView("failed");
      }
    } catch {
      /* polling will surface the real state */
    } finally {
      setBusy(false);
    }
  };

  const retryJob = async () => {
    if (!job) return;
    setBusy(true);
    try {
      const res = await apiRetryJob(job.id);
      setJob(res.job);
      setView("job");
    } catch (err) {
      setFormError(jobErrorText(lang, errorCodeOf(err), job.source));
      setBusy(false);
      return;
    }
    setBusy(false);
  };

  const stepNo =
    view === "input"
      ? 1
      : view === "outline" || (view === "job" && job?.type === "outline")
        ? 2
        : 3;

  if (!authReady) {
    return (
      <div className="content">
        <p className="muted">{t(lang, "common.loading")}</p>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="content">
        <h1 style={{ fontSize: 28, fontWeight: 800 }}>{t(lang, "new.title")}</h1>
        <p className="card" style={{ marginTop: 24, maxWidth: 480, padding: 20 }}>
          {t(lang, "new.signInPrompt")}{" "}
          <Link to="/auth" style={{ color: "var(--accent)", fontWeight: 700 }}>
            {t(lang, "nav.signIn")} →
          </Link>
        </p>
      </div>
    );
  }

  const authSlides: PreviewSlide[] = formLang === "id" ? AUTH_ID_SLIDES : AUTH_EN_SLIDES;
  const featuredTemplates =
    template !== "auto" && !isCoreTemplate(template)
      ? [...CORE_TEMPLATE_ORDER.slice(0, 4), template]
      : CORE_TEMPLATE_ORDER;
  const filteredLibrary = TEMPLATE_ORDER.filter((id) =>
    themeFilter === "all" ? true : getPresetTokens(id).mode === themeFilter,
  );
  const langName = formLang === "id" ? "Bahasa Indonesia" : "English";
  const outlineLangName = deck?.deckLang === "id" ? "Bahasa Indonesia" : "English";
  const n = outline.length;
  const outlineLayout = (item: OutlineItem, i: number): SlideLayout => {
    if (i === 0) return "cover";
    if (i === n - 1) return "end";
    if (item.ly) return item.ly;
    if (deck?.layoutMode === "manual") return (deck.manualLayout as SlideLayout) ?? "bullets";
    return AUTO_LY[Math.min(i, AUTO_LY.length - 1)];
  };

  return (
    <>
      <header className="topbar">
        <Link className="btn icon ghost" to="/dashboard" aria-label={t(lang, "job.backToDecks")}>
          <Icon name="arrow-left" />
        </Link>
        <h1>{t(lang, "new.title")}</h1>
        <Steps lang={lang} step={stepNo} />
        <div className="tb-r">
          {deck && view !== "input" ? (
            <span className="badge ok">
              <Icon name="circle-check" /> {t(lang, "new.draftSaved")}
            </span>
          ) : null}
        </div>
      </header>

      <div className="content wide">
        <div aria-live="polite">
          {view === "input" && (
            <div className="nf">
              <div className="nf-main">
                <section className="card sect">
                  <h2>
                    <span className="num">1</span>
                    {t(lang, "new.whatAbout")}
                    <span className="seg sm" style={{ marginLeft: "auto" }}>
                      <button
                        type="button"
                        aria-pressed={mode === "topic"}
                        className={mode === "topic" ? "on" : ""}
                        onClick={() => setMode("topic")}
                      >
                        <Icon name="type" size="sm" /> {t(lang, "new.modeTopic")}
                      </button>
                      <button
                        type="button"
                        aria-pressed={mode === "notes"}
                        className={mode === "notes" ? "on" : ""}
                        onClick={() => setMode("notes")}
                      >
                        <Icon name="notebook-pen" size="sm" /> {t(lang, "new.modeNotes")}
                      </button>
                    </span>
                  </h2>
                  {mode === "notes" ? (
                    <div className="fld">
                      <label className="label" htmlFor="deck-input">
                        {t(lang, "new.notesLabel")}
                        <span className={`cnt${overLimit ? " over" : ""}`}>
                          {chars.toLocaleString()} / {MAX_CHARS.toLocaleString()}
                        </span>
                      </label>
                      <textarea
                        id="deck-input"
                        className={`textarea mono${overLimit ? " err" : ""}`}
                        rows={9}
                        style={{ fontSize: 13 }}
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        placeholder={t(lang, "new.notesPlaceholder")}
                      />
                      {overLimit ? (
                        <span className="ferr">
                          <Icon name="circle-alert" size="sm" />
                          {t(lang, "new.overLimit")}
                        </span>
                      ) : formError ? (
                        <span className="ferr">
                          <Icon name="circle-alert" size="sm" />
                          {formError}
                        </span>
                      ) : (
                        <span className="hint">{t(lang, "new.notesSafe")}</span>
                      )}
                    </div>
                  ) : (
                    <div className="fld">
                      <label className="label" htmlFor="deck-input">
                        {t(lang, "new.topicLabel")}
                        <span className="cnt">
                          {chars.toLocaleString()} / {MAX_CHARS.toLocaleString()}
                        </span>
                      </label>
                      <input
                        id="deck-input"
                        className="input"
                        value={input}
                        onChange={(e) => setInput(e.target.value)}
                        placeholder={t(lang, "new.topicPlaceholder")}
                      />
                      {formError ? (
                        <span className="ferr">
                          <Icon name="circle-alert" size="sm" />
                          {formError}
                        </span>
                      ) : (
                        <span className="hint">{t(lang, "new.topicHint")}</span>
                      )}
                    </div>
                  )}
                  <p className="tiny muted">
                    <Icon name="info" size="sm" /> {t(lang, "new.fileNote")}
                  </p>
                </section>

                <section className="card sect">
                  <h2>
                    <span className="num">2</span>
                    {t(lang, "new.audienceGoal")}
                  </h2>
                  <div className="row2">
                    <div className="fld">
                      <label className="label" htmlFor="aud">
                        {t(lang, "new.audience")}
                      </label>
                      <input
                        id="aud"
                        className="input"
                        value={audience}
                        onChange={(e) => setAudience(e.target.value)}
                        placeholder={t(lang, "new.audiencePlaceholder")}
                      />
                      <div className="chips">
                        {(
                          ["new.audBeginners", "new.audStudents", "new.audTeam"] as StringKey[]
                        ).map((k) => (
                          <button
                            key={k}
                            type="button"
                            className="chip"
                            onClick={() => setAudience(t(lang, k))}
                          >
                            {t(lang, k)}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="fld">
                      <label className="label" htmlFor="goal">
                        {t(lang, "new.goal")}
                      </label>
                      <input
                        id="goal"
                        className="input"
                        value={purpose}
                        onChange={(e) => setPurpose(e.target.value)}
                        placeholder={t(lang, "new.goalPlaceholder")}
                      />
                      <div className="chips">
                        {(["new.goalBasics", "new.goalTeach", "new.goalCode"] as StringKey[]).map(
                          (k) => (
                            <button
                              key={k}
                              type="button"
                              className="chip"
                              onClick={() => setPurpose(t(lang, k))}
                            >
                              {t(lang, k)}
                            </button>
                          ),
                        )}
                      </div>
                    </div>
                  </div>
                </section>

                <section className="card sect">
                  <h2>
                    <span className="num">3</span>
                    {t(lang, "new.format")}
                  </h2>
                  <div className="row2">
                    <div className="fld">
                      <span className="label">{t(lang, "new.slideCount")}</span>
                      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                        <span className="stepper">
                          <button
                            type="button"
                            aria-label={t(lang, "new.fewer")}
                            onClick={() => setSlideCount((v) => Math.max(5, v - 1))}
                          >
                            −
                          </button>
                          <output>{slideCount}</output>
                          <button
                            type="button"
                            aria-label={t(lang, "new.more")}
                            onClick={() => setSlideCount((v) => Math.min(10, v + 1))}
                          >
                            +
                          </button>
                        </span>
                        <span className="hint">{t(lang, "new.slideCountHint")}</span>
                      </div>
                    </div>
                    <div className="fld">
                      <span className="label">
                        <Icon name="presentation" /> {t(lang, "lang.deck")}
                      </span>
                      <div className="seg">
                        <button
                          type="button"
                          className={formLang === "en" ? "on" : ""}
                          aria-pressed={formLang === "en"}
                          onClick={() => setFormLang("en")}
                        >
                          English
                        </button>
                        <button
                          type="button"
                          className={formLang === "id" ? "on" : ""}
                          aria-pressed={formLang === "id"}
                          onClick={() => setFormLang("id")}
                        >
                          Bahasa Indonesia
                        </button>
                      </div>
                      <span className="hint">
                        {formLang === lang
                          ? t(lang, "new.deckLangHint")
                          : t(lang, "outline.slidesIn", { lang: langName })}
                      </span>
                    </div>
                  </div>

                  <div className="fld">
                    <div className="tpl-head">
                      <span className="label">
                        <Icon name="layout-template" /> {t(lang, "new.template")}
                        <span className="opt">{t(lang, "new.templateHint")}</span>
                      </span>
                      <button
                        type="button"
                        className="btn sm ghost"
                        onClick={() => setShowThemeLibrary(true)}
                      >
                        <Icon name="library" size="sm" />
                        {t(lang, "new.themeLibrary", { n: TEMPLATE_ORDER.length })}
                      </button>
                    </div>
                    <div className="tpls">
                      <button
                        type="button"
                        className="tpl tpl-auto"
                        aria-pressed={template === "auto"}
                        onClick={() => setTemplate("auto")}
                      >
                        <div className="tpl-auto-card">
                          <Icon name="sparkles" size="lg" />
                          <span className="tpl-auto-dots" aria-hidden="true">
                            <i style={{ background: "#38BDF8" }} />
                            <i style={{ background: "#FDE68A" }} />
                            <i style={{ background: "#4ADE80" }} />
                            <i style={{ background: "#F472B6" }} />
                          </span>
                        </div>
                        <b>{t(lang, "new.themeAuto")}</b>
                        <small>{t(lang, "new.themeAutoSub")}</small>
                      </button>
                      {featuredTemplates.map((id) => (
                        <button
                          key={id}
                          type="button"
                          className="tpl"
                          aria-pressed={template === id}
                          onClick={() => setTemplate(id)}
                        >
                          <SlidePreview
                            slide={authSlides[TEMPLATE_THUMB[id] ?? 0] ?? authSlides[0]}
                            theme={id}
                            n={2}
                            total={8}
                            frame
                          />
                          <b>{TEMPLATE_NAMES[id][lang]}</b>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="fld layf">
                    <span className="label">
                      <Icon name="layout-grid" /> {t(lang, "new.layoutTitle")}
                    </span>
                    <div className="layopts">
                      <button
                        type="button"
                        className={`layo${layoutMode === "auto" ? " on" : ""}`}
                        aria-pressed={layoutMode === "auto"}
                        onClick={() => setLayoutMode("auto")}
                      >
                        <span className="ri" aria-hidden="true" />
                        <span>
                          <b>
                            {t(lang, "new.layoutAuto")}{" "}
                            <span className="badge accent">{t(lang, "new.layoutAutoBadge")}</span>
                          </b>
                          <small>{t(lang, "new.layoutAutoBody")}</small>
                        </span>
                      </button>
                      <div className={`layo layo-wrap${layoutMode === "manual" ? " on" : ""}`}>
                        <button
                          type="button"
                          className="layo-btn"
                          aria-pressed={layoutMode === "manual"}
                          onClick={() => setLayoutMode("manual")}
                        >
                          <span className="ri" aria-hidden="true" />
                          <span>
                            <b>{t(lang, "new.layoutManual")}</b>
                            <small>{t(lang, "new.layoutManualBody")}</small>
                          </span>
                        </button>
                        {layoutMode === "manual" ? (
                          <select
                            className="select sm layo-sel"
                            aria-label={t(lang, "new.layoutTitle")}
                            value={manualLayout}
                            onChange={(e) => setManualLayout(e.target.value as SlideLayout)}
                          >
                            {MIDDLE_LAYOUTS.map((l) => (
                              <option key={l} value={l}>
                                {t(lang, `layout.${l}` as StringKey)}
                              </option>
                            ))}
                          </select>
                        ) : null}
                      </div>
                    </div>
                  </div>
                </section>
              </div>

              <aside className="sumc">
                <div className="card">
                  <SourceBox
                    lang={lang}
                    source={source}
                    setSource={setSource}
                    creditState={creditState}
                    hasKey={hasKey}
                    provider={provider}
                    onAddKey={() => setShowKeyModal(true)}
                  />
                  <div style={{ height: 1, background: "var(--line)" }} />
                  <h3>{t(lang, "new.beforeGenerate")}</h3>
                  <Limits
                    lang={lang}
                    chars={chars}
                    overLimit={overLimit}
                    slideCount={slideCount}
                    byok={source === "byok"}
                    provider={provider}
                  />
                  {source === "byok" ? (
                    <div className="note">
                      <Icon name="info" />
                      <div>
                        {t(lang, "new.billedBy", { provider })} {t(lang, "new.aiUsageNote")}{" "}
                        <a
                          className="lnk"
                          href="/settings?tab=provider"
                          style={{ color: "var(--accent)", fontWeight: 700 }}
                        >
                          {t(lang, "new.officialPricing")} <Icon name="external-link" size="sm" />
                        </a>
                      </div>
                    </div>
                  ) : (
                    <div className="note">
                      <Icon name="shield-check" />
                      <div>{t(lang, "new.failSafe")}</div>
                    </div>
                  )}
                  <p className="tiny muted">{t(lang, "new.inputNote")}</p>
                  <button
                    type="button"
                    className="btn primary lg"
                    disabled={busy || overLimit || !sourceOk}
                    onClick={() => void submitCreateOutline()}
                  >
                    <Icon name="wand-sparkles" /> {t(lang, "new.createOutline")}
                  </button>
                </div>
              </aside>
            </div>
          )}

          {view === "job" && job && (
            <div className="job">
              <section className="card jcard">
                <div className="genhero">
                  <div className="orb">
                    <span />
                    <span />
                    <span />
                  </div>
                  <div>
                    <span className="tiny muted mono">
                      job · {job.type} · {(deck?.deckLang ?? formLang).toUpperCase()}
                    </span>
                    <h2>{jobStatusText(lang, job.status)}…</h2>
                    <p className="small muted">
                      {job.type === "outline"
                        ? t(lang, "job.outlineBody")
                        : t(lang, "job.slidesBody")}
                    </p>
                  </div>
                </div>
                <div
                  className="bar shine"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={jobProgress(job)}
                >
                  <i style={{ "--p": `${jobProgress(job)}%` } as React.CSSProperties} />
                </div>
                <ul className="jst">
                  {jobSteps(lang, job.type).map((s, i) => {
                    const cur = jobStepIndex(job);
                    const state = i < cur ? "done" : i === cur ? "on" : "";
                    return (
                      <li key={s.key} className={state}>
                        <span className="ji">
                          {state === "done" ? (
                            <Icon name="check" size="sm" />
                          ) : state === "on" ? (
                            <Icon name="loader-circle" size="sm" className="spin" />
                          ) : (
                            <Icon name={s.icon} size="sm" />
                          )}
                        </span>
                        {s.label}
                        <span className="tm">{state === "done" ? "✓" : ""}</span>
                      </li>
                    );
                  })}
                </ul>
                <div className="note">
                  <Icon name={job.source === "free" ? "hourglass" : "key-round"} />
                  <div>
                    {job.source === "free"
                      ? t(lang, "job.freeReservedNote")
                      : t(lang, "job.byokNote")}
                  </div>
                </div>
                <p className="tiny muted">
                  <Icon name="refresh-cw" size="sm" /> {t(lang, "job.refreshNote")}
                </p>
                <div style={{ display: "flex", gap: 10 }}>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={() => void cancelJob()}
                  >
                    <Icon name="x" /> {t(lang, "job.cancelShort")}
                  </button>
                </div>
              </section>
              <section>
                {job.type === "outline" ? (
                  <ol className="olist skel-olist" aria-hidden="true">
                    {SKELETON_KEYS.slice(0, deck?.slideCount ?? slideCount).map((k, idx) => (
                      <li
                        key={k}
                        className="oli skel-oli"
                        style={{ "--td": `${idx * 0.04}s` } as React.CSSProperties}
                      >
                        <span className="n">{String(idx + 1).padStart(2, "0")}</span>
                        <div className="skel-lines">
                          <span className="sk skel-t" />
                          <span className="sk skel-p" />
                          <span className="sk skel-c" />
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : (
                  <div className="gthumbs">
                    {SKELETON_KEYS.slice(0, deck?.slideCount ?? slideCount).map((k) => (
                      <div key={k} className="slot sk" />
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {view === "outline" && deck && (
            <div className="ol-wrap">
              <div>
                <div className="olhd">
                  <h2>{t(lang, "outline.title")}</h2>
                  <span className="badge lang">{deck.deckLang.toUpperCase()}</span>
                  <span className="badge">
                    <Icon name="layout-template" size="sm" />
                    {templateDisplayName(deck.template, lang)}
                  </span>
                  <span className={`badge${deck.layoutMode === "auto" ? " accent" : ""}`}>
                    <Icon name="layout-grid" size="sm" />
                    {deck.layoutMode === "auto"
                      ? t(lang, "new.autoLayout")
                      : t(lang, `layout.${deck.manualLayout ?? "bullets"}` as StringKey)}
                  </span>
                  <span className="badge accent">{t(lang, "dashboard.slidesCount", { n })}</span>
                </div>
                {resumed ? (
                  <div className="note info" style={{ marginBottom: 14 }}>
                    <Icon name="rotate-ccw" />
                    <div>{t(lang, "outline.welcomeBack")}</div>
                  </div>
                ) : null}
                <ol className="olist">
                  {outlineRows.map((row, i) => {
                    const item = row.item;
                    const isCover = i === 0;
                    const isEnd = i === n - 1;
                    const layout = outlineLayout(item, i);
                    return (
                      <li
                        key={row.id}
                        className={`oli${dragOverIdx === i ? " over" : ""}`}
                        style={{ "--td": `${i * 0.05}s` } as React.CSSProperties}
                        draggable
                        onDragStart={(e) => {
                          const target = e.target as HTMLElement | null;
                          if (target?.closest("input, select, textarea")) {
                            e.preventDefault();
                            return;
                          }
                          dragIdx.current = i;
                          e.dataTransfer.effectAllowed = "move";
                          e.dataTransfer.setData("text/plain", String(i));
                          e.currentTarget.classList.add("drag");
                        }}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.dataTransfer.dropEffect = "move";
                          if (dragOverIdx !== i) setDragOverIdx(i);
                        }}
                        onDragLeave={(e) => {
                          if (
                            !e.currentTarget.contains(e.relatedTarget as Node | null) &&
                            dragOverIdx === i
                          ) {
                            setDragOverIdx(null);
                          }
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          const raw = e.dataTransfer.getData("text/plain");
                          const parsed = raw ? Number.parseInt(raw, 10) : Number.NaN;
                          const from =
                            dragIdx.current ?? (Number.isInteger(parsed) ? parsed : null);
                          dragIdx.current = null;
                          setDragOverIdx(null);
                          if (from === null || from === i || from < 0 || from >= outlineRows.length)
                            return;
                          const next = [...outlineRows];
                          const [moved] = next.splice(from, 1);
                          if (moved) next.splice(i, 0, moved);
                          scheduleSave(next, 150);
                        }}
                        onDragEnd={(e) => {
                          dragIdx.current = null;
                          setDragOverIdx(null);
                          e.currentTarget.classList.remove("drag");
                        }}
                      >
                        <button
                          type="button"
                          className="gr"
                          aria-label={t(lang, "outline.drag")}
                          tabIndex={-1}
                        >
                          <Icon name="grip-vertical" />
                        </button>
                        <span className="n">{String(i + 1).padStart(2, "0")}</span>
                        <div className="f">
                          <input
                            className="ti"
                            value={item.t}
                            aria-label={t(lang, "outline.slideTitle")}
                            onChange={(e) => {
                              const next = outlineRows.map((x, xi) =>
                                xi === i ? { ...x, item: { ...x.item, t: e.target.value } } : x,
                              );
                              scheduleSave(next);
                            }}
                          />
                          <input
                            className="go"
                            value={item.purpose ?? ""}
                            aria-label={t(lang, "outline.slideGoal")}
                            onChange={(e) => {
                              const next = outlineRows.map((x, xi) =>
                                xi === i
                                  ? { ...x, item: { ...x.item, purpose: e.target.value } }
                                  : x,
                              );
                              scheduleSave(next);
                            }}
                          />
                          <span className="olay">
                            <span className={`lchip${deck.layoutMode === "auto" ? " auto" : ""}`}>
                              <Icon name={LAYOUT_ICON[layout]} size="sm" />
                              {t(lang, `layout.${layout}` as StringKey)}
                              {deck.layoutMode === "auto" && !item.ly ? (
                                <span className="ab">{t(lang, "new.autoTag")}</span>
                              ) : null}
                            </span>
                            {!isCover && !isEnd ? (
                              <select
                                className="lsel"
                                aria-label={t(lang, "outline.changeLayout", { n: i + 1 })}
                                value={item.ly ?? "auto"}
                                onChange={(e) => {
                                  const v = e.target.value;
                                  const next = outlineRows.map((x, xi) =>
                                    xi === i
                                      ? {
                                          ...x,
                                          item: {
                                            ...x.item,
                                            ly: v === "auto" ? undefined : (v as SlideLayout),
                                          },
                                        }
                                      : x,
                                  );
                                  scheduleSave(next, 150);
                                }}
                              >
                                <option value="auto">
                                  {deck.layoutMode === "auto"
                                    ? t(lang, "outline.autoChoice")
                                    : t(lang, "outline.useDeckSetting")}
                                </option>
                                {MIDDLE_LAYOUTS.map((l) => (
                                  <option key={l} value={l}>
                                    {t(lang, `layout.${l}` as StringKey)}
                                  </option>
                                ))}
                              </select>
                            ) : null}
                          </span>
                        </div>
                        <div className="acts">
                          <button
                            type="button"
                            className="btn icon sm ghost"
                            aria-label={t(lang, "outline.moveUp")}
                            disabled={i === 0}
                            onClick={() => {
                              if (i === 0) return;
                              const next = [...outlineRows];
                              [next[i - 1], next[i]] = [next[i], next[i - 1]];
                              scheduleSave(next, 150);
                            }}
                          >
                            <Icon name="arrow-up" size="sm" />
                          </button>
                          <button
                            type="button"
                            className="btn icon sm ghost"
                            aria-label={t(lang, "outline.moveDown")}
                            disabled={i === n - 1}
                            onClick={() => {
                              if (i === n - 1) return;
                              const next = [...outlineRows];
                              [next[i + 1], next[i]] = [next[i], next[i + 1]];
                              scheduleSave(next, 150);
                            }}
                          >
                            <Icon name="arrow-down" size="sm" />
                          </button>
                          <button
                            type="button"
                            className="btn icon sm ghost"
                            aria-label={t(lang, "outline.remove")}
                            disabled={n <= 5}
                            onClick={() => {
                              if (n <= 5) {
                                setOutlineMsg(t(lang, "outline.minSlides"));
                                return;
                              }
                              scheduleSave(
                                outlineRows.filter((_, xi) => xi !== i),
                                150,
                              );
                              setOutlineMsg(t(lang, "outline.removed"));
                            }}
                          >
                            <Icon name="trash-2" size="sm" />
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ol>
                <div style={{ display: "flex", gap: 10, marginTop: 12, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn"
                    disabled={n >= 10}
                    onClick={() => {
                      if (n >= 10) {
                        setOutlineMsg(t(lang, "outline.maxSlides"));
                        return;
                      }
                      const fresh: OutlineItem = {
                        t: deck.deckLang === "id" ? "Slide baru" : "New slide",
                        purpose:
                          deck.deckLang === "id"
                            ? "Tulis tujuan slide ini."
                            : "Describe what this slide is for.",
                      };
                      const next = [
                        ...outlineRows,
                        {
                          id: crypto.randomUUID(),
                          item: fresh,
                        },
                      ];
                      scheduleSave(next, 150);
                      setOutlineMsg(null);
                    }}
                  >
                    <Icon name="plus" /> {t(lang, "outline.addSlide")}
                  </button>
                  <span className="hint" style={{ alignSelf: "center" }}>
                    {n >= 10
                      ? t(lang, "outline.maxSlides")
                      : t(lang, "new.addSlideHint", { n: n + 1 })}
                  </span>
                </div>
                {outlineMsg ? (
                  <p className="tiny muted" style={{ marginTop: 8 }}>
                    {outlineMsg}
                  </p>
                ) : null}
              </div>

              <aside className="sumc">
                <div className="card">
                  <h3>{t(lang, "outline.editFreeTitle")}</h3>
                  <ul className="lims">
                    <li>
                      <Icon name="check" />
                      <span>{t(lang, "outline.editFreeBody")}</span>
                    </li>
                    <li>
                      <Icon name="save" />
                      <span>{t(lang, "outline.savedDraft")}</span>
                    </li>
                    <li>
                      <Icon name="languages" />
                      <span>{t(lang, "outline.slidesIn", { lang: outlineLangName })}</span>
                    </li>
                  </ul>
                  <button
                    type="button"
                    className="btn"
                    disabled={busy}
                    onClick={() => void regenerateOutline()}
                  >
                    <Icon name="refresh-cw" /> {t(lang, "outline.newWithAi")}
                  </button>
                  <p className="tiny muted" style={{ marginTop: -6 }}>
                    {t(lang, "new.newOutlineNote")}
                  </p>
                  <div style={{ height: 1, background: "var(--line)" }} />
                  <SourceBox
                    lang={lang}
                    source={source}
                    setSource={setSource}
                    creditState={creditState}
                    hasKey={hasKey}
                    provider={provider}
                    onAddKey={() => setShowKeyModal(true)}
                  />
                  <button
                    type="button"
                    className="btn primary lg"
                    disabled={busy || n < 5 || outline.some((s) => !s.t.trim()) || !sourceOk}
                    onClick={() => void submitSlides()}
                  >
                    <Icon name="wand-sparkles" /> {t(lang, "outline.createSlides")}
                  </button>
                </div>
              </aside>
            </div>
          )}

          {view === "failed" && job && (
            <div className="job">
              <section className="card jcard">
                <div className="genhero">
                  <div className="orb err">
                    <span />
                    <span />
                    <span />
                    <Icon name="x" />
                  </div>
                  <div>
                    <h2>
                      {job.source === "free"
                        ? `${t(lang, "job.errTitle")} ${t(lang, "job.errFreeNote")}`
                        : t(lang, "job.errTitle")}
                    </h2>
                  </div>
                </div>
                <div className="note err">
                  <Icon name="circle-alert" />
                  <div>
                    <b>{t(lang, "job.whatHappened")}:</b>{" "}
                    {jobErrorText(lang, job.errorCode, job.source)}
                  </div>
                </div>
                <ul className="lims">
                  <li>
                    <Icon name="save" />
                    <span>{t(lang, "job.inputSaved")}</span>
                  </li>
                  <li>
                    <Icon name="rotate-ccw" />
                    <span>{t(lang, "job.retrySame")}</span>
                  </li>
                  <li>
                    <Icon name="trash-2" />
                    <span>{t(lang, "job.tempCleanup")}</span>
                  </li>
                </ul>
                {formError ? (
                  <div className="note err" role="alert">
                    <Icon name="circle-alert" />
                    <div>{formError}</div>
                  </div>
                ) : null}
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    className="btn primary"
                    disabled={busy}
                    onClick={() => void retryJob()}
                  >
                    <Icon name="rotate-ccw" /> {t(lang, "job.retry")}
                  </button>
                  {deck?.outline ? (
                    <button type="button" className="btn" onClick={() => setView("outline")}>
                      <Icon name="pencil" /> {t(lang, "job.editOutline")}
                    </button>
                  ) : null}
                  <Link className="btn ghost" to="/dashboard">
                    {t(lang, "job.backToDecks")}
                  </Link>
                </div>
              </section>
              <section className="card jcard">
                <h3 style={{ fontSize: 15 }}>{t(lang, "job.ownKeyTitle")}</h3>
                <p className="small muted">{t(lang, "job.ownKeyBody")}</p>
                {(
                  [
                    ["err", "octagon-x", "provider.eRejectedT", "provider.eRejectedB"],
                    ["warn", "circle-slash", "provider.eBillingT", "provider.eBillingB"],
                    ["warn", "ban", "provider.eModelT", "provider.eModelB"],
                    ["warn", "gauge", "provider.eRateT", "provider.eRateB"],
                    ["warn", "timer-off", "provider.eTimeoutT", "provider.eTimeoutB"],
                    ["err", "file-text", "provider.eInvalidT", "provider.eInvalidB"],
                  ] as [string, IconName, StringKey, StringKey][]
                ).map(([cls, icon, titleKey, bodyKey]) => (
                  <div key={titleKey} className={`note ${cls}`}>
                    <Icon name={icon} />
                    <div>
                      <b>{t(lang, titleKey)}</b> {t(lang, bodyKey)}
                    </div>
                  </div>
                ))}
              </section>
            </div>
          )}

          {view === "done" && deck?.content && (
            <div className="job">
              <section className="card jcard">
                <div className="genhero">
                  <div className="orb ok">
                    <span />
                    <span />
                    <span />
                    <Icon name="check" />
                  </div>
                  <div>
                    <h2>{t(lang, "deck.readyTitle")}</h2>
                    <p className="small muted">
                      {deck.content.slides.length} {t(lang, "new.stepSlides").toLowerCase()} ·{" "}
                      {outlineLangName} · {templateDisplayName(deck.template, lang)}
                    </p>
                  </div>
                </div>
                {deck.source === "free" ? (
                  <div className="note">
                    <Icon name="sparkles" />
                    <div>{t(lang, "deck.nowUsed")}</div>
                  </div>
                ) : null}
                {doneWarnCount > 0 ? (
                  <div className="note warn">
                    <Icon name="triangle-alert" />
                    <div>{t(lang, "deck.doneWarn", { n: doneWarnCount })}</div>
                  </div>
                ) : null}
                <div className="note info">
                  <Icon name="scan-text" />
                  <div>{t(lang, "deck.doneReview")}</div>
                </div>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <Link className="btn primary lg" to="/deck/$id" params={{ id: deck.id }}>
                    <Icon name="square-pen" /> {t(lang, "dashboard.openEditor")}
                  </Link>
                  <a className="btn lg" href={`/present/${deck.id}`}>
                    <Icon name="monitor-play" /> {t(lang, "deck.present")}
                  </a>
                </div>
              </section>
              <section>
                <div className="gthumbs">
                  {deck.content.slides.map((s, i) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: static slide order from the server
                    <div key={`${s.ly}-${i}`} className="slot">
                      <SlidePreview
                        slide={s}
                        theme={deck.content?.template ?? deck.template}
                        themeTokens={deck.content?.themeTokens}
                        n={i + 1}
                        total={deck.content?.slides.length ?? 0}
                        frame
                        style={{ animationDelay: `${i * 0.07}s` }}
                      />
                    </div>
                  ))}
                </div>
              </section>
            </div>
          )}
        </div>
      </div>

      {showThemeLibrary ? (
        <Modal
          wide
          showClose
          onClose={() => setShowThemeLibrary(false)}
          icon="library"
          title={t(lang, "new.themeLibraryTitle", { n: TEMPLATE_ORDER.length })}
          subtitle={t(lang, "new.themeLibrarySub")}
        >
          <div className="tpl-lib-filters">
            {(
              [
                ["all", t(lang, "new.themeFilterAll")],
                ["light", t(lang, "new.themeFilterLight")],
                ["dark", t(lang, "new.themeFilterDark")],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`btn sm${themeFilter === key ? " primary" : ""}`}
                onClick={() => setThemeFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="tpl-lib-grid">
            {filteredLibrary.map((id) => (
              <button
                key={id}
                type="button"
                className="tpl"
                aria-pressed={template === id}
                onClick={() => {
                  setTemplate(id);
                  setShowThemeLibrary(false);
                }}
              >
                <SlidePreview
                  slide={authSlides[TEMPLATE_THUMB[id] ?? 1] ?? authSlides[0]}
                  theme={id}
                  n={2}
                  total={8}
                  frame
                />
                <b>{TEMPLATE_NAMES[id][lang]}</b>
                <small>{TEMPLATE_DESC[id][lang]}</small>
              </button>
            ))}
          </div>
        </Modal>
      ) : null}

      {showKeyModal ? (
        <Modal
          onClose={() => setShowKeyModal(false)}
          icon="key-round"
          title={t(lang, "new.addKey")}
          subtitle={t(lang, "new.keyModalBody")}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setShowKeyModal(false)}>
                {t(lang, "new.notNow")}
              </button>
              <Link className="btn primary" to="/settings" search={{ tab: "provider" }}>
                {t(lang, "new.openProvider")} <Icon name="arrow-right" />
              </Link>
            </>
          }
        />
      ) : null}

      <DeckOverflowProbe decks={doneProbeDecks} onMeasure={onDoneProbeMeasure} />
    </>
  );
}

function jobStatusText(lang: Lang, status: string): string {
  const map: Record<string, StringKey> = {
    queued: "job.queued",
    outlining: "job.outlining",
    writing: "job.writing",
    validating: "job.validating",
  };
  return t(lang, map[status] ?? "job.queued");
}

function jobSteps(lang: Lang, type: string): { key: string; label: string; icon: IconName }[] {
  if (type === "outline") {
    return [
      { key: "queued", label: t(lang, "job.queued"), icon: "clock" },
      { key: "outlining", label: t(lang, "job.outlining"), icon: "list-ordered" },
    ];
  }
  return [
    { key: "queued", label: t(lang, "job.queued"), icon: "clock" },
    { key: "writing", label: t(lang, "job.writing"), icon: "file-text" },
    { key: "validating", label: t(lang, "job.validating"), icon: "shield-check" },
    { key: "preparing", label: t(lang, "job.preparing"), icon: "presentation" },
  ];
}

function jobStepIndex(job: JobInfo): number {
  if (job.type === "outline") {
    return job.status === "outlining" ? 1 : 0;
  }
  if (job.status === "writing") return 1;
  if (job.status === "validating") return 3;
  return 0;
}

function jobProgress(job: JobInfo): number {
  const total = job.type === "outline" ? 2 : 4;
  return Math.round(((jobStepIndex(job) + 0.5) / total) * 100);
}
