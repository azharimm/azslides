import pitchBg from "@azslides/pptx/src/assets/bg-pitch.png?inline";
import technicalBg from "@azslides/pptx/src/assets/bg-technical.png?inline";
import {
  type DeckDocument,
  SAMPLE_DECK_EN,
  SAMPLE_DECK_ID,
  type TemplateId,
} from "@azslides/shared";
import { Link } from "@tanstack/react-router";
import { Download } from "lucide-react";
import { useMemo, useState } from "react";
import { SlidePreview } from "../components/SlidePreview.tsx";
import { TEMPLATE_NAMES, TEMPLATE_ORDER } from "../examples.ts";
import { type Lang, t } from "../i18n.ts";
import { useSession } from "../session.tsx";

export function PreviewPage() {
  const { lang } = useSession();
  const [template, setTemplate] = useState<TemplateId>("minimal");
  const [deckLang, setDeckLang] = useState<Lang>("id");
  const [idx, setIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [overflowMap, setOverflowMap] = useState<Record<number, boolean>>({});

  const baseDeck: DeckDocument = deckLang === "id" ? SAMPLE_DECK_ID : SAMPLE_DECK_EN;
  const deck: DeckDocument = useMemo(() => ({ ...baseDeck, template }), [baseDeck, template]);
  const slide = deck.slides[idx] ?? deck.slides[0];
  const overflowCount = Object.values(overflowMap).filter(Boolean).length;

  const download = async () => {
    setBusy(true);
    setFailed(false);
    try {
      // Lazy-load the PPTX engine so it stays out of the initial bundle.
      const { deckToPptxBytes, slugifyTitle } = await import("@azslides/pptx");
      const bytes = await deckToPptxBytes(deck, {
        bgData: { pitch: pitchBg, technical: technicalBg },
      });
      const blob = new Blob([bytes.buffer as ArrayBuffer], {
        type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${slugifyTitle(deck.title)}.pptx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const setOverflow = (i: number, over: boolean) =>
    setOverflowMap((m) => (m[i] === over ? m : { ...m, [i]: over }));

  return (
    <div className="mx-auto max-w-6xl px-4 py-10">
      <h1 className="text-3xl font-extrabold">{t(lang, "preview.title")}</h1>
      <p className="mt-2 max-w-3xl" style={{ color: "var(--ink-soft)" }}>
        {t(lang, "preview.body")}
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <label className="text-sm font-bold">
          {t(lang, "lang.deck")}{" "}
          <select
            className="field ml-1"
            value={deckLang}
            onChange={(e) => {
              setDeckLang(e.target.value as Lang);
              setIdx(0);
              setOverflowMap({});
            }}
          >
            <option value="id">Bahasa Indonesia</option>
            <option value="en">English</option>
          </select>
        </label>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Template">
          {TEMPLATE_ORDER.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={template === id}
              onClick={() => setTemplate(id)}
              className="rounded-lg px-3 py-1.5 text-sm font-bold"
              style={{
                background: template === id ? "var(--accent)" : "var(--card)",
                color: template === id ? "#fff" : "var(--ink-soft)",
                border: "1px solid var(--line-strong)",
              }}
            >
              {TEMPLATE_NAMES[id][lang]}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[220px_1fr]">
        <div className="grid grid-cols-4 gap-2 lg:grid-cols-1">
          {deck.slides.map((s, i) => (
            <button
              key={`${s.ly}-${s.t}`}
              type="button"
              onClick={() => setIdx(i)}
              aria-current={i === idx}
              className="text-left"
              style={{ outline: i === idx ? "3px solid var(--accent)" : "none", borderRadius: 10 }}
            >
              <SlidePreview
                slide={s}
                theme={template}
                n={i + 1}
                total={deck.slides.length}
                onOverflow={(over) => setOverflow(i, over)}
              />
            </button>
          ))}
        </div>

        <div>
          <SlidePreview
            slide={slide}
            theme={template}
            n={idx + 1}
            total={deck.slides.length}
            showOverflowBadge
          />
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              className="btn-ghost"
              disabled={idx === 0}
              onClick={() => setIdx(idx - 1)}
            >
              ← {t(lang, "preview.prev")}
            </button>
            <button
              type="button"
              className="btn-ghost"
              disabled={idx === deck.slides.length - 1}
              onClick={() => setIdx(idx + 1)}
            >
              {t(lang, "preview.next")} →
            </button>
            <button
              type="button"
              className="btn-primary ml-auto"
              disabled={busy}
              onClick={() => void download()}
            >
              <Download size={18} />
              {busy ? t(lang, "preview.generating") : t(lang, "preview.download")}
            </button>
          </div>
          {overflowCount > 0 ? (
            <p className="mt-3 text-sm font-bold" style={{ color: "var(--danger)" }}>
              ⚠ {t(lang, "preview.overflowCount", { n: overflowCount })}
            </p>
          ) : null}
          {failed ? (
            <p className="mt-3 text-sm font-bold" style={{ color: "var(--danger)" }}>
              {t(lang, "preview.failed")}
            </p>
          ) : null}
          <p className="mt-3 text-sm" style={{ color: "var(--ink-soft)" }}>
            {t(lang, "preview.note")} ·{" "}
            <Link to="/templates" style={{ color: "var(--accent-ink)" }}>
              {t(lang, "landing.ctaTemplates")}
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
