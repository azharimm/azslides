import { Link } from "@tanstack/react-router";
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  Copy,
  Download,
  Loader2,
  MonitorPlay,
  Plus,
  Scissors,
  Sparkles,
  Trash2,
  Undo2,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type AiKeyStatus,
  apiApplyRevision,
  apiCancelJob,
  apiCreateJob,
  apiGetAiKey,
  apiGetDeck,
  apiGetJob,
  apiPatchDeck,
  apiUndoRevision,
  type DeckContent,
  type DeckInfo,
  type DeckSlide,
} from "../api.ts";
import { ExportModal } from "../components/ExportModal.tsx";
import { SlidePreview } from "../components/SlidePreview.tsx";
import { TEMPLATE_NAMES, TEMPLATE_ORDER } from "../examples.ts";
import { type Lang, type StringKey, t } from "../i18n.ts";
import { useSession } from "../session.tsx";
import { jobErrorText } from "./NewDeck.tsx";

const MIDDLE_LAYOUTS: DeckSlide["ly"][] = ["bullets", "two", "code", "diagram", "quote"];

type SaveState = "idle" | "saving" | "saved" | "error";
type ReviseState =
  | { phase: "idle" }
  | { phase: "working"; jobId: string; baseSlide: DeckSlide }
  | { phase: "compare"; jobId: string; baseSlide: DeckSlide; suggestion: DeckSlide; stale: boolean }
  | { phase: "failed"; errorCode: string | null };

interface Toast {
  text: string;
  actionLabel?: string;
  onAction?: () => void;
}

function slideText(s: DeckSlide): string[] {
  const out: string[] = [s.t];
  if ("sub" in s && s.sub) out.push(s.sub);
  if ("p" in s && s.p) out.push(s.p);
  if (s.items) out.push(...s.items);
  if (s.cols) for (const c of s.cols) out.push(c.h, ...c.items);
  if (s.code) out.push(...s.code.split("\n"));
  if (s.nodes) out.push(...s.nodes);
  if (s.edges) out.push(...s.edges);
  if (s.quote) out.push(s.quote);
  if ("by" in s && s.by) out.push(s.by);
  return out;
}

function isSaveable(content: DeckContent): boolean {
  if (!content.title.trim()) return false;
  if (content.slides.length < 5 || content.slides.length > 10) return false;
  if (content.slides[0]?.ly !== "cover") return false;
  if (content.slides[content.slides.length - 1]?.ly !== "end") return false;
  for (const s of content.slides) {
    if (!s.t.trim()) return false;
    if (s.ly === "bullets") {
      const items = s.items ?? [];
      if (items.length < 1 || items.some((x) => !x.trim())) return false;
    }
    if (s.ly === "code" && !(s.code ?? "").trim()) return false;
    if (s.ly === "quote" && !(s.quote ?? "").trim()) return false;
    if (s.ly === "diagram") {
      const nodes = s.nodes ?? [];
      const edges = s.edges ?? [];
      if (nodes.length < 2 || nodes.length > 5 || nodes.some((x) => !x.trim())) return false;
      if (edges.length !== nodes.length - 1) return false;
    }
    if (s.ly === "two") {
      const cols = s.cols ?? [];
      if (cols.length !== 2 || cols.some((c) => !c.h.trim() || c.items.some((x) => !x.trim())))
        return false;
    }
  }
  return true;
}

function defaultSlideFor(ly: DeckSlide["ly"], base: DeckSlide, deckLang: "en" | "id"): DeckSlide {
  const common = { kick: base.kick, t: base.t, notes: base.notes };
  const point = deckLang === "id" ? "Poin baru" : "New point";
  const col = deckLang === "id" ? "Kolom" : "Column";
  switch (ly) {
    case "cover":
    case "end":
      return { ...common, ly, sub: "" };
    case "bullets":
      return { ...common, ly, items: [point] };
    case "two":
      return {
        ...common,
        ly,
        cols: [
          { h: `${col} 1`, items: [point] },
          { h: `${col} 2`, items: [point] },
        ],
      };
    case "code":
      return { ...common, ly, code: "// code" };
    case "diagram":
      return {
        ...common,
        ly,
        nodes: [
          deckLang === "id" ? "Langkah 1" : "Step 1",
          deckLang === "id" ? "Langkah 2" : "Step 2",
        ],
        edges: [""],
      };
    case "quote":
      return { ...common, ly, quote: base.t };
  }
}

export function DeckViewPage() {
  const { lang, user } = useSession();
  const [serverDeck, setServerDeck] = useState<DeckInfo | null>(null);
  const [content, setContent] = useState<DeckContent | null>(null);
  const [missing, setMissing] = useState(false);
  const [cur, setCur] = useState(0);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [tab, setTab] = useState<"content" | "ai">("content");
  const [overflowMap, setOverflowMap] = useState<Record<number, boolean>>({});
  const [toast, setToast] = useState<Toast | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [showLocalBanner, setShowLocalBanner] = useState(false);
  const [aiKey, setAiKey] = useState<AiKeyStatus | null>(null);
  const [revise, setRevise] = useState<ReviseState>({ phase: "idle" });
  const [customInstruction, setCustomInstruction] = useState("");
  const [reviseBusy, setReviseBusy] = useState(false);
  const contentRef = useRef<DeckContent | null>(null);
  const dirtyRef = useRef(false);
  const saveTimer = useRef<number | undefined>(undefined);
  const dragIdx = useRef<number | null>(null);
  const curRef = useRef(0);
  curRef.current = cur;
  const lastDeleted = useRef<{ slide: DeckSlide; index: number } | null>(null);
  const id = window.location.pathname.split("/").filter(Boolean)[1] ?? "";
  const draftKey = `azslides:draft:${id}`;

  const showToast = useCallback((text: string, action?: { label: string; run: () => void }) => {
    setToast({ text, actionLabel: action?.label, onAction: action?.run });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 6000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const persistLocal = useCallback(
    (next: DeckContent, serverUpdatedAt?: string) => {
      try {
        localStorage.setItem(
          draftKey,
          JSON.stringify({ content: next, localAt: Date.now(), serverUpdatedAt }),
        );
      } catch {
        /* private mode: autosave to server still works */
      }
    },
    [draftKey],
  );

  const saveNow = useCallback(async () => {
    const current = contentRef.current;
    const deckId = serverDeck?.id ?? id;
    if (!current || !deckId) return;
    if (!isSaveable(current)) {
      setSaveState("idle");
      return;
    }
    window.clearTimeout(saveTimer.current);
    setSaveState("saving");
    try {
      const { deck } = await apiPatchDeck(deckId, { content: current });
      setServerDeck(deck);
      dirtyRef.current = false;
      persistLocal(current, deck.updatedAt);
      setShowLocalBanner(false);
      setSaveState("saved");
    } catch {
      setSaveState("error");
    }
  }, [persistLocal, serverDeck?.id, id]);

  const updateContent = useCallback(
    (next: DeckContent) => {
      contentRef.current = next;
      setContent(next);
      dirtyRef.current = true;
      persistLocal(next);
      setSaveState("saving");
      window.clearTimeout(saveTimer.current);
      saveTimer.current = window.setTimeout(() => void saveNow(), 800);
    },
    [persistLocal, saveNow],
  );

  useEffect(() => {
    void apiGetAiKey()
      .then(setAiKey)
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void (async () => {
      try {
        const { deck: loaded } = await apiGetDeck(id);
        if (cancelled) return;
        if (loaded.status !== "ready" || !loaded.content) {
          setMissing(true);
          return;
        }
        setServerDeck(loaded);
        let initial = loaded.content;
        try {
          const raw = localStorage.getItem(draftKey);
          if (raw) {
            const stored = JSON.parse(raw) as { content: DeckContent; localAt: number };
            const serverTime = Date.parse(loaded.updatedAt);
            if (
              stored.localAt > serverTime &&
              JSON.stringify(stored.content) !== JSON.stringify(loaded.content) &&
              isSaveable(stored.content)
            ) {
              initial = stored.content;
              setShowLocalBanner(true);
              dirtyRef.current = true;
            }
          }
        } catch {
          /* corrupted local draft: fall back to server copy */
        }
        contentRef.current = initial;
        setContent(initial);
      } catch {
        if (!cancelled) setMissing(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, draftKey]);

  // Revise job polling.
  const workingJobId = revise.phase === "working" ? revise.jobId : null;
  useEffect(() => {
    if (!workingJobId) return;
    const timer = window.setInterval(() => {
      void (async () => {
        try {
          const res = await apiGetJob(workingJobId);
          if (res.job.status === "done" && res.job.payload?.resultSlide) {
            const currentSlide = contentRef.current?.slides[curRef.current];
            const stale =
              JSON.stringify(currentSlide) !== JSON.stringify(res.job.payload.baseSlide);
            setRevise({
              phase: "compare",
              jobId: workingJobId,
              baseSlide: res.job.payload.baseSlide ?? currentSlide ?? res.job.payload.resultSlide,
              suggestion: res.job.payload.resultSlide,
              stale,
            });
          } else if (res.job.status === "failed" || res.job.status === "cancelled") {
            setRevise({ phase: "failed", errorCode: res.job.errorCode });
          }
        } catch {
          /* next tick retries */
        }
      })();
    }, 1500);
    return () => window.clearInterval(timer);
  }, [workingJobId]);

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14">
        <p className="card p-6">
          {t(lang, "settings.signInPrompt")}{" "}
          <Link to="/auth" className="font-bold" style={{ color: "var(--accent-ink)" }}>
            {t(lang, "nav.signIn")} →
          </Link>
        </p>
      </div>
    );
  }

  if (missing) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14">
        <p className="card p-6">{t(lang, "deck.notFound")}</p>
        <Link to="/dashboard" className="btn-ghost mt-5 inline-flex">
          <ArrowLeft size={16} /> {t(lang, "deck.backDashboard")}
        </Link>
      </div>
    );
  }

  if (!content || !serverDeck) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14">
        <p className="flex items-center gap-2" style={{ color: "var(--ink-soft)" }}>
          <Loader2 size={18} className="spin" /> {t(lang, "common.loading")}
        </p>
      </div>
    );
  }

  const deckId = serverDeck.id;
  const slides = content.slides;
  const safeCur = Math.min(cur, slides.length - 1);
  const slide = slides[safeCur] ?? slides[0];
  const isFirst = safeCur === 0;
  const isLast = safeCur === slides.length - 1;
  const overflowIndices = Object.entries(overflowMap)
    .filter(([, v]) => v)
    .map(([k]) => Number(k))
    .sort((a, b) => a - b);
  const curOverflow = overflowMap[safeCur] === true;
  const hasKey = aiKey?.active === true;

  const updateSlide = (next: DeckSlide, index = safeCur) => {
    updateContent({ ...content, slides: slides.map((s, i) => (i === index ? next : s)) });
  };

  const discardLocal = () => {
    try {
      localStorage.removeItem(draftKey);
    } catch {
      /* ignore */
    }
    dirtyRef.current = false;
    contentRef.current = serverDeck.content;
    setContent(serverDeck.content);
    setShowLocalBanner(false);
    setSaveState("idle");
  };

  const switchTemplate = async (template: DeckContent["template"]) => {
    if (template === content.template) return;
    const next = { ...content, template };
    contentRef.current = next;
    setContent(next);
    try {
      const { deck } = await apiPatchDeck(deckId, { template });
      setServerDeck(deck);
      showToast(t(lang, "editor.templateSwitched"));
    } catch {
      showToast(t(lang, "editor.saveFailed"));
    }
  };

  const addSlide = () => {
    if (slides.length >= 10) {
      showToast(t(lang, "outline.maxSlides"));
      return;
    }
    const fresh = defaultSlideFor("bullets", slide, content.dlang);
    fresh.t = content.dlang === "id" ? "Slide baru" : "New slide";
    const at = isLast ? slides.length - 1 : safeCur + 1;
    const next = [...slides];
    next.splice(at, 0, fresh);
    updateContent({ ...content, slides: next });
    setCur(at);
  };

  const duplicateSlide = () => {
    if (slides.length >= 10) {
      showToast(t(lang, "outline.maxSlides"));
      return;
    }
    if (!slide) return;
    const copy = JSON.parse(JSON.stringify(slide)) as DeckSlide;
    const next = [...slides];
    next.splice(safeCur + 1, 0, copy);
    updateContent({ ...content, slides: next });
    setCur(safeCur + 1);
  };

  const deleteSlide = () => {
    if (!slide) return;
    if (slides.length <= 5) {
      showToast(t(lang, "outline.minSlides"));
      return;
    }
    if (isFirst || isLast) return;
    lastDeleted.current = { slide, index: safeCur };
    const next = slides.filter((_, i) => i !== safeCur);
    updateContent({ ...content, slides: next });
    setCur(Math.min(safeCur, next.length - 1));
    showToast(t(lang, "editor.deleted"), {
      label: t(lang, "editor.undo"),
      run: () => {
        const gone = lastDeleted.current;
        if (!gone) return;
        const curContent = contentRef.current;
        if (!curContent) return;
        const restored = [...curContent.slides];
        restored.splice(Math.min(gone.index, restored.length), 0, gone.slide);
        updateContent({ ...curContent, slides: restored });
        setCur(gone.index);
      },
    });
  };

  const splitSlide = () => {
    if (slide?.ly !== "bullets" || (slide.items?.length ?? 0) < 2) return;
    if (slides.length >= 10) {
      showToast(t(lang, "outline.maxSlides"));
      return;
    }
    const allItems = slide.items ?? [];
    const half = Math.ceil(allItems.length / 2);
    const second: DeckSlide = {
      ...JSON.parse(JSON.stringify(slide)),
      items: allItems.slice(half),
      t: `${slide.t} (2)`,
    };
    const first: DeckSlide = { ...slide, items: allItems.slice(0, half) };
    const next = [...slides];
    next[safeCur] = first;
    next.splice(safeCur + 1, 0, second);
    updateContent({ ...content, slides: next });
    showToast(t(lang, "editor.splitDone"));
  };

  const startRevise = async (action: "shorten" | "clarify" | "custom", instruction?: string) => {
    if (!hasKey || !slide) {
      setTab("ai");
      return;
    }
    setReviseBusy(true);
    try {
      if (dirtyRef.current) await saveNow();
      const baseSlide = contentRef.current?.slides[safeCur] ?? slide;
      const res = await apiCreateJob(deckId, {
        type: "revise",
        source: "byok",
        slideIndex: safeCur,
        action,
        instruction,
        idempotencyKey: crypto.randomUUID(),
      });
      setRevise({ phase: "working", jobId: res.job.id, baseSlide });
    } catch (err) {
      const code =
        err && typeof err === "object" && "code" in err && typeof err.code === "string"
          ? err.code
          : "default";
      setRevise({ phase: "failed", errorCode: code });
    } finally {
      setReviseBusy(false);
    }
  };

  const cancelRevise = async () => {
    if (revise.phase !== "working") return;
    await apiCancelJob(revise.jobId).catch(() => undefined);
    setRevise({ phase: "idle" });
  };

  const applyRevision = async (force: boolean) => {
    if (revise.phase !== "compare") return;
    setReviseBusy(true);
    try {
      const res = await apiApplyRevision(deckId, revise.jobId, force);
      setServerDeck(res.deck);
      if (res.deck.content) {
        contentRef.current = res.deck.content;
        setContent(res.deck.content);
      }
      setRevise({ phase: "idle" });
      showToast(t(lang, "revise.applied"), {
        label: t(lang, "editor.undo"),
        run: () => void undoRevision(),
      });
    } catch (err) {
      const code =
        err && typeof err === "object" && "code" in err && typeof err.code === "string"
          ? err.code
          : "default";
      if (code === "stale_suggestion") {
        setRevise((r) => (r.phase === "compare" ? { ...r, stale: true } : r));
      } else {
        showToast(jobErrorText(lang, code));
      }
    } finally {
      setReviseBusy(false);
    }
  };

  const undoRevision = async () => {
    try {
      const res = await apiUndoRevision(deckId);
      setServerDeck(res.deck);
      if (res.deck.content) {
        contentRef.current = res.deck.content;
        setContent(res.deck.content);
      }
      setRevise({ phase: "idle" });
    } catch {
      showToast(jobErrorText(lang, "default"));
    }
  };

  const layoutOptions: DeckSlide["ly"][] = isFirst ? ["cover"] : isLast ? ["end"] : MIDDLE_LAYOUTS;

  return (
    <div className="mx-auto max-w-[1400px] px-4 py-6">
      <header className="flex flex-wrap items-center gap-3">
        <Link
          to="/dashboard"
          className="btn-ghost !px-2 !py-2"
          aria-label={t(lang, "deck.backDashboard")}
        >
          <ArrowLeft size={17} />
        </Link>
        <input
          className="min-w-0 flex-1 text-xl font-extrabold outline-none sm:max-w-sm"
          style={{ background: "transparent", color: "var(--ink)" }}
          value={content.title}
          aria-label={t(lang, "dashboard.deckName")}
          onChange={(e) => updateContent({ ...content, title: e.target.value })}
        />
        <label className="flex items-center gap-2 text-sm font-bold">
          <span className="sr-only">{t(lang, "new.template")}</span>
          <select
            className="field"
            value={content.template}
            aria-label={t(lang, "new.template")}
            onChange={(e) => void switchTemplate(e.target.value as DeckContent["template"])}
          >
            {TEMPLATE_ORDER.map((tpl) => (
              <option key={tpl} value={tpl}>
                {TEMPLATE_NAMES[tpl][lang]}
              </option>
            ))}
          </select>
        </label>
        <span
          className="flex items-center gap-2 text-sm"
          style={{ color: saveState === "error" ? "var(--danger)" : "var(--ink-soft)" }}
        >
          {saveState === "saving"
            ? t(lang, "outline.saving")
            : saveState === "saved"
              ? t(lang, "outline.saved")
              : saveState === "error"
                ? t(lang, "editor.saveFailed")
                : ""}
          {saveState === "error" ? (
            <button type="button" className="font-bold underline" onClick={() => void saveNow()}>
              {t(lang, "job.retry")}
            </button>
          ) : null}
        </span>
        <a href={`/present/${deckId}`} className="btn-ghost">
          <MonitorPlay size={17} /> {t(lang, "editor.present")}
        </a>
        <button type="button" className="btn-primary" onClick={() => setExportOpen(true)}>
          <Download size={17} /> {t(lang, "editor.export")}
        </button>
      </header>

      <p className="note mt-4 lg:hidden">{t(lang, "editor.mobileNote")}</p>

      {showLocalBanner ? (
        <p className="note warn mt-4">
          <span className="flex-1">{t(lang, "editor.localDraftNewer")}</span>
          <button
            type="button"
            className="btn-primary !py-1.5 text-sm"
            onClick={() => setShowLocalBanner(false)}
          >
            {t(lang, "editor.restoreLocal")}
          </button>
          <button type="button" className="btn-ghost !py-1.5 text-sm" onClick={discardLocal}>
            {t(lang, "editor.discardLocal")}
          </button>
        </p>
      ) : null}

      <div className="mt-5 grid items-start gap-5 xl:grid-cols-[210px_minmax(0,1fr)_360px]">
        <nav aria-label={t(lang, "editor.slides")} className="card p-3">
          <div className="flex items-center justify-between px-1">
            <b>{t(lang, "editor.slides")}</b>
            <span className="text-xs" style={{ color: "var(--ink-soft)" }}>
              {slides.length}/10
            </span>
          </div>
          <ol className="mt-3 grid list-none gap-2 p-0">
            {slides.map((s, i) => (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: slides are position-based in the rail
                key={`${s.ly}-${i}`}
              >
                <button
                  type="button"
                  draggable
                  onClick={() => setCur(i)}
                  onDragStart={() => {
                    dragIdx.current = i;
                  }}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const from = dragIdx.current;
                    dragIdx.current = null;
                    if (from === null || from === i) return;
                    if (i === 0 || i === slides.length - 1) return;
                    const nextSlides = [...slides];
                    const [moved] = nextSlides.splice(from, 1);
                    if (!moved) return;
                    nextSlides.splice(i, 0, moved);
                    if (
                      nextSlides[0]?.ly !== "cover" ||
                      nextSlides[nextSlides.length - 1]?.ly !== "end"
                    )
                      return;
                    updateContent({ ...content, slides: nextSlides });
                    setCur(i);
                  }}
                  aria-current={i === safeCur}
                  aria-label={`${i + 1}. ${s.t}`}
                  className="relative block w-full text-left"
                  style={{
                    outline: i === safeCur ? "3px solid var(--accent)" : "none",
                    borderRadius: 10,
                  }}
                >
                  <span className="absolute left-1 top-1 z-10 rounded bg-black/55 px-1.5 py-0.5 font-mono2 text-[11px] font-bold text-white">
                    {i + 1}
                  </span>
                  {overflowMap[i] ? (
                    <span
                      className="absolute right-1 top-1 z-10 rounded-full bg-red-700 p-1 text-white"
                      title={t(lang, "job.err.default")}
                    >
                      <AlertTriangle size={12} />
                    </span>
                  ) : null}
                  <SlidePreview
                    slide={s}
                    theme={content.template}
                    n={i + 1}
                    total={slides.length}
                    onOverflow={(over) =>
                      setOverflowMap((m) => (m[i] === over ? m : { ...m, [i]: over }))
                    }
                  />
                </button>
              </li>
            ))}
          </ol>
          <button
            type="button"
            className="btn-ghost mt-3 w-full justify-center !py-2 text-sm"
            disabled={slides.length >= 10}
            onClick={addSlide}
          >
            <Plus size={15} /> {t(lang, "editor.addSlide")}
          </button>
        </nav>

        <main>
          {slide ? (
            <SlidePreview
              slide={slide}
              theme={content.template}
              n={safeCur + 1}
              total={slides.length}
              showOverflowBadge
              onOverflow={(over) =>
                setOverflowMap((m) => (m[safeCur] === over ? m : { ...m, [safeCur]: over }))
              }
            />
          ) : null}
          <div
            className="mt-2 flex items-center justify-between text-sm"
            style={{ color: "var(--ink-soft)" }}
          >
            <span>{t(lang, "present.position", { n: safeCur + 1, total: slides.length })}</span>
            <span className="flex gap-2">
              <button
                type="button"
                className="btn-ghost !py-1"
                disabled={safeCur === 0}
                onClick={() => setCur(safeCur - 1)}
              >
                ←
              </button>
              <button
                type="button"
                className="btn-ghost !py-1"
                disabled={safeCur === slides.length - 1}
                onClick={() => setCur(safeCur + 1)}
              >
                →
              </button>
            </span>
          </div>

          {curOverflow ? (
            <div className="note warn mt-3">
              <AlertTriangle size={18} className="flex-none" />
              <div className="flex-1">
                <b>{t(lang, "editor.tooMuchTitle")}</b>
                <p className="mt-1">{t(lang, "editor.tooMuchBody")}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn-primary !py-2 text-sm"
                    disabled={reviseBusy}
                    onClick={() => {
                      setTab("ai");
                      void startRevise("shorten");
                    }}
                  >
                    <Sparkles size={15} /> {t(lang, "editor.shortenAi")}
                  </button>
                  <button
                    type="button"
                    className="btn-ghost !py-2 text-sm"
                    disabled={
                      slide?.ly !== "bullets" ||
                      (slide.items?.length ?? 0) < 2 ||
                      slides.length >= 10
                    }
                    onClick={splitSlide}
                  >
                    <Scissors size={15} /> {t(lang, "editor.split")}
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          <label className="mt-5 block text-sm font-bold" htmlFor="notes-field">
            {t(lang, "editor.notesLabel")}{" "}
            <span className="font-semibold" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "editor.notesHint")}
            </span>
          </label>
          <textarea
            id="notes-field"
            className="field mt-2 w-full"
            rows={3}
            value={slide?.notes ?? ""}
            onChange={(e) => slide && updateSlide({ ...slide, notes: e.target.value || undefined })}
          />
        </main>

        <aside className="card p-4">
          <div className="seg w-full">
            <button
              type="button"
              aria-pressed={tab === "content"}
              className={tab === "content" ? "on flex-1" : "flex-1"}
              onClick={() => setTab("content")}
            >
              {t(lang, "revise.contentTab")}
            </button>
            <button
              type="button"
              aria-pressed={tab === "ai"}
              className={tab === "ai" ? "on flex-1" : "flex-1"}
              onClick={() => setTab("ai")}
            >
              {t(lang, "revise.tab")}
            </button>
          </div>

          {tab === "content" && slide ? (
            <div className="mt-4 grid gap-4">
              <div>
                <span className="text-sm font-bold">{t(lang, "editor.layout")}</span>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {layoutOptions.map((l) => (
                    <button
                      key={l}
                      type="button"
                      className="chip"
                      aria-pressed={slide.ly === l}
                      style={
                        slide.ly === l
                          ? {
                              background: "var(--accent)",
                              color: "#fff",
                              borderColor: "var(--accent)",
                            }
                          : undefined
                      }
                      onClick={() => {
                        if (slide.ly !== l) updateSlide(defaultSlideFor(l, slide, content.dlang));
                      }}
                    >
                      {t(lang, `layout.${l}` as StringKey)}
                    </button>
                  ))}
                </div>
              </div>
              <TextField
                label={t(lang, "editor.label")}
                value={slide.kick ?? ""}
                onChange={(v) => updateSlide({ ...slide, kick: v || undefined })}
              />
              <TextField
                label={t(lang, "outline.slideTitle")}
                value={slide.t}
                onChange={(v) => updateSlide({ ...slide, t: v })}
              />
              {slide.ly === "cover" || slide.ly === "end" ? (
                <TextField
                  label={t(lang, "editor.subtitle")}
                  value={slide.sub ?? ""}
                  onChange={(v) => updateSlide({ ...slide, sub: v || undefined })}
                />
              ) : null}
              {slide.ly === "bullets" ? (
                <>
                  <TextField
                    label={t(lang, "editor.introLine")}
                    value={slide.p ?? ""}
                    onChange={(v) => updateSlide({ ...slide, p: v || undefined })}
                  />
                  <ItemsEditor
                    label={`${t(lang, "editor.points")} ${t(lang, "editor.pointsHint")}`}
                    items={slide.items ?? []}
                    maxItems={8}
                    addLabel={t(lang, "editor.addPoint")}
                    removeLabel={t(lang, "editor.removePoint")}
                    onChange={(items) => updateSlide({ ...slide, items })}
                  />
                </>
              ) : null}
              {slide.ly === "two"
                ? (slide.cols ?? []).map((col, ci) => (
                    <div
                      // biome-ignore lint/suspicious/noArrayIndexKey: exactly two fixed columns
                      key={ci}
                      className="grid gap-2"
                    >
                      <TextField
                        label={`${t(lang, "editor.column")} ${ci + 1} · ${t(lang, "editor.columnHeading")}`}
                        value={col.h}
                        onChange={(v) =>
                          updateSlide({
                            ...slide,
                            cols: (slide.cols ?? []).map((c, x) => (x === ci ? { ...c, h: v } : c)),
                          })
                        }
                      />
                      <ItemsEditor
                        label={`${t(lang, "editor.column")} ${ci + 1}`}
                        items={col.items}
                        maxItems={6}
                        addLabel={t(lang, "editor.addPoint")}
                        removeLabel={t(lang, "editor.removePoint")}
                        onChange={(items) =>
                          updateSlide({
                            ...slide,
                            cols: (slide.cols ?? []).map((c, x) =>
                              x === ci ? { ...c, items } : c,
                            ),
                          })
                        }
                      />
                    </div>
                  ))
                : null}
              {slide.ly === "code" ? (
                <>
                  <TextField
                    label={t(lang, "editor.codeLang")}
                    value={slide.lang ?? ""}
                    onChange={(v) => updateSlide({ ...slide, lang: v || undefined })}
                  />
                  <label className="block text-sm font-bold">
                    {t(lang, "editor.code")}{" "}
                    <span className="font-semibold" style={{ color: "var(--ink-soft)" }}>
                      {t(lang, "editor.codeHint")}
                    </span>
                    <textarea
                      className="field font-mono2 mt-2 w-full text-sm"
                      rows={8}
                      spellCheck={false}
                      value={slide.code ?? ""}
                      onChange={(e) => updateSlide({ ...slide, code: e.target.value })}
                    />
                  </label>
                </>
              ) : null}
              {slide.ly === "diagram" ? (
                <>
                  <ItemsEditor
                    label={t(lang, "editor.diagramSteps")}
                    items={slide.nodes ?? []}
                    minItems={2}
                    maxItems={5}
                    addLabel={t(lang, "editor.addPoint")}
                    removeLabel={t(lang, "editor.removePoint")}
                    onChange={(nodes) => {
                      const edges = Array.from(
                        { length: Math.max(0, nodes.length - 1) },
                        (_, i) => (slide.edges ?? [])[i] ?? "",
                      );
                      updateSlide({ ...slide, nodes, edges });
                    }}
                  />
                  <ItemsEditor
                    label={t(lang, "editor.arrowLabels")}
                    items={slide.edges ?? []}
                    fixedCount
                    addLabel={t(lang, "editor.addPoint")}
                    removeLabel={t(lang, "editor.removePoint")}
                    onChange={(edges) => updateSlide({ ...slide, edges })}
                  />
                  <TextField
                    label={t(lang, "editor.caption")}
                    value={slide.cap ?? ""}
                    onChange={(v) => updateSlide({ ...slide, cap: v || undefined })}
                  />
                  <p className="text-xs" style={{ color: "var(--ink-soft)" }}>
                    {t(lang, "editor.diagramHint")}
                  </p>
                </>
              ) : null}
              {slide.ly === "quote" ? (
                <>
                  <label className="block text-sm font-bold">
                    {t(lang, "editor.quote")}
                    <textarea
                      className="field mt-2 w-full"
                      rows={3}
                      value={slide.quote ?? ""}
                      onChange={(e) => updateSlide({ ...slide, quote: e.target.value })}
                    />
                  </label>
                  <TextField
                    label={t(lang, "editor.attribution")}
                    value={slide.by ?? ""}
                    onChange={(v) => updateSlide({ ...slide, by: v || undefined })}
                  />
                </>
              ) : null}
              <div
                className="flex flex-wrap gap-2 border-t pt-4"
                style={{ borderColor: "var(--line)" }}
              >
                <button
                  type="button"
                  className="btn-ghost !py-2 text-sm"
                  disabled={isFirst || isLast || slides.length >= 10}
                  onClick={duplicateSlide}
                >
                  <Copy size={15} /> {t(lang, "editor.duplicateSlide")}
                </button>
                <button
                  type="button"
                  className="btn-ghost !py-2 text-sm"
                  disabled={isFirst || isLast || slides.length <= 5}
                  style={{ color: "var(--danger)" }}
                  onClick={deleteSlide}
                >
                  <Trash2 size={15} /> {t(lang, "editor.deleteSlide")}
                </button>
              </div>
              <p className="flex items-center gap-1.5 text-xs" style={{ color: "var(--ink-soft)" }}>
                <Check size={13} /> {t(lang, "editor.manualFree")}
              </p>
            </div>
          ) : null}

          {tab === "ai" ? (
            <div className="mt-4 grid gap-4">
              <h3 className="font-extrabold">{t(lang, "revise.title", { n: safeCur + 1 })}</h3>
              <p className="-mt-2 text-sm" style={{ color: "var(--ink-soft)" }}>
                {t(lang, "revise.body")}
              </p>
              {!hasKey ? (
                <>
                  <p className="note warn">
                    <b>{t(lang, "revise.needKeyTitle")}</b>
                  </p>
                  <p className="text-sm" style={{ color: "var(--ink-soft)" }}>
                    {t(lang, "revise.needKeyBody")}
                  </p>
                  <a href="/settings?tab=provider" className="btn-primary justify-center">
                    {t(lang, "new.openProvider")}
                  </a>
                </>
              ) : revise.phase === "working" ? (
                <>
                  <p className="flex items-center gap-2 font-bold">
                    <Loader2 size={18} className="spin" />{" "}
                    {t(lang, "revise.working", { n: safeCur + 1 })}
                  </p>
                  <button
                    type="button"
                    className="btn-ghost"
                    disabled={reviseBusy}
                    onClick={() => void cancelRevise()}
                  >
                    <X size={16} /> {t(lang, "revise.cancel")}
                  </button>
                </>
              ) : revise.phase === "failed" ? (
                <>
                  <p className="note err" role="alert">
                    {jobErrorText(lang, revise.errorCode)}
                  </p>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={() => setRevise({ phase: "idle" })}
                  >
                    {t(lang, "revise.discard")}
                  </button>
                </>
              ) : revise.phase === "compare" ? (
                <>
                  <div>
                    <span className="badge">{t(lang, "revise.before")}</span>
                    <div className="mt-2">
                      <SlidePreview
                        slide={revise.baseSlide}
                        theme={content.template}
                        n={safeCur + 1}
                        total={slides.length}
                      />
                    </div>
                  </div>
                  <div>
                    <span className="badge accent">{t(lang, "revise.after")}</span>
                    <div className="mt-2">
                      <SlidePreview
                        slide={revise.suggestion}
                        theme={content.template}
                        n={safeCur + 1}
                        total={slides.length}
                      />
                    </div>
                  </div>
                  <DiffSummary lang={lang} base={revise.baseSlide} suggestion={revise.suggestion} />
                  {revise.stale ? (
                    <p className="note warn">{t(lang, "revise.editedWhileWorking")}</p>
                  ) : null}
                  <p className="text-sm" style={{ color: "var(--ink-soft)" }}>
                    {t(lang, "revise.applyNote")}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      className="btn-primary"
                      disabled={reviseBusy}
                      onClick={() => void applyRevision(revise.stale)}
                    >
                      {reviseBusy ? <Loader2 size={16} className="spin" /> : <Check size={16} />}
                      {revise.stale ? t(lang, "revise.applyAnyway") : t(lang, "revise.apply")}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost"
                      onClick={() => {
                        setRevise({ phase: "idle" });
                        showToast(t(lang, "revise.discarded"));
                      }}
                    >
                      {t(lang, "revise.discard")}
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    className="srcopt !mt-0"
                    aria-pressed="false"
                    disabled={reviseBusy}
                    onClick={() => void startRevise("shorten")}
                  >
                    <span className="ri" aria-hidden="true" />
                    <span>
                      <b>{t(lang, "revise.shorten")}</b>
                      <small className="block" style={{ color: "var(--ink-soft)" }}>
                        {t(lang, "revise.shortenHint")}
                      </small>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="srcopt !mt-0"
                    aria-pressed="false"
                    disabled={reviseBusy}
                    onClick={() => void startRevise("clarify")}
                  >
                    <span className="ri" aria-hidden="true" />
                    <span>
                      <b>{t(lang, "revise.clarify")}</b>
                      <small className="block" style={{ color: "var(--ink-soft)" }}>
                        {t(lang, "revise.clarifyHint")}
                      </small>
                    </span>
                  </button>
                  <div className="srcopt !mt-0">
                    <span className="ri" aria-hidden="true" />
                    <span className="flex-1">
                      <b>{t(lang, "revise.custom")}</b>
                      <input
                        className="field mt-2 w-full"
                        value={customInstruction}
                        maxLength={220}
                        placeholder={t(lang, "revise.customPlaceholder")}
                        aria-label={t(lang, "revise.custom")}
                        onChange={(e) => setCustomInstruction(e.target.value)}
                      />
                      <small
                        className="mt-1 block text-right font-mono2"
                        style={{
                          color:
                            Array.from(customInstruction).length > 200
                              ? "var(--danger)"
                              : "var(--ink-soft)",
                        }}
                      >
                        {Array.from(customInstruction).length}/200
                      </small>
                      <button
                        type="button"
                        className="btn-primary mt-2 !py-2 text-sm"
                        disabled={
                          reviseBusy ||
                          !customInstruction.trim() ||
                          Array.from(customInstruction).length > 200
                        }
                        onClick={() => void startRevise("custom", customInstruction.trim())}
                      >
                        <Sparkles size={15} /> {t(lang, "revise.send")}
                      </button>
                    </span>
                  </div>
                  <p className="text-xs" style={{ color: "var(--ink-soft)" }}>
                    {t(lang, "revise.contextNote")}
                  </p>
                </>
              )}
              {serverDeck.snapshot ? (
                <button type="button" className="btn-ghost" onClick={() => void undoRevision()}>
                  <Undo2 size={16} /> {t(lang, "revise.undoRevision")}
                </button>
              ) : null}
            </div>
          ) : null}
        </aside>
      </div>

      {toast ? (
        <div
          className="note fixed bottom-5 right-5 z-50 shadow-lg"
          role="status"
          style={{ maxWidth: 420 }}
        >
          <span className="flex-1">{toast.text}</span>
          {toast.actionLabel && toast.onAction ? (
            <button
              type="button"
              className="font-bold underline"
              style={{ color: "var(--accent-ink)" }}
              onClick={() => {
                toast.onAction?.();
                setToast(null);
              }}
            >
              {toast.actionLabel}
            </button>
          ) : null}
        </div>
      ) : null}

      {exportOpen ? (
        <ExportModal
          lang={lang}
          content={content}
          overflowIndices={overflowIndices}
          onClose={() => setExportOpen(false)}
          onGoToSlide={(i) => setCur(i)}
        />
      ) : null}
    </div>
  );
}

function TextField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <label className="block text-sm font-bold">
      {label}
      <input
        className="field mt-2 w-full"
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

function ItemsEditor({
  label,
  items,
  onChange,
  addLabel,
  removeLabel,
  minItems = 1,
  maxItems,
  fixedCount = false,
}: {
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
  addLabel: string;
  removeLabel: string;
  minItems?: number;
  maxItems?: number;
  fixedCount?: boolean;
}) {
  return (
    <div>
      <span className="text-sm font-bold">{label}</span>
      <div className="mt-2 grid gap-1.5">
        {items.map((item, i) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: list rows are position-based by design
            key={i}
            className="flex items-center gap-1.5"
          >
            <input
              className="field min-w-0 flex-1 !py-1.5"
              value={item}
              aria-label={`${label} ${i + 1}`}
              onChange={(e) => onChange(items.map((x, xi) => (xi === i ? e.target.value : x)))}
            />
            <button
              type="button"
              className="btn-ghost flex-none !px-2 !py-1.5"
              aria-label={removeLabel}
              disabled={fixedCount || items.length <= minItems}
              onClick={() => onChange(items.filter((_, xi) => xi !== i))}
            >
              <X size={14} />
            </button>
          </div>
        ))}
        {!fixedCount ? (
          <button
            type="button"
            className="btn-ghost justify-self-start !py-1.5 text-sm"
            disabled={maxItems !== undefined && items.length >= maxItems}
            onClick={() => onChange([...items, ""])}
          >
            <Plus size={14} /> {addLabel}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function DiffSummary({
  lang,
  base,
  suggestion,
}: {
  lang: Lang;
  base: DeckSlide;
  suggestion: DeckSlide;
}) {
  const afterSet = new Set(slideText(suggestion));
  const removed = slideText(base).filter((line) => !afterSet.has(line)).length;
  if (removed === 0) return null;
  return (
    <p className="text-sm font-bold" style={{ color: "var(--ink-soft)" }}>
      {t(lang, "revise.removed", { n: removed })}
    </p>
  );
}
