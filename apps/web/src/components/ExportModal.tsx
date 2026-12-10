import { AlertTriangle, Check, Download, Loader2, Presentation, X } from "lucide-react";
import { useState } from "react";
import type { DeckContent } from "../api.ts";
import { type Lang, t } from "../i18n.ts";
import { downloadDeckPptx } from "../pptx-download.ts";

export function ExportModal({
  lang,
  content,
  overflowIndices,
  onClose,
  onGoToSlide,
}: {
  lang: Lang;
  content: DeckContent;
  overflowIndices: number[];
  onClose: () => void;
  onGoToSlide: (index: number) => void;
}) {
  const [confirmOverflow, setConfirmOverflow] = useState(false);
  const [state, setState] = useState<"idle" | "busy" | "done" | "failed">("idle");
  const blocked = overflowIndices.length > 0 && !confirmOverflow;

  const run = async () => {
    setState("busy");
    try {
      await downloadDeckPptx(content);
      setState("done");
    } catch {
      setState("failed");
    }
  };

  return (
    <div
      className="modalwrap"
      role="dialog"
      aria-modal="true"
      aria-label={t(lang, "export.title")}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="card w-full max-w-lg p-6">
        <div className="flex items-start gap-3">
          <span
            className="grid h-11 w-11 flex-none place-items-center rounded-xl"
            style={{ background: "var(--accent-soft)", color: "var(--accent-ink)" }}
          >
            <Download size={20} />
          </span>
          <div className="min-w-0 flex-1">
            <h3 className="text-lg font-extrabold">{t(lang, "export.title")}</h3>
            <p className="text-sm" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "export.body")}
            </p>
          </div>
          <button
            type="button"
            className="btn-ghost !px-2 !py-1"
            aria-label={t(lang, "export.close")}
            onClick={onClose}
          >
            <X size={17} />
          </button>
        </div>

        <div
          className="srcopt !mt-4"
          style={{ borderColor: "var(--accent)", boxShadow: "0 0 0 2px var(--accent-soft)" }}
        >
          <span className="ri" aria-hidden="true" />
          <span>
            <b className="flex items-center gap-2">
              <Presentation size={17} /> {t(lang, "export.pptxTitle")}
            </b>
            <small className="mt-1 block" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "export.pptxBody")}
            </small>
            <small className="mt-1 block" style={{ color: "var(--ink-soft)" }}>
              {t(lang, "export.allSlides")}
            </small>
          </span>
        </div>

        {overflowIndices.length > 0 ? (
          <div className="note warn mt-4">
            <AlertTriangle size={18} className="flex-none" />
            <div className="flex-1">
              <p>{t(lang, "export.overflowBody")}</p>
              <ul className="mt-2 grid gap-1">
                {overflowIndices.map((i) => (
                  <li key={i} className="flex items-center gap-2">
                    <span>{t(lang, "export.overflowSlide", { n: i + 1 })}</span>
                    <button
                      type="button"
                      className="font-bold underline"
                      style={{ color: "var(--accent-ink)" }}
                      onClick={() => {
                        onGoToSlide(i);
                        onClose();
                      }}
                    >
                      {t(lang, "export.goSlide", { n: i + 1 })} →
                    </button>
                  </li>
                ))}
              </ul>
              <label className="mt-3 flex cursor-pointer items-center gap-2 font-bold">
                <input
                  type="checkbox"
                  checked={confirmOverflow}
                  onChange={(e) => setConfirmOverflow(e.target.checked)}
                />
                {t(lang, "export.confirmAnyway")}
              </label>
            </div>
          </div>
        ) : null}

        {state === "failed" ? (
          <p className="note err mt-4" role="alert">
            {t(lang, "export.failed")}
          </p>
        ) : null}
        {state === "done" ? (
          <p className="note mt-4">
            <Check size={18} className="flex-none" /> {t(lang, "export.done")}
          </p>
        ) : null}
        <p className="mt-4 text-sm" style={{ color: "var(--ink-soft)" }}>
          {t(lang, "export.fontNote")}
        </p>

        <div className="mt-5 flex justify-end gap-3">
          <button type="button" className="btn-ghost" onClick={onClose}>
            {t(lang, "export.close")}
          </button>
          <button
            type="button"
            className="btn-primary"
            disabled={blocked || state === "busy"}
            onClick={() => void run()}
          >
            {state === "busy" ? <Loader2 size={17} className="spin" /> : <Download size={17} />}
            {state === "failed"
              ? t(lang, "common.retry")
              : state === "busy"
                ? t(lang, "export.preparing")
                : t(lang, "export.button")}
          </button>
        </div>
      </div>
    </div>
  );
}
