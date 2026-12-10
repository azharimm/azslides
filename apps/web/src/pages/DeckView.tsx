import { Link } from "@tanstack/react-router";
import { ArrowLeft, Download, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { apiGetDeck, type DeckInfo } from "../api.ts";
import { SlidePreview } from "../components/SlidePreview.tsx";
import { t } from "../i18n.ts";
import { downloadDeckPptx } from "../pptx-download.ts";
import { useSession } from "../session.tsx";

/** Minimal ready-deck preview (Phase 4). Full editor arrives in Phase 5. */
export function DeckViewPage() {
  const { lang, user } = useSession();
  const [deck, setDeck] = useState<DeckInfo | null>(null);
  const [missing, setMissing] = useState(false);
  const [idx, setIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [overflowMap, setOverflowMap] = useState<Record<number, boolean>>({});

  const id = window.location.pathname.split("/").filter(Boolean)[1] ?? "";

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    void (async () => {
      try {
        const { deck: loaded } = await apiGetDeck(id);
        if (cancelled) return;
        if (loaded.status === "ready" && loaded.content) {
          setDeck(loaded);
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
  }, [id]);

  const download = async () => {
    if (!deck?.content) return;
    setBusy(true);
    setFailed(false);
    try {
      await downloadDeckPptx(deck.content);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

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

  if (missing || (deck && !deck.content)) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14">
        <p className="card p-6">{t(lang, "deck.notFound")}</p>
        <Link to="/dashboard" className="btn-ghost mt-5 inline-flex">
          <ArrowLeft size={16} /> {t(lang, "deck.backDashboard")}
        </Link>
      </div>
    );
  }

  if (!deck?.content) {
    return (
      <div className="mx-auto max-w-xl px-4 py-14">
        <p className="flex items-center gap-2" style={{ color: "var(--ink-soft)" }}>
          <Loader2 size={18} className="spin" /> {t(lang, "common.loading")}
        </p>
      </div>
    );
  }

  const content = deck.content;
  const slide = content.slides[idx] ?? content.slides[0];
  const overflowCount = Object.values(overflowMap).filter(Boolean).length;

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <Link to="/dashboard" className="font-bold" style={{ color: "var(--accent-ink)" }}>
        <ArrowLeft size={16} className="mr-1 inline" />
        {t(lang, "deck.backDashboard")}
      </Link>
      <h1 className="mt-3 text-3xl font-extrabold">{content.title}</h1>
      <p className="mt-2 max-w-3xl" style={{ color: "var(--ink-soft)" }}>
        {t(lang, "deck.editorNote")}
      </p>

      <div className="mt-6 grid gap-5 lg:grid-cols-[220px_1fr]">
        <div className="grid grid-cols-4 gap-2 lg:grid-cols-1">
          {content.slides.map((s, i) => (
            <button
              // biome-ignore lint/suspicious/noArrayIndexKey: static slide order
              key={`${s.ly}-${i}`}
              type="button"
              onClick={() => setIdx(i)}
              aria-current={i === idx}
              className="text-left"
              style={{ outline: i === idx ? "3px solid var(--accent)" : "none", borderRadius: 10 }}
            >
              <SlidePreview
                slide={s}
                theme={content.template}
                n={i + 1}
                total={content.slides.length}
                onOverflow={(over) =>
                  setOverflowMap((m) => (m[i] === over ? m : { ...m, [i]: over }))
                }
              />
            </button>
          ))}
        </div>
        <div>
          {slide ? (
            <SlidePreview
              slide={slide}
              theme={content.template}
              n={idx + 1}
              total={content.slides.length}
              showOverflowBadge
            />
          ) : null}
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn-ghost"
              disabled={idx === 0}
              onClick={() => setIdx(idx - 1)}
            >
              ← {t(lang, "deck.prev")}
            </button>
            <button
              type="button"
              className="btn-ghost"
              disabled={idx === content.slides.length - 1}
              onClick={() => setIdx(idx + 1)}
            >
              {t(lang, "deck.next")} →
            </button>
            <button
              type="button"
              className="btn-primary ml-auto"
              disabled={busy}
              onClick={() => void download()}
            >
              {busy ? <Loader2 size={18} className="spin" /> : <Download size={18} />}
              {busy ? t(lang, "deck.generating") : t(lang, "deck.download")}
            </button>
          </div>
          {overflowCount > 0 ? (
            <p className="mt-3 text-sm font-bold" style={{ color: "var(--danger)" }}>
              ⚠ {t(lang, "preview.overflowCount", { n: overflowCount })}
            </p>
          ) : null}
          {failed ? (
            <p className="mt-3 text-sm font-bold" style={{ color: "var(--danger)" }}>
              {t(lang, "deck.exportFailed")}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  );
}
