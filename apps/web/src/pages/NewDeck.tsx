import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Clock,
  FileText,
  GripVertical,
  KeyRound,
  ListOrdered,
  Loader2,
  Plus,
  Presentation,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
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
import { SlidePreview } from "../components/SlidePreview.tsx";
import { SHOWCASE, TEMPLATE_NAMES, TEMPLATE_ORDER } from "../examples.ts";
import { type Lang, STRINGS, type StringKey, t } from "../i18n.ts";
import { useSession } from "../session.tsx";

const MAX_CHARS = 12_000;
const MIDDLE_LAYOUTS: SlideLayout[] = ["bullets", "two", "code", "diagram", "quote"];
const ACTIVE = ["queued", "outlining", "writing", "validating"];

function countChars(s: string): number {
  return Array.from(s).length;
}

function errorCodeOf(err: unknown): string {
  if (err && typeof err === "object" && "code" in err && typeof err.code === "string") {
    return err.code;
  }
  return "default";
}

export function jobErrorText(lang: Lang, code: string | null): string {
  if (!code) return t(lang, "job.err.default");
  const providerKeys = [
    "rejected",
    "billing",
    "model",
    "rate",
    "timeout",
    "expired",
    "invalid",
    "config",
  ];
  if (providerKeys.includes(code)) {
    return t(lang, `provider.err.${code}` as StringKey);
  }
  const key = `job.err.${code}` as StringKey;
  if (key in STRINGS.en) return t(lang, key);
  return t(lang, "job.err.default");
}

function StepDots({ lang, step }: { lang: Lang; step: number }) {
  const labels = [t(lang, "new.stepInput"), t(lang, "new.stepOutline"), t(lang, "new.stepSlides")];
  return (
    <div className="stepdots">
      {labels.map((label, i) => (
        <span key={label} className="contents">
          {i > 0 ? <span className="step-sep" aria-hidden="true" /> : null}
          <span className={`stepdot ${i + 1 === step ? "on" : i + 1 < step ? "done" : ""}`}>
            <span className="n">{i + 1 < step ? <Check size={14} /> : i + 1}</span>
            <span>{label}</span>
          </span>
        </span>
      ))}
    </div>
  );
}

type View = "input" | "job" | "outline" | "failed" | "done";

export function NewDeckPage() {
  const { user, lang, deckLang } = useSession();
  const [view, setView] = useState<View>("input");
  const [mode, setMode] = useState<"topic" | "notes">("topic");
  const [input, setInput] = useState("");
  const [audience, setAudience] = useState("");
  const [purpose, setPurpose] = useState("");
  const [slideCount, setSlideCount] = useState(8);
  const [formLang, setFormLang] = useState<Lang>(deckLang);
  const [template, setTemplate] = useState<DeckInfo["template"]>("minimal");
  const [layoutMode, setLayoutMode] = useState<"auto" | "manual">("auto");
  const [manualLayout, setManualLayout] = useState<SlideLayout>("bullets");
  const [source, setSource] = useState<"free" | "byok">("free");
  const [usage, setUsage] = useState<AiUsage | null>(null);
  const [aiKey, setAiKey] = useState<AiKeyStatus | null>(null);
  const [deck, setDeck] = useState<DeckInfo | null>(null);
  const [job, setJob] = useState<JobInfo | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [resumed, setResumed] = useState(false);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [outline, setOutline] = useState<OutlineItem[]>([]);
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [outlineMsg, setOutlineMsg] = useState<string | null>(null);
  const createIdem = useRef(crypto.randomUUID());
  const slidesIdem = useRef(crypto.randomUUID());
  const saveTimer = useRef<number | undefined>(undefined);
  const dirtyRef = useRef(false);
  const dragIdx = useRef<number | null>(null);
  const resumedDeckRef = useRef<string | null>(null);
  const deckRef = useRef<DeckInfo | null>(null);
  deckRef.current = deck;

  const chars = countChars(input);
  const overLimit = chars > MAX_CHARS;
  const creditStatus = usage?.creditStatus ?? "available";
  const dailyPaused =
    usage !== null && usage.dailySpent >= usage.dailyCap && creditStatus === "available";
  const selfHost = usage?.selfHost === true || usage?.freeEnabled === false;
  const canFree = !selfHost && (creditStatus === "available" || creditStatus === "reserved");
  const hasKey = aiKey?.active === true;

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
        if (u.selfHost === true || u.freeEnabled === false) {
          setSource("byok");
        } else if (u.creditStatus !== "available" && u.creditStatus !== "reserved" && k.active) {
          setSource("byok");
        }
      } catch {
        /* offline defaults keep the form usable */
      }
      const deckId = new URLSearchParams(window.location.search).get("deck");
      if (deckId && resumedDeckRef.current !== deckId) {
        resumedDeckRef.current = deckId;
        try {
          const { deck: loaded } = await apiGetDeck(deckId);
          if (cancelled) return;
          setResumed(true);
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

  // Sync outline editor when arriving at the outline step.
  useEffect(() => {
    if (view === "outline" && deck?.outline) {
      setOutline(deck.outline.slides.map((s) => ({ ...s })));
      dirtyRef.current = false;
      setSaveState("idle");
    }
  }, [view, deck?.outline]);

  const saveOutlineNow = useCallback(async () => {
    if (!deck) return;
    window.clearTimeout(saveTimer.current);
    setSaveState("saving");
    try {
      const { deck: saved } = await apiPatchDeck(deck.id, { outline: { slides: outline } });
      setDeck(saved);
      dirtyRef.current = false;
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  }, [deck, outline]);

  const scheduleSave = useCallback(
    (next: OutlineItem[]) => {
      setOutline(next);
      dirtyRef.current = true;
      setSaveState("saving");
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => void saveOutlineNow(), 700);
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
        source,
        idempotencyKey: createIdem.current,
      });
      createIdem.current = crypto.randomUUID();
      slidesIdem.current = crypto.randomUUID();
      setDeck(res.deck);
      setJob(res.job);
      setView("job");
    } catch (err) {
      const code = errorCodeOf(err);
      setFormError(jobErrorText(lang, code));
      if (code === "no_key" || code === "config") setShowKeyModal(true);
    } finally {
      setBusy(false);
    }
  };

  const submitSlides = async () => {
    if (!deck) return;
    setOutlineMsg(null);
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
      setOutlineMsg(jobErrorText(lang, errorCodeOf(err)));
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
      setOutlineMsg(jobErrorText(lang, errorCodeOf(err)));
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
      setFormError(jobErrorText(lang, errorCodeOf(err)));
      setBusy(false);
      return;
    }
    setBusy(false);
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-14">
        <h1 className="text-3xl font-extrabold">{t(lang, "new.title")}</h1>
        <p className="card mt-6 max-w-xl p-5">
          {t(lang, "new.signInPrompt")}{" "}
          <Link to="/auth" className="font-bold" style={{ color: "var(--accent-ink)" }}>
            {t(lang, "nav.signIn")} →
          </Link>
        </p>
      </div>
    );
  }

  const stepNo =
    view === "input"
      ? 1
      : view === "outline" || (view === "job" && job?.type === "outline")
        ? 2
        : 3;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <div className="flex flex-wrap items-center gap-4">
        <h1 className="text-3xl font-extrabold">{t(lang, "new.title")}</h1>
        <StepDots lang={lang} step={stepNo} />
        {deck && view !== "input" ? (
          <span className="badge ok ml-auto">
            <Check size={13} /> {t(lang, "new.draftSaved")}
          </span>
        ) : null}
      </div>

      {view === "input" && (
        <div className="mt-8 grid items-start gap-6 lg:grid-cols-[1fr_340px]">
          <div className="grid gap-5">
            <section className="card p-5">
              <h2 className="text-lg font-extrabold">
                <span style={{ color: "var(--accent-ink)" }}>1&nbsp;&nbsp;</span>
                {t(lang, "new.whatAbout")}
                <span className="seg ml-4 align-middle">
                  <button
                    type="button"
                    aria-pressed={mode === "topic"}
                    className={mode === "topic" ? "on" : ""}
                    onClick={() => setMode("topic")}
                  >
                    {t(lang, "new.modeTopic")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={mode === "notes"}
                    className={mode === "notes" ? "on" : ""}
                    onClick={() => setMode("notes")}
                  >
                    {t(lang, "new.modeNotes")}
                  </button>
                </span>
              </h2>
              <label className="mt-4 block text-sm font-bold" htmlFor="deck-input">
                {mode === "topic" ? t(lang, "new.topicLabel") : t(lang, "new.notesLabel")}
                <span
                  className="float-right font-mono2 text-xs font-semibold"
                  style={{ color: overLimit ? "var(--danger)" : "var(--ink-soft)" }}
                >
                  {chars.toLocaleString()} / {MAX_CHARS.toLocaleString()}
                </span>
              </label>
              {mode === "topic" ? (
                <input
                  id="deck-input"
                  className="field mt-2 w-full"
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={t(lang, "new.topicPlaceholder")}
                />
              ) : (
                <textarea
                  id="deck-input"
                  className="field mt-2 w-full"
                  rows={7}
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder={t(lang, "new.notesPlaceholder")}
                />
              )}
              {overLimit ? (
                <p className="mt-2 text-sm font-bold" style={{ color: "var(--danger)" }}>
                  {t(lang, "new.overLimit")}
                </p>
              ) : (
                <p className="mt-2 text-sm" style={{ color: "var(--ink-soft)" }}>
                  {t(lang, "new.topicHint")}
                </p>
              )}
            </section>

            <section className="card p-5">
              <h2 className="text-lg font-extrabold">
                <span style={{ color: "var(--accent-ink)" }}>2&nbsp;&nbsp;</span>
                {t(lang, "new.audienceGoal")}
              </h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-sm font-bold" htmlFor="aud">
                    {t(lang, "new.audience")}
                  </label>
                  <input
                    id="aud"
                    className="field mt-2 w-full"
                    value={audience}
                    onChange={(e) => setAudience(e.target.value)}
                    placeholder={t(lang, "new.audiencePlaceholder")}
                  />
                  <div className="chips">
                    {[
                      t(lang, "new.audBeginners"),
                      t(lang, "new.audStudents"),
                      t(lang, "new.audTeam"),
                    ].map((c) => (
                      <button key={c} type="button" className="chip" onClick={() => setAudience(c)}>
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="block text-sm font-bold" htmlFor="goal">
                    {t(lang, "new.goal")}
                  </label>
                  <input
                    id="goal"
                    className="field mt-2 w-full"
                    value={purpose}
                    onChange={(e) => setPurpose(e.target.value)}
                    placeholder={t(lang, "new.goalPlaceholder")}
                  />
                  <div className="chips">
                    {[
                      t(lang, "new.goalBasics"),
                      t(lang, "new.goalTeach"),
                      t(lang, "new.goalCode"),
                    ].map((c) => (
                      <button key={c} type="button" className="chip" onClick={() => setPurpose(c)}>
                        {c}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            <section className="card p-5">
              <h2 className="text-lg font-extrabold">
                <span style={{ color: "var(--accent-ink)" }}>3&nbsp;&nbsp;</span>
                {t(lang, "new.format")}
              </h2>
              <div className="mt-4 grid gap-5 sm:grid-cols-2">
                <div>
                  <span className="text-sm font-bold">{t(lang, "new.slideCount")}</span>
                  <div className="mt-2 flex items-center gap-3">
                    <span className="stepper">
                      <button
                        type="button"
                        aria-label={t(lang, "new.fewer")}
                        onClick={() => setSlideCount((n) => Math.max(5, n - 1))}
                      >
                        −
                      </button>
                      <output>{slideCount}</output>
                      <button
                        type="button"
                        aria-label={t(lang, "new.more")}
                        onClick={() => setSlideCount((n) => Math.min(10, n + 1))}
                      >
                        +
                      </button>
                    </span>
                    <span className="text-sm" style={{ color: "var(--ink-soft)" }}>
                      {t(lang, "new.slideCountHint")}
                    </span>
                  </div>
                </div>
                <div>
                  <span className="text-sm font-bold">{t(lang, "lang.deck")}</span>
                  <div className="seg mt-2">
                    <button
                      type="button"
                      aria-pressed={formLang === "en"}
                      className={formLang === "en" ? "on" : ""}
                      onClick={() => setFormLang("en")}
                    >
                      English
                    </button>
                    <button
                      type="button"
                      aria-pressed={formLang === "id"}
                      className={formLang === "id" ? "on" : ""}
                      onClick={() => setFormLang("id")}
                    >
                      Bahasa Indonesia
                    </button>
                  </div>
                  <p className="mt-2 text-sm" style={{ color: "var(--ink-soft)" }}>
                    {formLang === lang
                      ? t(lang, "new.deckLangHint")
                      : t(lang, "outline.slidesIn", {
                          lang: formLang === "id" ? "Bahasa Indonesia" : "English",
                        })}
                  </p>
                </div>
              </div>

              <div className="mt-5">
                <span className="text-sm font-bold">
                  {t(lang, "new.template")}{" "}
                  <span className="font-semibold" style={{ color: "var(--ink-soft)" }}>
                    {t(lang, "new.templateHint")}
                  </span>
                </span>
                <div className="tplpick mt-3">
                  {TEMPLATE_ORDER.map((id) => (
                    <button
                      key={id}
                      type="button"
                      aria-pressed={template === id}
                      className="tplopt"
                      onClick={() => setTemplate(id)}
                    >
                      <SlidePreview
                        slide={SHOWCASE[id].cover}
                        theme={id}
                        n={1}
                        total={slideCount}
                      />
                      <span className="mt-2 block text-sm font-bold">
                        {TEMPLATE_NAMES[id][lang]}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-5">
                <span className="text-sm font-bold">{t(lang, "new.layoutTitle")}</span>
                <div className="mt-2 grid gap-3">
                  <button
                    type="button"
                    aria-pressed={layoutMode === "auto"}
                    className="srcopt !mt-0"
                    onClick={() => setLayoutMode("auto")}
                  >
                    <span className="ri" aria-hidden="true" />
                    <span>
                      <b>
                        {t(lang, "new.layoutAuto")}{" "}
                        <span className="badge accent">{t(lang, "new.layoutAutoBadge")}</span>
                      </b>
                      <small className="block" style={{ color: "var(--ink-soft)" }}>
                        {t(lang, "new.layoutAutoBody")}
                      </small>
                    </span>
                  </button>
                  <div className="srcopt !mt-0">
                    <button
                      type="button"
                      aria-pressed={layoutMode === "manual"}
                      className="contents text-left"
                      onClick={() => setLayoutMode("manual")}
                    >
                      <span className="ri" aria-hidden="true" />
                      <span className="flex-1">
                        <b>{t(lang, "new.layoutManual")}</b>
                        <small className="block" style={{ color: "var(--ink-soft)" }}>
                          {t(lang, "new.layoutManualBody")}
                        </small>
                      </span>
                    </button>
                    <select
                      className="field"
                      aria-label={t(lang, "new.layoutTitle")}
                      value={manualLayout}
                      disabled={layoutMode !== "manual"}
                      onChange={(e) => {
                        setLayoutMode("manual");
                        setManualLayout(e.target.value as SlideLayout);
                      }}
                    >
                      {MIDDLE_LAYOUTS.map((l) => (
                        <option key={l} value={l}>
                          {t(lang, `layout.${l}` as StringKey)}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>
            </section>
          </div>

          <aside className="card p-5 lg:sticky lg:top-24">
            <span className="text-sm font-bold">{t(lang, "new.aiForDeck")}</span>
            <button
              type="button"
              className={`srcopt ${canFree ? "" : "dis"}`}
              aria-pressed={source === "free"}
              aria-disabled={!canFree}
              onClick={() => canFree && setSource("free")}
            >
              <span className="ri" aria-hidden="true" />
              <span>
                <b>
                  {t(lang, "new.freeTitle")}{" "}
                  {creditStatus === "available" ? (
                    <span className="badge spark">{t(lang, "new.freeAvailable")}</span>
                  ) : null}
                  {creditStatus === "reserved" ? (
                    <span className="badge info">{t(lang, "new.freeReserved")}</span>
                  ) : null}
                </b>
                <small className="block" style={{ color: "var(--ink-soft)" }}>
                  {!canFree
                    ? selfHost
                      ? t(lang, "new.freeSelfHost")
                      : dailyPaused
                        ? t(lang, "new.freePaused")
                        : t(lang, "new.freeUsed")
                    : t(lang, "new.freeNote")}
                </small>
              </span>
            </button>
            <button
              type="button"
              className="srcopt"
              aria-pressed={source === "byok"}
              onClick={() => setSource("byok")}
            >
              <span className="ri" aria-hidden="true" />
              <span>
                <b>
                  {t(lang, "new.byokTitle")}{" "}
                  {hasKey ? (
                    <span className="badge ok">
                      {aiKey?.provider} · {t(lang, "new.byokReady")}
                    </span>
                  ) : (
                    <span className="badge">{t(lang, "new.byokNotSet")}</span>
                  )}
                </b>
                <small className="block" style={{ color: "var(--ink-soft)" }}>
                  {t(lang, "new.byokNote")}
                </small>
              </span>
            </button>
            {source === "byok" && !hasKey ? (
              <div className="note mt-3">
                <KeyRound size={18} className="flex-none" />
                <div>
                  <div className="acts" style={{ marginTop: 8 }}>
                    <button
                      type="button"
                      className="btn-primary !py-2 text-sm"
                      onClick={() => setShowKeyModal(true)}
                    >
                      <Plus size={15} /> {t(lang, "new.addKey")}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}

            <div className="my-4" style={{ height: 1, background: "var(--line)" }} />
            <h3 className="font-extrabold">{t(lang, "new.beforeGenerate")}</h3>
            <ul className="mt-3 grid gap-2 text-sm" style={{ color: "var(--ink-soft)" }}>
              <li className="flex items-center gap-2">
                <FileText size={15} />
                <span>
                  <b style={{ color: overLimit ? "var(--danger)" : "var(--ink)" }}>
                    {chars.toLocaleString()} / {MAX_CHARS.toLocaleString()}
                  </b>{" "}
                  {t(lang, "new.characters")}
                </span>
              </li>
              <li className="flex items-center gap-2">
                <Presentation size={15} />
                <span>
                  <b style={{ color: "var(--ink)" }}>{slideCount}</b> {t(lang, "new.slidesIncl")}
                </span>
              </li>
              <li className="flex items-center gap-2">
                <Sparkles size={15} /> {t(lang, "new.noImages")}
              </li>
            </ul>
            <p className="mt-3 text-sm" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "new.inputNote")}
            </p>
            {formError ? (
              <p className="note err mt-4" role="alert">
                {formError}
              </p>
            ) : null}
            <button
              type="button"
              className="btn-primary mt-5 w-full justify-center"
              disabled={
                busy ||
                overLimit ||
                (source === "byok" && !hasKey) ||
                (source === "free" && !canFree)
              }
              onClick={() => void submitCreateOutline()}
            >
              {busy ? <Loader2 size={18} className="spin" /> : <Sparkles size={18} />}
              {t(lang, "new.createOutline")}
            </button>
          </aside>
        </div>
      )}

      {view === "job" && job && (
        <div className="mx-auto mt-10 max-w-2xl">
          <section className="card p-6">
            <span className="font-mono2 text-xs" style={{ color: "var(--ink-soft)" }}>
              job · {job.type} · {(deck?.deckLang ?? formLang).toUpperCase()}
            </span>
            <h2 className="mt-2 text-2xl font-extrabold">{jobStatusText(lang, job.status)}…</h2>
            <p className="mt-1 text-sm" style={{ color: "var(--ink-soft)" }}>
              {job.type === "outline" ? t(lang, "job.outlineBody") : t(lang, "job.slidesBody")}
            </p>
            <div
              className="bar shine mt-5"
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={jobProgress(job)}
            >
              <i style={{ "--p": `${jobProgress(job)}%` } as React.CSSProperties} />
            </div>
            <ul className="jst mt-5">
              {jobSteps(lang, job.type).map((s, i) => {
                const cur = jobStepIndex(job);
                const state = i < cur ? "done" : i === cur ? "on" : "";
                return (
                  <li key={s.key} className={state}>
                    <span className="ji">
                      {state === "done" ? (
                        <Check size={15} />
                      ) : state === "on" ? (
                        <Loader2 size={15} className="spin" />
                      ) : (
                        s.icon
                      )}
                    </span>
                    {s.label}
                  </li>
                );
              })}
            </ul>
            <div className="note mt-5">
              {job.source === "free" ? (
                <Sparkles size={18} className="flex-none" />
              ) : (
                <KeyRound size={18} className="flex-none" />
              )}
              <span>
                {job.source === "free" ? t(lang, "job.freeReservedNote") : t(lang, "job.byokNote")}
              </span>
            </div>
            <p
              className="mt-4 flex items-center gap-2 text-sm"
              style={{ color: "var(--ink-soft)" }}
            >
              <RotateCcw size={15} /> {t(lang, "job.refreshNote")}
            </p>
            <button
              type="button"
              className="btn-ghost mt-4"
              disabled={busy}
              onClick={() => void cancelJob()}
            >
              <X size={16} /> {t(lang, "job.cancel")}
            </button>
          </section>
        </div>
      )}

      {view === "failed" && job && (
        <div className="mx-auto mt-10 max-w-2xl">
          <section className="card p-6">
            <h2
              className="flex items-center gap-2 text-2xl font-extrabold"
              style={{ color: "var(--danger)" }}
            >
              <AlertTriangle size={22} /> {t(lang, "job.errTitle")}
            </h2>
            {job.source === "free" ? (
              <p className="note warn mt-4">{t(lang, "job.errFreeNote")}</p>
            ) : null}
            <h3 className="mt-5 font-extrabold">{t(lang, "job.whatHappened")}</h3>
            <p className="mt-2 font-bold">{jobErrorText(lang, job.errorCode)}</p>
            <p className="mt-1 text-sm" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "job.inputSaved")}
            </p>
            {formError ? (
              <p className="note err mt-4" role="alert">
                {formError}
              </p>
            ) : null}
            <div className="mt-6 flex flex-wrap gap-3">
              <button
                type="button"
                className="btn-primary"
                disabled={busy}
                onClick={() => void retryJob()}
              >
                {busy ? <Loader2 size={17} className="spin" /> : <RotateCcw size={17} />}
                {t(lang, "job.retry")}
              </button>
              {deck?.outline ? (
                <button type="button" className="btn-ghost" onClick={() => setView("outline")}>
                  {t(lang, "job.editOutline")}
                </button>
              ) : null}
              <Link to="/dashboard" className="btn-ghost">
                {t(lang, "job.backToDecks")}
              </Link>
            </div>
          </section>
        </div>
      )}

      {view === "outline" && deck && (
        <div className="mt-8 grid items-start gap-6 lg:grid-cols-[1fr_300px]">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-2xl font-extrabold">{t(lang, "outline.title")}</h2>
              <span className="badge lang">{deck.deckLang.toUpperCase()}</span>
              <span className="badge">{TEMPLATE_NAMES[deck.template][lang]}</span>
              <span className={`badge ${deck.layoutMode === "auto" ? "accent" : ""}`}>
                {deck.layoutMode === "auto"
                  ? t(lang, "outline.autoChoice")
                  : t(lang, `layout.${deck.manualLayout ?? "bullets"}` as StringKey)}
              </span>
              <span className="badge accent">
                {t(lang, "dashboard.slidesCount", { n: outline.length })}
              </span>
              <span
                className="ml-auto text-sm"
                style={{ color: saveState === "error" ? "var(--danger)" : "var(--ink-soft)" }}
              >
                {saveState === "saving"
                  ? t(lang, "outline.saving")
                  : saveState === "saved"
                    ? t(lang, "outline.saved")
                    : saveState === "error"
                      ? t(lang, "job.err.default")
                      : ""}
              </span>
            </div>
            {resumed ? <p className="note mt-4">{t(lang, "outline.welcomeBack")}</p> : null}
            <p className="mt-2 text-sm" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "outline.drag")}
            </p>

            <ol className="olist mt-4">
              {outline.map((item, i) => {
                const isCover = i === 0;
                const isEnd = i === outline.length - 1;
                const effective: SlideLayout = isCover
                  ? "cover"
                  : isEnd
                    ? "end"
                    : (item.ly ??
                      (deck.layoutMode === "manual"
                        ? ((deck.manualLayout as SlideLayout) ?? "bullets")
                        : "bullets"));
                return (
                  <li
                    // biome-ignore lint/suspicious/noArrayIndexKey: outline rows are position-based by design
                    key={`${i}-${item.t}`}
                    className="oli"
                    draggable
                    onDragStart={() => {
                      dragIdx.current = i;
                    }}
                    onDragOver={(e) => e.preventDefault()}
                    onDrop={(e) => {
                      e.preventDefault();
                      const from = dragIdx.current;
                      dragIdx.current = null;
                      if (from === null || from === i) return;
                      const next = [...outline];
                      const [moved] = next.splice(from, 1);
                      if (moved) next.splice(i, 0, moved);
                      scheduleSave(next);
                    }}
                    onDragEnd={(e) => {
                      dragIdx.current = null;
                      e.currentTarget.classList.remove("drag");
                    }}
                  >
                    <GripVertical
                      size={17}
                      className="mt-2 flex-none"
                      style={{ color: "var(--ink-soft)" }}
                      aria-label={t(lang, "outline.drag")}
                    />
                    <span className="n">{String(i + 1).padStart(2, "0")}</span>
                    <div className="f">
                      <input
                        className="ti"
                        value={item.t}
                        aria-label={t(lang, "outline.slideTitle")}
                        onChange={(e) => {
                          const next = outline.map((x, xi) =>
                            xi === i ? { ...x, t: e.target.value } : x,
                          );
                          scheduleSave(next);
                        }}
                      />
                      <input
                        className="go"
                        value={item.purpose ?? ""}
                        aria-label={t(lang, "outline.slideGoal")}
                        onChange={(e) => {
                          const next = outline.map((x, xi) =>
                            xi === i ? { ...x, purpose: e.target.value } : x,
                          );
                          scheduleSave(next);
                        }}
                      />
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="badge">{t(lang, `layout.${effective}` as StringKey)}</span>
                        {!item.ly && deck.layoutMode === "auto" && !isCover && !isEnd ? (
                          <span className="badge accent">{t(lang, "new.layoutAutoBadge")}</span>
                        ) : null}
                        {!isCover && !isEnd ? (
                          <select
                            className="field !py-1 text-sm"
                            value={item.ly ?? "auto"}
                            aria-label={t(lang, "outline.changeLayout", { n: i + 1 })}
                            onChange={(e) => {
                              const v = e.target.value;
                              const next = outline.map((x, xi) =>
                                xi === i
                                  ? { ...x, ly: v === "auto" ? undefined : (v as SlideLayout) }
                                  : x,
                              );
                              scheduleSave(next);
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
                    <div className="flex flex-none flex-col gap-1">
                      <button
                        type="button"
                        className="btn-ghost !px-2 !py-1"
                        aria-label={t(lang, "outline.moveUp")}
                        disabled={i === 0}
                        onClick={() => {
                          if (i === 0) return;
                          const next = [...outline];
                          [next[i - 1], next[i]] = [next[i], next[i - 1]];
                          scheduleSave(next);
                        }}
                      >
                        <ArrowUp size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn-ghost !px-2 !py-1"
                        aria-label={t(lang, "outline.moveDown")}
                        disabled={i === outline.length - 1}
                        onClick={() => {
                          if (i === outline.length - 1) return;
                          const next = [...outline];
                          [next[i + 1], next[i]] = [next[i], next[i + 1]];
                          scheduleSave(next);
                        }}
                      >
                        <ArrowDown size={15} />
                      </button>
                      <button
                        type="button"
                        className="btn-ghost !px-2 !py-1"
                        aria-label={t(lang, "outline.remove")}
                        disabled={outline.length <= 5}
                        style={{ color: "var(--danger)" }}
                        onClick={() => {
                          if (outline.length <= 5) {
                            setOutlineMsg(t(lang, "outline.minSlides"));
                            return;
                          }
                          scheduleSave(outline.filter((_, xi) => xi !== i));
                          setOutlineMsg(t(lang, "outline.removed"));
                        }}
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ol>

            <button
              type="button"
              className="btn-ghost mt-4"
              onClick={() => {
                if (outline.length >= 10) {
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
                const next = [...outline];
                next.splice(next.length - 1, 0, fresh);
                scheduleSave(next);
                setOutlineMsg(null);
              }}
            >
              <Plus size={16} /> {t(lang, "outline.addSlide")} · {outline.length}/10
            </button>
            {outlineMsg ? (
              <p className="mt-3 text-sm font-bold" style={{ color: "var(--ink-soft)" }}>
                {outlineMsg}
              </p>
            ) : null}
          </div>

          <aside className="card p-5 lg:sticky lg:top-24">
            <h3 className="font-extrabold">{t(lang, "outline.editFreeTitle")}</h3>
            <p className="mt-2 text-sm" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "outline.editFreeBody")}
            </p>
            <p className="mt-3 text-sm" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "outline.savedDraft")}{" "}
              {t(lang, "outline.slidesIn", {
                lang: deck.deckLang === "id" ? "Bahasa Indonesia" : "English",
              })}
            </p>
            <button
              type="button"
              className="btn-ghost mt-4 w-full justify-center"
              disabled={busy}
              onClick={() => void regenerateOutline()}
            >
              <RotateCcw size={16} /> {t(lang, "outline.newWithAi")}
            </button>
            <button
              type="button"
              className="btn-primary mt-3 w-full justify-center"
              disabled={busy || outline.length < 5 || outline.some((s) => !s.t.trim())}
              onClick={() => void submitSlides()}
            >
              {busy ? <Loader2 size={18} className="spin" /> : <Sparkles size={18} />}
              {t(lang, "outline.createSlides")}
            </button>
          </aside>
        </div>
      )}

      {view === "done" && deck?.content && (
        <div className="mt-8">
          <div className="note">
            <Check size={18} className="flex-none" />
            <span>
              <b>{t(lang, "deck.readyTitle")}</b> ·{" "}
              {t(lang, "deck.slidesReady", { n: deck.content.slides.length })}
            </span>
          </div>
          {deck.source === "free" ? (
            <p className="note warn mt-3">
              <Sparkles size={18} className="flex-none" />
              <span>{t(lang, "dashboard.creditUsedTitle")}</span>
            </p>
          ) : null}
          <p className="mt-3 text-sm" style={{ color: "var(--ink-soft)" }}>
            {t(lang, "deck.editorNote")}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link to="/deck/$id" params={{ id: deck.id }} className="btn-primary">
              <Presentation size={18} /> {t(lang, "dashboard.open")}
            </Link>
            <Link to="/dashboard" className="btn-ghost">
              {t(lang, "job.backToDecks")}
            </Link>
          </div>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            {(deck.content?.slides ?? []).map((s, i) => (
              <SlidePreview
                // biome-ignore lint/suspicious/noArrayIndexKey: static slide order from the server
                key={`${s.ly}-${i}`}
                slide={s}
                theme={deck.content?.template ?? deck.template}
                n={i + 1}
                total={deck.content?.slides.length ?? 0}
              />
            ))}
          </div>
        </div>
      )}

      {showKeyModal ? (
        <div
          className="modalwrap"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowKeyModal(false);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") setShowKeyModal(false);
          }}
        >
          <div className="card max-w-md p-6">
            <div className="flex items-start gap-3">
              <span
                className="grid h-11 w-11 flex-none place-items-center rounded-xl"
                style={{ background: "var(--accent-soft)", color: "var(--accent-ink)" }}
              >
                <KeyRound size={20} />
              </span>
              <div>
                <h3 className="text-lg font-extrabold">{t(lang, "new.addKey")}</h3>
                <p className="mt-1 text-sm" style={{ color: "var(--ink-soft)" }}>
                  {t(lang, "new.keyModalBody")}
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-3">
              <button type="button" className="btn-ghost" onClick={() => setShowKeyModal(false)}>
                {t(lang, "new.notNow")}
              </button>
              <a href="/settings?tab=provider" className="btn-primary">
                {t(lang, "new.openProvider")}
              </a>
            </div>
          </div>
        </div>
      ) : null}
    </div>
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

function jobSteps(lang: Lang, type: string) {
  if (type === "outline") {
    return [
      { key: "queued", label: t(lang, "job.queued"), icon: <Clock size={15} /> },
      { key: "outlining", label: t(lang, "job.outlining"), icon: <ListOrdered size={15} /> },
    ];
  }
  return [
    { key: "queued", label: t(lang, "job.queued"), icon: <Clock size={15} /> },
    { key: "writing", label: t(lang, "job.writing"), icon: <FileText size={15} /> },
    { key: "validating", label: t(lang, "job.validating"), icon: <ShieldCheck size={15} /> },
    { key: "preparing", label: t(lang, "job.preparing"), icon: <Presentation size={15} /> },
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
