import type { CoreTemplateId } from "@azslides/shared";
import { Link, useNavigate } from "@tanstack/react-router";
import { type CSSProperties, useCallback, useEffect, useRef, useState } from "react";
import { apiGetDeck, type DeckContent } from "../api.ts";
import { Icon } from "../components/Icon.tsx";
import { LogoMark } from "../components/Logo.tsx";
import { SlidePreview } from "../components/SlidePreview.tsx";
import { LangSwitch } from "../components/ThemeToggle.tsx";
import { EXAMPLES } from "../examples.ts";
import { bi, t } from "../i18n.ts";
import { useSession } from "../session.tsx";

function fmtTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function PresenterPage() {
  const { lang, user } = useSession();
  const navigate = useNavigate();
  const search = new URLSearchParams(window.location.search);
  const initialSlide = Math.max(0, (Number(search.get("slide") ?? "1") || 1) - 1);
  const initialPresenter = search.get("view") === "presenter";
  const initialOverview = Boolean(search.get("ov"));
  const pinHud = Boolean(search.get("hud"));
  const cleanMode = Boolean(search.get("clean"));
  const keepHint = Boolean(search.get("hint"));
  const initialSecs = Math.max(0, Number(search.get("sec") ?? "0") || 0);

  const [content, setContent] = useState<DeckContent | null>(null);
  const [missing, setMissing] = useState(false);
  const [idx, setIdx] = useState(initialSlide);
  const [dir, setDir] = useState(1);
  const [presenter, setPresenter] = useState(initialPresenter);
  const [overview, setOverview] = useState(initialOverview);
  const [hintGone, setHintGone] = useState(cleanMode && !keepHint);
  const [idle, setIdle] = useState(false);
  const [secs, setSecs] = useState(initialSecs);
  const idxRef = useRef(idx);
  idxRef.current = idx;
  const mainRef = useRef<HTMLElement>(null);

  const id = window.location.pathname.split("/").filter(Boolean)[1] ?? "";
  const exampleParam = search.get("example");
  const exampleId =
    exampleParam && exampleParam in EXAMPLES ? (exampleParam as CoreTemplateId) : null;
  const isExample = exampleId !== null;

  useEffect(() => {
    document.body.classList.add("pg-present");
    return () => document.body.classList.remove("pg-present");
  }, []);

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
    if (!content) return;
    setIdx((cur) => Math.max(0, Math.min(content.slides.length - 1, cur)));
  }, [content]);

  useEffect(() => {
    const timer = window.setInterval(() => setSecs((s) => s + 1), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (cleanMode && !keepHint) return;
    const timer = window.setTimeout(() => setHintGone(true), keepHint ? 999999 : 3800);
    return () => window.clearTimeout(timer);
  }, [cleanMode, keepHint]);

  useEffect(() => {
    if (pinHud) {
      setIdle(false);
      return;
    }
    let timer = 0;
    const wake = () => {
      setIdle(false);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setIdle(true), 2600);
    };
    wake();
    window.addEventListener("mousemove", wake);
    window.addEventListener("keydown", wake);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("mousemove", wake);
      window.removeEventListener("keydown", wake);
    };
  }, [pinHud]);

  const total = content?.slides.length ?? 0;
  const go = useCallback(
    (next: number) => {
      const clamped = Math.max(0, Math.min(total - 1, next));
      if (clamped === idxRef.current) return;
      setDir(clamped > idxRef.current ? 1 : -1);
      setIdx(clamped);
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

  useEffect(() => {
    if (content) mainRef.current?.focus();
  }, [content]);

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
      <div className="pr grid place-items-center">
        <p className="flex items-center gap-2" style={{ color: "#a9a3c2" }}>
          <Icon name="loader-circle" className="spin" /> {t(lang, "common.loading")}
        </p>
      </div>
    );
  }

  const safeIdx = Math.max(0, Math.min(total - 1, idx));
  const slide = content.slides[safeIdx] ?? content.slides[0];
  const nextSlide = content.slides[safeIdx + 1];

  return (
    <main ref={mainRef} className={`pr${idle ? " idle" : ""}`} tabIndex={-1}>
      {!presenter ? (
        // biome-ignore lint/a11y/noStaticElementInteractions: click zones mirror global keyboard navigation
        // biome-ignore lint/a11y/useKeyWithClickEvents: keyboard navigation is registered on document
        <div
          className="aud"
          onClick={(e) => {
            if (overview) return;
            if ((e.target as HTMLElement).closest("button, a")) return;
            if (e.clientX > window.innerWidth / 3) go(safeIdx + 1);
            else go(safeIdx - 1);
          }}
        >
          {slide ? (
            <div
              className="aud-slide"
              style={{ "--anim": dir > 0 ? "pIn" : "pInB" } as CSSProperties}
            >
              <SlidePreview
                key={safeIdx}
                frame
                showOverflowLine={false}
                slide={slide}
                theme={content.template}
                themeTokens={content.themeTokens}
                n={safeIdx + 1}
                total={total}
              />
            </div>
          ) : null}
        </div>
      ) : (
        <div className="ptr">
          <div className="ptr-top">
            <span className="brand-lock">
              <LogoMark />
            </span>
            <b>{content.title}</b>
            <span
              className="badge"
              style={{ background: "rgba(255,255,255,.08)", color: "#d9d4ee" }}
            >
              <Icon name="lock" size="sm" />
              {t(lang, "present.onlyYou")}
            </span>
            <span className="clock mono" role="timer" aria-label="Timer">
              {fmtTime(secs)}
            </span>
          </div>
          <div className="ptr-grid">
            <div className="ptr-cur">
              <div className="lbl">
                {t(lang, "present.current")} ·{" "}
                <span>{t(lang, "present.position", { n: safeIdx + 1, total })}</span>
              </div>
              {slide ? (
                <SlidePreview
                  frame
                  showOverflowLine={false}
                  slide={slide}
                  theme={content.template}
                  themeTokens={content.themeTokens}
                  n={safeIdx + 1}
                  total={total}
                />
              ) : null}
              <div className="strip">
                {content.slides.map((s, i) => (
                  <button
                    // biome-ignore lint/suspicious/noArrayIndexKey: slide strip is position-based
                    key={i}
                    type="button"
                    className={i === safeIdx ? "on" : undefined}
                    aria-label={`${i + 1}. ${s.t}`}
                    aria-current={i === safeIdx ? "true" : undefined}
                    onClick={() => go(i)}
                  >
                    <SlidePreview
                      frame
                      showOverflowLine={false}
                      slide={s}
                      theme={content.template}
                      themeTokens={content.themeTokens}
                      n={i + 1}
                      total={total}
                    />
                  </button>
                ))}
              </div>
            </div>
            <div className="ptr-side">
              <div className="lbl">{t(lang, "present.nextSlide")}</div>
              <div>
                {nextSlide ? (
                  <SlidePreview
                    frame
                    showOverflowLine={false}
                    slide={nextSlide}
                    theme={content.template}
                    themeTokens={content.themeTokens}
                    n={safeIdx + 2}
                    total={total}
                  />
                ) : (
                  <div
                    style={{
                      aspectRatio: "16 / 9",
                      borderRadius: 8,
                      border: "1px dashed rgba(255,255,255,.2)",
                      display: "grid",
                      placeItems: "center",
                      color: "#8e88a8",
                    }}
                  >
                    {t(lang, "present.endOfDeck")}
                  </div>
                )}
              </div>
              <div className="lbl">
                <Icon name="message-square-text" size="sm" /> {t(lang, "present.notes")}
              </div>
              <div className="ptr-notes">
                {slide?.notes?.trim() ? slide.notes : t(lang, "present.noNotes")}
              </div>
            </div>
          </div>
        </div>
      )}

      {overview ? (
        <div className="ov">
          <div className="ov-grid">
            {content.slides.map((s, i) => (
              <button
                // biome-ignore lint/suspicious/noArrayIndexKey: overview grid is position-based
                key={i}
                type="button"
                className={i === safeIdx ? "on" : undefined}
                aria-label={`${i + 1}. ${s.t}`}
                onClick={() => {
                  go(i);
                  setOverview(false);
                }}
              >
                <span className="n">{i + 1}</span>
                <SlidePreview
                  frame
                  showOverflowLine={false}
                  slide={s}
                  theme={content.template}
                  themeTokens={content.themeTokens}
                  n={i + 1}
                  total={total}
                />
              </button>
            ))}
          </div>
        </div>
      ) : null}

      <div className="hud">
        <button type="button" className="hb" aria-label={t(lang, "present.exit")} onClick={exitTo}>
          <Icon name="x" />
        </button>
        <span className="sep" />
        <button
          type="button"
          className="hb"
          aria-label={t(lang, "present.prev")}
          disabled={safeIdx === 0}
          onClick={() => go(safeIdx - 1)}
        >
          <Icon name="chevron-left" />
        </button>
        <span className="mono hpos">{t(lang, "present.position", { n: safeIdx + 1, total })}</span>
        <button
          type="button"
          className="hb"
          aria-label={t(lang, "present.next")}
          disabled={safeIdx >= total - 1}
          onClick={() => go(safeIdx + 1)}
        >
          <Icon name="chevron-right" />
        </button>
        <span className="sep" />
        <button
          type="button"
          className={`hb${overview ? " on" : ""}`}
          aria-label={t(lang, "present.overview")}
          aria-pressed={overview}
          onClick={() => setOverview((o) => !o)}
        >
          <Icon name="layout-grid" />
        </button>
        <button
          type="button"
          className={`hb${presenter ? " on" : ""}`}
          aria-label={t(lang, "present.presenterView")}
          aria-pressed={presenter}
          onClick={() => setPresenter((p) => !p)}
        >
          <Icon name="panel-left" />
        </button>
        <button
          type="button"
          className="hb"
          aria-label={t(lang, "present.fullscreen")}
          onClick={toggleFullscreen}
        >
          <Icon name="maximize" />
        </button>
        <span className="sep" />
        <LangSwitch />
      </div>

      <div className="prog">
        <i style={{ width: `${total > 0 ? ((safeIdx + 1) / total) * 100 : 0}%` }} />
      </div>

      <div className={`hint${hintGone ? " gone" : ""}`}>
        <Icon name="keyboard" />
        <span>
          <kbd className="kbd">←</kbd> <kbd className="kbd">→</kbd>{" "}
          {bi(lang, "navigate", "navigasi")} · <kbd className="kbd">P</kbd>{" "}
          {bi(lang, "presenter view", "tampilan presenter")} · <kbd className="kbd">O</kbd>{" "}
          {bi(lang, "all slides", "semua slide")} · <kbd className="kbd">Esc</kbd>{" "}
          {bi(lang, "exit", "keluar")}
        </span>
      </div>
    </main>
  );
}
