import type { TemplateId } from "@azslides/shared";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  ChevronLeft,
  ChevronRight,
  LayoutGrid,
  Loader2,
  Maximize,
  PanelLeft,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { apiGetDeck, type DeckContent } from "../api.ts";
import { SlidePreview } from "../components/SlidePreview.tsx";
import { EXAMPLES } from "../examples.ts";
import { t } from "../i18n.ts";
import { useSession } from "../session.tsx";

function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function PresenterPage() {
  const { lang, user } = useSession();
  const navigate = useNavigate();
  const [content, setContent] = useState<DeckContent | null>(null);
  const [missing, setMissing] = useState(false);
  const [idx, setIdx] = useState(0);
  const [presenter, setPresenter] = useState(false);
  const [overview, setOverview] = useState(false);
  const [hintVisible, setHintVisible] = useState(true);
  const [secs, setSecs] = useState(0);
  const idxRef = useRef(0);
  idxRef.current = idx;

  const id = window.location.pathname.split("/").filter(Boolean)[1] ?? "";
  const search = new URLSearchParams(window.location.search);
  const exampleParam = search.get("example");
  const exampleId = exampleParam && exampleParam in EXAMPLES ? (exampleParam as TemplateId) : null;
  const isExample = exampleId !== null;

  useEffect(() => {
    if (exampleId) {
      const data = EXAMPLES[exampleId];
      setContent({
        title: data.title,
        dlang: data.lang,
        template: exampleId,
        layoutMode: "auto",
        slides: data.slides,
      });
      return;
    }
    if (exampleParam && !exampleId) {
      setMissing(true);
      return;
    }
    if (!id) return;
    let cancelled = false;
    void (async () => {
      try {
        const { deck } = await apiGetDeck(id);
        if (cancelled) return;
        if (deck.status === "ready" && deck.content) {
          setContent(deck.content);
        } else {
          setMissing(true);
        }
      } catch {
        if (!cancelled) setMissing(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, exampleId, exampleParam]);

  useEffect(() => {
    const timer = window.setInterval(() => setSecs((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => setHintVisible(false), 4200);
    return () => window.clearTimeout(timer);
  }, []);

  const total = content?.slides.length ?? 0;
  const go = useCallback(
    (next: number) => {
      setIdx(Math.max(0, Math.min(total - 1, next)));
    },
    [total],
  );

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      void document.exitFullscreen().catch(() => undefined);
    } else {
      document.documentElement.requestFullscreen?.().catch(() => undefined);
    }
  }, []);

  const exitTo = useCallback(() => {
    if (isExample) void navigate({ to: "/templates" });
    else void navigate({ to: "/deck/$id", params: { id } });
  }, [isExample, navigate, id]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      const k = e.key;
      if (["ArrowRight", "ArrowDown", " ", "PageDown", "Enter"].includes(k)) {
        e.preventDefault();
        go(idxRef.current + 1);
      } else if (["ArrowLeft", "ArrowUp", "PageUp", "Backspace"].includes(k)) {
        e.preventDefault();
        go(idxRef.current - 1);
      } else if (k === "Home") {
        go(0);
      } else if (k === "End") {
        go(total - 1);
      } else if (k === "p" || k === "P") {
        setPresenter((p) => !p);
      } else if (k === "o" || k === "O") {
        setOverview((o) => !o);
      } else if (k === "f" || k === "F") {
        toggleFullscreen();
      } else if (k === "Escape") {
        if (overview) {
          setOverview(false);
        } else {
          exitTo();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [go, total, overview, toggleFullscreen, exitTo]);

  if (!user && !isExample) {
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
          {t(lang, "deck.backDashboard")}
        </Link>
      </div>
    );
  }

  if (!content) {
    return (
      <div className="grid min-h-screen place-items-center">
        <p className="flex items-center gap-2" style={{ color: "var(--ink-soft)" }}>
          <Loader2 size={18} className="spin" /> {t(lang, "common.loading")}
        </p>
      </div>
    );
  }

  const slide = content.slides[idx] ?? content.slides[0];
  const nextSlide = content.slides[idx + 1];

  const hudBtn =
    "grid h-10 w-10 place-items-center rounded-full text-white/85 transition hover:bg-white/15 hover:text-white";

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: click zones mirror the global keyboard navigation
    // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard navigation is registered on document
    <div
      className="relative min-h-screen"
      style={{ background: "#100e1a", color: "#f3f1f9" }}
      onClick={(e) => {
        if (presenter || overview) return;
        if ((e.target as HTMLElement).closest("button, a")) return;
        const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
        const x = e.clientX - rect.left;
        if (x > rect.width / 3) go(idx + 1);
        else go(idx - 1);
      }}
    >
      <div
        className="fixed left-0 top-0 z-40 h-1 w-full"
        style={{ background: "rgba(255,255,255,.12)" }}
      >
        <div
          className="h-full"
          style={{
            width: `${total > 0 ? ((idx + 1) / total) * 100 : 0}%`,
            background: "linear-gradient(90deg,#7c3aed,#f59e0b)",
            transition: "width .3s ease",
          }}
        />
      </div>

      {!presenter ? (
        <main className="mx-auto flex min-h-screen w-full max-w-6xl items-center px-4 py-10">
          {slide ? (
            <div className="w-full shadow-2xl">
              <SlidePreview slide={slide} theme={content.template} n={idx + 1} total={total} />
            </div>
          ) : null}
        </main>
      ) : (
        <main className="mx-auto w-full max-w-7xl px-4 pb-28 pt-8">
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="min-w-0 flex-1 truncate text-xl font-extrabold">{content.title}</h1>
            <span
              className="badge"
              style={{
                background: "rgba(255,255,255,.1)",
                color: "#ddd6fe",
                borderColor: "transparent",
              }}
            >
              {t(lang, "present.onlyYou")}
            </span>
            <span className="font-mono2 text-lg font-bold" role="timer" aria-label="Timer">
              {fmtTime(secs)}
            </span>
          </div>
          <div className="mt-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
            <div>
              <p className="text-sm font-bold" style={{ color: "#a78bfa" }}>
                {t(lang, "present.current")} · {t(lang, "present.position", { n: idx + 1, total })}
              </p>
              <div className="mt-2 shadow-2xl">
                {slide ? (
                  <SlidePreview slide={slide} theme={content.template} n={idx + 1} total={total} />
                ) : null}
              </div>
              <div className="mt-4 flex gap-2 overflow-x-auto pb-2">
                {content.slides.map((s, i) => (
                  <button
                    // biome-ignore lint/suspicious/noArrayIndexKey: slide strip is position-based
                    key={i}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      go(i);
                    }}
                    aria-label={`${i + 1}. ${s.t}`}
                    aria-current={i === idx}
                    className="w-36 flex-none"
                    style={{ outline: i === idx ? "3px solid #a78bfa" : "none", borderRadius: 8 }}
                  >
                    <SlidePreview slide={s} theme={content.template} n={i + 1} total={total} />
                  </button>
                ))}
              </div>
            </div>
            <div className="grid gap-4">
              <div>
                <p className="text-sm font-bold" style={{ color: "#a78bfa" }}>
                  {t(lang, "present.nextSlide")}
                </p>
                <div className="mt-2">
                  {nextSlide ? (
                    <SlidePreview
                      slide={nextSlide}
                      theme={content.template}
                      n={idx + 2}
                      total={total}
                    />
                  ) : (
                    <div
                      className="grid aspect-video place-items-center rounded-xl border border-dashed text-sm"
                      style={{ borderColor: "rgba(255,255,255,.25)", color: "#a5a0b8" }}
                    >
                      {t(lang, "present.endOfDeck")}
                    </div>
                  )}
                </div>
              </div>
              <div>
                <p className="text-sm font-bold" style={{ color: "#a78bfa" }}>
                  {t(lang, "present.notes")}
                </p>
                <p
                  className="mt-2 whitespace-pre-wrap rounded-xl p-4 text-sm leading-relaxed"
                  style={{ background: "rgba(255,255,255,.07)" }}
                >
                  {slide?.notes?.trim() ? slide.notes : t(lang, "present.noNotes")}
                </p>
              </div>
            </div>
          </div>
        </main>
      )}

      {overview ? (
        <div
          className="fixed inset-0 z-30 overflow-y-auto p-6"
          style={{ background: "rgba(10,8,20,.92)" }}
        >
          <div className="mx-auto grid max-w-6xl gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {content.slides.map((s, i) => (
              <button
                // biome-ignore lint/suspicious/noArrayIndexKey: overview grid is position-based
                key={i}
                type="button"
                onClick={() => {
                  go(i);
                  setOverview(false);
                }}
                aria-label={`${i + 1}. ${s.t}`}
                className="relative text-left"
                style={{ outline: i === idx ? "3px solid #a78bfa" : "none", borderRadius: 10 }}
              >
                <span className="absolute left-2 top-2 z-10 rounded bg-black/60 px-2 py-0.5 font-mono2 text-xs font-bold text-white">
                  {i + 1}
                </span>
                <SlidePreview slide={s} theme={content.template} n={i + 1} total={total} />
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div
        className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-1 rounded-full px-2 py-1.5 shadow-2xl"
        style={{ background: "rgba(20,16,38,.88)", backdropFilter: "blur(8px)" }}
      >
        <button
          type="button"
          className={hudBtn}
          aria-label={t(lang, "present.exit")}
          onClick={exitTo}
        >
          <X size={19} />
        </button>
        <span className="mx-1 h-6 w-px" style={{ background: "rgba(255,255,255,.18)" }} />
        <button
          type="button"
          className={hudBtn}
          aria-label={t(lang, "present.prev")}
          disabled={idx === 0}
          onClick={() => go(idx - 1)}
        >
          <ChevronLeft size={20} />
        </button>
        <span className="min-w-16 text-center font-mono2 text-sm font-bold">
          {t(lang, "present.position", { n: idx + 1, total })}
        </span>
        <button
          type="button"
          className={hudBtn}
          aria-label={t(lang, "present.next")}
          disabled={idx >= total - 1}
          onClick={() => go(idx + 1)}
        >
          <ChevronRight size={20} />
        </button>
        <span className="mx-1 h-6 w-px" style={{ background: "rgba(255,255,255,.18)" }} />
        <button
          type="button"
          className={hudBtn}
          style={overview ? { background: "rgba(167,139,250,.35)" } : undefined}
          aria-label={t(lang, "present.overview")}
          aria-pressed={overview}
          onClick={() => setOverview((o) => !o)}
        >
          <LayoutGrid size={18} />
        </button>
        <button
          type="button"
          className={hudBtn}
          style={presenter ? { background: "rgba(167,139,250,.35)" } : undefined}
          aria-label={t(lang, "present.presenterView")}
          aria-pressed={presenter}
          onClick={() => setPresenter((p) => !p)}
        >
          <PanelLeft size={18} />
        </button>
        <button
          type="button"
          className={hudBtn}
          aria-label={t(lang, "present.fullscreen")}
          onClick={toggleFullscreen}
        >
          <Maximize size={18} />
        </button>
      </div>

      {hintVisible ? (
        <p
          className="fixed bottom-6 left-5 z-40 hidden text-xs md:block"
          style={{ color: "rgba(203,196,230,.75)" }}
        >
          {t(lang, "present.hint")}
        </p>
      ) : null}
    </div>
  );
}
