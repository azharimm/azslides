import { useEffect, useState } from "react";
import type { DeckContent } from "../api.ts";
import { type Lang, t } from "../i18n.ts";
import { downloadDeckPptx, type PptxExportResult, triggerPptxDownload } from "../pptx-download.ts";
import { Icon } from "./Icon.tsx";
import { Modal } from "./Modal.tsx";

type ExportPhase = "choose" | "progress" | "done" | "error";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = Math.round(bytes / 1024);
  if (kb < 1024) return `${kb} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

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
  const [phase, setPhase] = useState<ExportPhase>("choose");
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<PptxExportResult | null>(null);
  const blocked = overflowIndices.length > 0 && !confirmOverflow;
  const totalSlides = content.slides.length;

  useEffect(() => {
    if (phase !== "progress") return;
    const started = performance.now();
    const timer = window.setInterval(() => {
      const elapsed = performance.now() - started;
      const pct = Math.min(92, Math.round((elapsed / 650) * 92));
      setProgress((prev) => (pct > prev ? pct : prev));
    }, 60);
    return () => window.clearInterval(timer);
  }, [phase]);

  const run = async () => {
    setPhase("progress");
    setProgress(12);
    try {
      const minVisualMs = window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches
        ? 50
        : 650;
      const [built] = await Promise.all([
        downloadDeckPptx(content),
        new Promise((r) => window.setTimeout(r, minVisualMs)),
      ]);
      setProgress(100);
      setResult(built);
      setPhase("done");
    } catch {
      setPhase("error");
    }
  };

  if (phase === "progress") {
    const activeSlides = Math.min(
      totalSlides,
      Math.max(1, Math.ceil((progress / 100) * totalSlides)),
    );
    const stageText =
      progress < 85
        ? t(lang, "export.stageBuild", { n: activeSlides, total: totalSlides })
        : t(lang, "export.stagePack");
    return (
      <Modal
        wide
        sticky
        onClose={onClose}
        icon="loader-circle"
        iconClass="busy"
        title={t(lang, "export.exporting")}
        subtitle={stageText}
      >
        <div className="bar shine">
          <i style={{ "--p": `${progress}%` } as React.CSSProperties} />
        </div>
        <div
          className="pages"
          style={{ gridTemplateColumns: `repeat(${totalSlides}, minmax(0, 1fr))` }}
        >
          {content.slides.map((s, i) => (
            <span
              // biome-ignore lint/suspicious/noArrayIndexKey: slide order tiles
              key={`${s.ly}-${i}`}
              className={`pg${i < activeSlides ? " on" : ""}`}
            />
          ))}
        </div>
        <p className="tiny muted">{t(lang, "export.keepEditing")}</p>
      </Modal>
    );
  }

  if (phase === "done" && result) {
    return (
      <Modal
        wide
        showClose
        closeLabel={t(lang, "export.close")}
        onClose={onClose}
        icon="circle-check"
        iconClass="ok"
        title={t(lang, "export.doneTitle")}
        subtitle={t(lang, "export.doneSubtitle")}
      >
        <div className="files">
          <div className="file">
            <span
              className="fi"
              style={{
                width: 40,
                height: 40,
                borderRadius: 11,
                display: "grid",
                placeItems: "center",
                background: "var(--accent-soft)",
                color: "var(--accent)",
              }}
            >
              <Icon name="presentation" />
            </span>
            <div>
              <div className="mono">{result.filename}</div>
              <div className="tiny muted">
                {t(lang, "export.slidesSize", {
                  n: totalSlides,
                  size: formatBytes(result.sizeBytes),
                })}
              </div>
            </div>
            <button
              className="btn sm primary"
              type="button"
              onClick={() => triggerPptxDownload(result.bytes, result.filename)}
            >
              <Icon name="download" size="sm" />
              {t(lang, "export.download")}
            </button>
          </div>
        </div>
        <div className="note">
          <Icon name="info" />
          <div className="small">{t(lang, "export.doneNote")}</div>
        </div>
      </Modal>
    );
  }

  if (phase === "error") {
    return (
      <Modal
        wide
        showClose
        closeLabel={t(lang, "export.close")}
        onClose={onClose}
        icon="circle-alert"
        iconClass="err"
        title={t(lang, "export.errorTitle")}
        subtitle={t(lang, "export.errorSubtitle")}
        footer={
          <>
            <button type="button" className="btn" onClick={onClose}>
              {t(lang, "export.close")}
            </button>
            <button type="button" className="btn primary" onClick={() => void run()}>
              <Icon name="rotate-ccw" />
              {t(lang, "export.tryAgain")}
            </button>
          </>
        }
      >
        <div className="note">
          <Icon name="info" />
          <div>{t(lang, "export.errorNote")}</div>
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      wide
      showClose
      closeLabel={t(lang, "export.close")}
      onClose={onClose}
      icon="download"
      title={t(lang, "export.title")}
      subtitle={t(lang, "export.body")}
      footer={
        <>
          <button type="button" className="btn" onClick={onClose}>
            {t(lang, "export.cancel")}
          </button>
          <button
            type="button"
            className={`btn primary${blocked ? " is-disabled" : ""}`}
            disabled={blocked}
            onClick={() => void run()}
          >
            <Icon name="download" />
            {t(lang, "export.button")}
          </button>
        </>
      }
    >
      <div className="exopts">
        <button type="button" className="exo" aria-pressed="true" style={{ cursor: "default" }}>
          <span className="fi zip">
            <Icon name="presentation" size="lg" />
          </span>
          <span>
            <b>{t(lang, "export.pptxTitle")}</b>
            <small>{t(lang, "export.pptxBody")}</small>
            <small className="mono">{t(lang, "export.allSlides")}</small>
          </span>
          <span className="cb" aria-hidden="true">
            <Icon name="check" />
          </span>
        </button>
      </div>

      {overflowIndices.length > 0 ? (
        <div className="note warn">
          <Icon name="triangle-alert" />
          <div>
            <b>
              {t(lang, "export.overflowSlidesTitle", {
                list: overflowIndices.map((i) => i + 1).join(", "),
              })}
            </b>{" "}
            {t(lang, "export.overflowBody")}
            <div className="acts">
              {overflowIndices.map((i) => (
                <button
                  key={i}
                  className="btn sm"
                  type="button"
                  onClick={() => {
                    onGoToSlide(i);
                    onClose();
                  }}
                >
                  {t(lang, "export.goSlide", { n: i + 1 })}
                </button>
              ))}
            </div>
            <label className="check small" style={{ marginTop: 10 }}>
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

      <p className="tiny muted">
        <Icon name="info" size="sm" /> {t(lang, "export.fontNote")}
      </p>
    </Modal>
  );
}
