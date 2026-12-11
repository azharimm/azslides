import { Link } from "@tanstack/react-router";
import { Fragment } from "react";
import { Wordmark } from "../components/Logo.tsx";
import { SlidePreview } from "../components/SlidePreview.tsx";
import {
  AUTH_ID_SLIDES,
  CORE_TEMPLATE_ORDER,
  LAYOUT_LABELS,
  TEMPLATE_DESC,
  TEMPLATE_NAMES,
} from "../examples.ts";
import { bi } from "../i18n.ts";
import { useSession } from "../session.tsx";

/**
 * Template showcase matrix (design templates.html): one sample deck whose
 * layout changes per row, rendered across all five templates as columns.
 * Template selection itself happens in /new, so there is no per-cell CTA.
 */
export function TemplatesPage() {
  const { lang } = useSession();
  const L = (en: string, id: string) => bi(lang, en, id);
  const slides = AUTH_ID_SLIDES;

  return (
    <main className="tshow">
      <header className="ts-hd">
        <Link className="brand" to="/" aria-label="AzSlides">
          <Wordmark />
        </Link>
        <div>
          <span className="eyebrow">
            {L("Template showcase · same sample deck", "Showcase template · deck contoh yang sama")}
          </span>
          <h1>
            {L("Five built-in templates, every layout", "Lima template bawaan, semua layout")}
          </h1>
          <p className="muted">
            {L(
              "Each column is one visual template. Rows follow one deck whose layout changes per slide: cover, bullets, diagram, code, two columns, bullets, quote, closing. Layout choice (Auto by default) is separate from the template. Placeholder content.",
              "Tiap kolom adalah satu template visual. Baris mengikuti satu deck yang layout-nya berganti tiap slide: cover, poin, diagram, kode, dua kolom, poin, kutipan, penutup. Pilihan layout (default Otomatis) terpisah dari template. Isi placeholder.",
            )}
          </p>
        </div>
      </header>
      <div className="ts-grid">
        <div className="ts-rowlab" aria-hidden="true" />
        {CORE_TEMPLATE_ORDER.map((t) => (
          <div className="ts-colhd" key={t}>
            <b>{TEMPLATE_NAMES[t][lang]}</b>
            <small>{TEMPLATE_DESC[t][lang]}</small>
          </div>
        ))}
        {slides.map((s, i) => (
          <Fragment key={s.t}>
            <div className="ts-rowlab">
              <span className="mono">{String(i + 1).padStart(2, "0")}</span>
              {LAYOUT_LABELS[s.ly]?.[lang] ?? s.ly}
            </div>
            {CORE_TEMPLATE_ORDER.map((t) => (
              <div className="ts-cell" key={t}>
                <SlidePreview frame slide={s} theme={t} n={i + 1} total={slides.length} />
              </div>
            ))}
          </Fragment>
        ))}
      </div>
    </main>
  );
}
