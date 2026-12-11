import {
  CURATED_SHUFFLE_PALETTES,
  isLibraryTemplate,
  LIMITS,
  normalizeThemeTokens,
  resolveThemePalette,
  type SlideMedia,
  THEME_DECOS,
  THEME_RADII,
  type ThemeTokens,
} from "@azslides/shared";
import { Link, useNavigate } from "@tanstack/react-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type AiKeyStatus,
  apiApplyRevision,
  apiCancelJob,
  apiCreateJob,
  apiDeleteDeck,
  apiDeleteDeckAsset,
  apiDuplicateDeck,
  apiGetAiKey,
  apiGetDeck,
  apiGetJob,
  apiImportStockAsset,
  apiListDeckAssets,
  apiPatchDeck,
  apiSearchStock,
  apiUndoRevision,
  apiUploadDeckAsset,
  type DeckAsset,
  type DeckContent,
  type DeckInfo,
  type DeckSlide,
  mediaUrl,
  type StockPhotoItem,
} from "../api.ts";
import { ExportModal } from "../components/ExportModal.tsx";
import { Icon, type IconName } from "../components/Icon.tsx";
import { LogoMark } from "../components/Logo.tsx";
import { Modal } from "../components/Modal.tsx";
import {
  DeckOverflowProbe,
  type OverflowProbeDeck,
  SlidePreview,
} from "../components/SlidePreview.tsx";
import { LangSwitch, ThemeToggle } from "../components/ThemeToggle.tsx";
import { TEMPLATE_NAMES, TEMPLATE_ORDER } from "../examples.ts";
import { type Lang, type StringKey, t } from "../i18n.ts";
import { compressImageForSlide, formatBytesShort } from "../image-compress.ts";
import { useSession } from "../session.tsx";
import { jobErrorText } from "./NewDeck.tsx";

const LAYOUT_BUTTONS: { ly: DeckSlide["ly"]; icon: IconName; labelKey: StringKey }[] = [
  { ly: "cover", icon: "presentation", labelKey: "layout.cover" },
  { ly: "bullets", icon: "list", labelKey: "editor.points" },
  { ly: "two", icon: "columns-2", labelKey: "layout.two" },
  { ly: "stats", icon: "bar-chart-3", labelKey: "layout.stats" },
  { ly: "timeline", icon: "git-commit-horizontal", labelKey: "layout.timeline" },
  { ly: "table", icon: "table-2", labelKey: "layout.table" },
  { ly: "cards", icon: "layout-grid", labelKey: "layout.cards" },
  { ly: "callout", icon: "megaphone", labelKey: "layout.callout" },
  { ly: "split", icon: "panel-right", labelKey: "layout.split" },
  { ly: "media", icon: "image", labelKey: "layout.media" },
  { ly: "code", icon: "code", labelKey: "layout.code" },
  { ly: "diagram", icon: "workflow", labelKey: "layout.diagram" },
  { ly: "quote", icon: "text-quote", labelKey: "editor.quote" },
  { ly: "end", icon: "flag", labelKey: "layout.end" },
];

type SaveState = "idle" | "saving" | "saved" | "error";
type ReviseState =
  | { phase: "idle" }
  | { phase: "working"; jobId: string; baseSlide: DeckSlide }
  | { phase: "compare"; jobId: string; baseSlide: DeckSlide; suggestion: DeckSlide; stale: boolean }
  | { phase: "failed"; errorCode: string | null };

interface Toast {
  text: string;
  err?: boolean;
  actionLabel?: string;
  onAction?: () => void;
}

function slideLines(s: DeckSlide): string[] {
  const out: string[] = [];
  switch (s.ly) {
    case "cover":
    case "end":
      if (s.sub) out.push(s.sub);
      break;
    case "bullets":
      if (s.p) out.push(s.p);
      out.push(...s.items);
      break;
    case "two":
      for (const c of s.cols) out.push(c.h, ...c.items);
      break;
    case "code":
      out.push(...s.code.split("\n"));
      break;
    case "diagram":
      out.push(...s.nodes, ...s.edges);
      if (s.cap) out.push(s.cap);
      break;
    case "quote":
      out.push(s.quote);
      if (s.by) out.push(s.by);
      break;
    case "stats":
      for (const it of s.items) {
        out.push(`${it.value} ${it.label}`);
        if (it.note) out.push(it.note);
      }
      break;
    case "timeline":
      for (const st of s.steps) {
        out.push(st.title);
        if (st.detail) out.push(st.detail);
      }
      break;
    case "table":
      out.push(s.headers.join(" | "));
      for (const r of s.rows) out.push(r.join(" | "));
      break;
    case "cards":
      for (const c of s.cards) out.push(c.title, c.body);
      break;
    case "callout":
      out.push(s.highlight);
      if (s.points) out.push(...s.points);
      break;
    case "split":
      if (s.p) out.push(s.p);
      out.push(...s.items);
      if (s.media?.caption) out.push(s.media.caption);
      break;
    case "media":
      if (s.sub) out.push(s.sub);
      if (s.media?.caption) out.push(s.media.caption);
      break;
  }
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
      if (s.items.length < 1 || s.items.some((x) => !x.trim())) return false;
    } else if (s.ly === "code" && !s.code.trim()) {
      return false;
    } else if (s.ly === "quote" && !s.quote.trim()) {
      return false;
    } else if (s.ly === "diagram") {
      if (s.nodes.length < 2 || s.nodes.length > 5 || s.nodes.some((x) => !x.trim())) return false;
      if (s.edges.length !== s.nodes.length - 1) return false;
    } else if (s.ly === "two") {
      if (s.cols.length !== 2 || s.cols.some((c) => !c.h.trim() || c.items.some((x) => !x.trim())))
        return false;
    } else if (s.ly === "stats") {
      if (s.items.length < 2 || s.items.length > 4) return false;
      if (s.items.some((x) => !x.value.trim() || !x.label.trim())) return false;
    } else if (s.ly === "timeline") {
      if (s.steps.length < 3 || s.steps.length > 5) return false;
      if (s.steps.some((x) => !x.title.trim())) return false;
    } else if (s.ly === "table") {
      if (s.headers.length < 2 || s.headers.length > 4 || s.headers.some((h) => !h.trim()))
        return false;
      if (
        s.rows.length < 2 ||
        s.rows.length > 5 ||
        s.rows.some((r) => r.length !== s.headers.length)
      )
        return false;
    } else if (s.ly === "cards") {
      if (s.cards.length < 2 || s.cards.length > 4) return false;
      if (s.cards.some((c) => !c.title.trim() || !c.body.trim())) return false;
    } else if (s.ly === "callout") {
      if (!s.highlight.trim()) return false;
      if ((s.points ?? []).length > 3 || (s.points ?? []).some((p) => !p.trim())) return false;
    } else if (s.ly === "split") {
      if (s.items.length < 1 || s.items.length > 6 || s.items.some((x) => !x.trim())) return false;
    }
  }
  return true;
}

function extractLines(base: DeckSlide): string[] {
  switch (base.ly) {
    case "bullets":
      return base.items;
    case "two":
      return base.cols.flatMap((c) => c.items);
    case "cards":
      return base.cards.map((c) => `${c.title}: ${c.body}`);
    case "timeline":
      return base.steps.map((st) => (st.detail ? `${st.title}: ${st.detail}` : st.title));
    case "stats":
      return base.items.map((it) => `${it.value} — ${it.label}`);
    case "callout":
      return [base.highlight, ...(base.points ?? [])];
    case "split":
      return base.items;
    case "media":
      return base.sub ? [base.sub] : [];
    case "diagram":
      return base.nodes;
    case "quote":
      return [base.quote];
    default:
      return [];
  }
}

function defaultSlideFor(ly: DeckSlide["ly"], base: DeckSlide, deckLang: "en" | "id"): DeckSlide {
  const common = { kick: base.kick, t: base.t, notes: base.notes };
  const existingMedia = "media" in base ? base.media : undefined;
  const point = deckLang === "id" ? "Poin baru" : "New point";
  const col = deckLang === "id" ? "Kolom" : "Column";
  const lines = extractLines(base).filter((x) => x.trim().length > 0);

  switch (ly) {
    case "cover":
      return {
        ...common,
        ly,
        sub: base.ly === "cover" || base.ly === "end" ? base.sub : "",
        media: existingMedia,
      };
    case "end":
      return { ...common, ly, sub: base.ly === "cover" || base.ly === "end" ? base.sub : "" };
    case "bullets":
      return { ...common, ly, items: lines.length ? lines.slice(0, 8) : [point] };
    case "two":
      if (base.ly === "two") return { ...common, ly, cols: base.cols };
      if (base.ly === "table" && base.headers.length >= 2) {
        return {
          ...common,
          ly,
          cols: [
            {
              h: base.headers[0] ?? `${col} 1`,
              items: base.rows.map((r) => r[0] || point).slice(0, 6),
            },
            {
              h: base.headers[1] ?? `${col} 2`,
              items: base.rows.map((r) => r[1] || point).slice(0, 6),
            },
          ],
        };
      }
      return {
        ...common,
        ly,
        cols: [
          { h: `${col} 1`, items: lines.slice(0, 3).length ? lines.slice(0, 3) : [point] },
          { h: `${col} 2`, items: lines.slice(3, 6).length ? lines.slice(3, 6) : [point] },
        ],
      };
    case "code":
      return {
        ...common,
        ly,
        code: base.ly === "code" ? base.code : `// ${deckLang === "id" ? "contoh" : "example"}`,
      };
    case "diagram": {
      const nodes =
        base.ly === "diagram"
          ? base.nodes
          : lines.length >= 2
            ? lines.slice(0, 4).map((x) => x.slice(0, 40))
            : [
                deckLang === "id" ? "Langkah 1" : "Step 1",
                deckLang === "id" ? "Langkah 2" : "Step 2",
              ];
      const edges =
        base.ly === "diagram" ? base.edges : Array.from({ length: nodes.length - 1 }, () => "");
      return { ...common, ly, nodes, edges };
    }
    case "quote":
      return {
        ...common,
        ly,
        quote:
          base.ly === "quote"
            ? base.quote
            : base.ly === "callout"
              ? base.highlight
              : (lines[0] ?? base.t),
        by: base.ly === "quote" ? base.by : undefined,
      };
    case "stats":
      if (base.ly === "stats") return { ...common, ly, items: base.items };
      return {
        ...common,
        ly,
        items: [
          {
            value: "01",
            label: (lines[0] ?? (deckLang === "id" ? "Metrik utama" : "Key metric")).slice(0, 60),
          },
          {
            value: "02",
            label: (lines[1] ?? (deckLang === "id" ? "Metrik kedua" : "Second metric")).slice(
              0,
              60,
            ),
          },
        ],
      };
    case "timeline": {
      if (base.ly === "timeline") return { ...common, ly, steps: base.steps };
      const stepWord = deckLang === "id" ? "Tahap" : "Step";
      const src =
        base.ly === "cards"
          ? base.cards.map((c) => ({ title: c.title, detail: c.body }))
          : lines.map((l) => ({ title: l.slice(0, 80), detail: undefined }));
      const steps = Array.from({ length: Math.min(5, Math.max(3, src.length)) }, (_, i) => ({
        step: String(i + 1).padStart(2, "0"),
        title: src[i]?.title || `${stepWord} ${i + 1}`,
        detail: src[i]?.detail,
      }));
      return { ...common, ly, steps };
    }
    case "table": {
      if (base.ly === "table") return { ...common, ly, headers: base.headers, rows: base.rows };
      if (base.ly === "two") {
        const len = Math.max(
          2,
          Math.min(5, Math.max(base.cols[0].items.length, base.cols[1].items.length)),
        );
        return {
          ...common,
          ly,
          headers: [base.cols[0].h, base.cols[1].h],
          rows: Array.from({ length: len }, (_, i) => [
            base.cols[0].items[i] ?? "",
            base.cols[1].items[i] ?? "",
          ]),
        };
      }
      const hdr = deckLang === "id" ? ["Aspek", "Keterangan"] : ["Aspect", "Detail"];
      return {
        ...common,
        ly,
        headers: hdr,
        rows: [
          [lines[0]?.slice(0, 50) || `${col} 1`, lines[1]?.slice(0, 80) || point],
          [lines[2]?.slice(0, 50) || `${col} 2`, lines[3]?.slice(0, 80) || point],
        ],
      };
    }
    case "cards": {
      if (base.ly === "cards") return { ...common, ly, cards: base.cards };
      const cardLabel = deckLang === "id" ? "Kartu" : "Card";
      const src =
        base.ly === "timeline"
          ? base.steps.map((st) => ({
              tag: st.step,
              title: st.title,
              body: st.detail || st.title,
            }))
          : lines.map((l, i) => ({
              tag: undefined,
              title: l.slice(0, 60) || `${cardLabel} ${i + 1}`,
              body: l.length > 60 ? l : point,
            }));
      const cards = Array.from({ length: Math.min(4, Math.max(2, src.length)) }, (_, i) => ({
        tag: src[i]?.tag,
        title: src[i]?.title || `${cardLabel} ${i + 1}`,
        body: src[i]?.body || point,
      }));
      return { ...common, ly, cards };
    }
    case "callout":
      if (base.ly === "callout")
        return { ...common, ly, highlight: base.highlight, points: base.points };
      if (base.ly === "quote") {
        return { ...common, ly, highlight: base.quote, points: base.by ? [base.by] : undefined };
      }
      return {
        ...common,
        ly,
        highlight: lines[0] ?? base.t,
        points: lines.slice(1, 4).length ? lines.slice(1, 4) : undefined,
      };
    case "split":
      return {
        ...common,
        ly,
        p: base.ly === "bullets" || base.ly === "split" ? base.p : undefined,
        items: lines.length ? lines.slice(0, 6) : [point],
        media: existingMedia,
      };
    case "media":
      return {
        ...common,
        ly,
        sub:
          base.ly === "media"
            ? base.sub
            : base.ly === "cover" || base.ly === "end"
              ? base.sub
              : lines[0],
        media: existingMedia,
      };
  }
}

/** Loading skeleton mirroring the full-bleed Editor layout (topbar, rail, stage, panel). */
function EditorSkeleton({ label }: { label: string }) {
  return (
    <section className="ed ed-skel" aria-busy="true" aria-label={label}>
      <span className="sr-only">{label}</span>
      <div className="etop" aria-hidden="true">
        <span className="sk" style={{ width: 34, height: 34, borderRadius: 10 }} />
        <span className="sk hide-sm" style={{ width: 28, height: 28, borderRadius: 8 }} />
        <div className="etitle">
          <span className="sk" style={{ height: 18, width: "min(280px, 55vw)" }} />
          <div className="emeta" style={{ paddingLeft: 0, marginTop: 4 }}>
            <span className="sk" style={{ height: 14, width: 36, borderRadius: 999 }} />
            <span className="sk" style={{ height: 14, width: 96 }} />
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <span className="sk hide-sm" style={{ height: 22, width: 64, borderRadius: 999 }} />
          <span className="sk" style={{ height: 34, width: 88, borderRadius: 10 }} />
          <span className="sk" style={{ height: 34, width: 96, borderRadius: 10 }} />
        </div>
      </div>
      <div className="ebody" aria-hidden="true">
        <div className="rail">
          <div className="rail-hd">
            <span className="sk" style={{ height: 14, width: 64 }} />
            <span className="sk" style={{ height: 14, width: 24 }} />
          </div>
          <div className="rlist">
            {[0, 1, 2, 3].map((k) => (
              <div key={k} className="ri" style={{ cursor: "default" }}>
                <span className="sk rn" style={{ width: 14, height: 12, marginTop: 4 }} />
                <div className="sk" style={{ aspectRatio: "16 / 9", borderRadius: 7 }} />
              </div>
            ))}
          </div>
        </div>
        <div className="stage">
          <div className="canvas">
            <div className="cv-in">
              <div className="sk ed-skel-slide" />
            </div>
          </div>
          <div className="cv-bar">
            <span className="sk" style={{ width: 30, height: 30, borderRadius: 9 }} />
            <span className="sk" style={{ width: 42, height: 14 }} />
            <span className="sk" style={{ width: 30, height: 30, borderRadius: 9 }} />
          </div>
          <div className="notes card ed-skel-notes">
            <span className="sk" style={{ height: 14, width: 118 }} />
            <span className="sk" style={{ height: 54, width: "100%", borderRadius: 10 }} />
          </div>
        </div>
        <div className="panel">
          <div className="tabs" style={{ padding: "10px 14px", gap: 8 }}>
            <span className="sk" style={{ height: 34, flex: 1, borderRadius: 10 }} />
            <span className="sk" style={{ height: 34, flex: 1, borderRadius: 10 }} />
          </div>
          <div className="pbody ed-skel-pbody">
            <span className="sk" style={{ height: 12, width: 72 }} />
            <div className="ed-skel-grid">
              {[0, 1, 2, 3, 4, 5].map((k) => (
                <span key={k} className="sk" style={{ height: 48, borderRadius: 10 }} />
              ))}
            </div>
            <span className="sk" style={{ height: 12, width: 64, marginTop: 6 }} />
            <span className="sk" style={{ height: 38, width: "100%", borderRadius: 10 }} />
            <span className="sk" style={{ height: 84, width: "100%", borderRadius: 10 }} />
          </div>
        </div>
      </div>
    </section>
  );
}

export function DeckViewPage() {
  const navigate = useNavigate();
  const { lang, user, authReady } = useSession();
  const [serverDeck, setServerDeck] = useState<DeckInfo | null>(null);
  const [content, setContent] = useState<DeckContent | null>(null);
  const [missing, setMissing] = useState(false);
  const [cur, setCur] = useState(() => {
    const q = new URLSearchParams(window.location.search).get("slide");
    const n = q ? Number.parseInt(q, 10) : 1;
    return Number.isFinite(n) && n >= 1 ? n - 1 : 0;
  });
  const [saveState, setSaveState] = useState<SaveState>("saved");
  const [tab, setTab] = useState<"content" | "ai">(() =>
    new URLSearchParams(window.location.search).get("tab") === "ai" ||
    new URLSearchParams(window.location.search).get("ai")
      ? "ai"
      : "content",
  );
  const [overflowMap, setOverflowMap] = useState<Record<number, boolean>>({});
  const [toast, setToast] = useState<Toast | null>(null);
  const [exportOpen, setExportOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [themePopOpen, setThemePopOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [showLocalBanner, setShowLocalBanner] = useState(false);
  const [aiKey, setAiKey] = useState<AiKeyStatus | null>(null);
  const [revise, setRevise] = useState<ReviseState>({ phase: "idle" });
  const [customInstruction, setCustomInstruction] = useState("");
  const [reviseBusy, setReviseBusy] = useState(false);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);
  const [deckAssets, setDeckAssets] = useState<DeckAsset[]>([]);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [imgTab, setImgTab] = useState<"upload" | "stock">("upload");
  const [stockQuery, setStockQuery] = useState("");
  const [stockResults, setStockResults] = useState<StockPhotoItem[]>([]);
  const [stockSearching, setStockSearching] = useState(false);
  const [stockSearched, setStockSearched] = useState(false);
  const [stockConfigured, setStockConfigured] = useState<boolean | null>(null);
  const [importingStockKey, setImportingStockKey] = useState<string | null>(null);
  const [imgNote, setImgNote] = useState<string | null>(null);
  const [imgErr, setImgErr] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [stageEl, setStageEl] = useState<HTMLDivElement | null>(null);
  const [stageWidth, setStageWidth] = useState(720);
  const contentRef = useRef<DeckContent | null>(null);
  const dirtyRef = useRef(false);
  const saveTimer = useRef<number | undefined>(undefined);
  const moreWrapRef = useRef<HTMLDivElement>(null);
  const themeWrapRef = useRef<HTMLDivElement>(null);
  const curRef = useRef(0);
  curRef.current = cur;
  const lastDeleted = useRef<{ slide: DeckSlide; index: number } | null>(null);
  const id = window.location.pathname.split("/").filter(Boolean)[1] ?? "";
  const draftKey = `azslides:draft:${id}`;

  useEffect(() => {
    document.body.classList.add("pg-editor");
    return () => document.body.classList.remove("pg-editor");
  }, []);

  useEffect(() => {
    if (!stageEl) return;
    const update = () => {
      const w = Math.round(stageEl.clientWidth);
      if (w > 100) setStageWidth((prev) => (prev === w ? prev : w));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(stageEl);
    return () => ro.disconnect();
  }, [stageEl]);

  const probeDeckId = serverDeck?.id ?? id;
  const probeDecks = useMemo<OverflowProbeDeck[]>(() => {
    if (!content) return [];
    return [
      {
        id: probeDeckId,
        slides: content.slides,
        template: content.template,
        themeTokens: content.themeTokens,
      },
    ];
  }, [probeDeckId, content]);

  const onProbeMeasure = useCallback(
    (byDeck: Record<string, Record<number, boolean>>) => {
      const next = byDeck[probeDeckId];
      if (!next) return;
      setOverflowMap((prev) => {
        const keys = Object.keys(next);
        if (
          keys.length === Object.keys(prev).length &&
          keys.every((k) => prev[Number(k)] === next[Number(k)])
        ) {
          return prev;
        }
        return next;
      });
    },
    [probeDeckId],
  );

  const showToast = useCallback(
    (text: string, opts?: { err?: boolean; actionLabel?: string; onAction?: () => void }) => {
      setToast({
        text,
        err: opts?.err,
        actionLabel: opts?.actionLabel,
        onAction: opts?.onAction,
      });
    },
    [],
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 4200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!moreOpen && !themePopOpen) return;
    const onDoc = (e: MouseEvent) => {
      if (moreOpen && moreWrapRef.current && !moreWrapRef.current.contains(e.target as Node)) {
        setMoreOpen(false);
      }
      if (
        themePopOpen &&
        themeWrapRef.current &&
        !themeWrapRef.current.contains(e.target as Node)
      ) {
        setThemePopOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMoreOpen(false);
        setThemePopOpen(false);
      }
    };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("keydown", onKey);
    };
  }, [moreOpen, themePopOpen]);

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
    if (!authReady || !user) return;
    void apiGetAiKey()
      .then(setAiKey)
      .catch(() => undefined);
  }, [authReady, user]);

  useEffect(() => {
    if (!authReady || !user || !id) return;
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
        void apiListDeckAssets(id)
          .then((res) => {
            if (!cancelled) setDeckAssets(res.assets);
          })
          .catch(() => undefined);
      } catch {
        if (!cancelled) setMissing(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authReady, user, id, draftKey]);

  // Arrow-key slide navigation when not typing in inputs.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      const total = contentRef.current?.slides.length ?? 0;
      if (!total) return;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") {
        setCur((c) => Math.min(total - 1, c + 1));
      } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
        setCur((c) => Math.max(0, c - 1));
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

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

  if (!authReady) {
    return <EditorSkeleton label={t(lang, "common.loading")} />;
  }

  if (!user) {
    return (
      <div className="content" style={{ maxWidth: 640, paddingTop: 56 }}>
        <div className="card" style={{ padding: 24 }}>
          <p>
            {t(lang, "settings.signInPrompt")}{" "}
            <Link to="/auth" style={{ color: "var(--accent-ink)", fontWeight: 700 }}>
              {t(lang, "nav.signIn")} →
            </Link>
          </p>
        </div>
      </div>
    );
  }

  if (missing) {
    return (
      <div className="content" style={{ maxWidth: 640, paddingTop: 56 }}>
        <div className="card" style={{ padding: 24, display: "grid", gap: 14 }}>
          <p>{t(lang, "deck.notFound")}</p>
          <Link to="/dashboard" className="btn" style={{ justifySelf: "start" }}>
            <Icon name="arrow-left" size="sm" />
            {t(lang, "deck.backDashboard")}
          </Link>
        </div>
      </div>
    );
  }

  if (!content || !serverDeck) {
    return <EditorSkeleton label={t(lang, "common.loading")} />;
  }

  const deckId = serverDeck.id;
  const slides = content.slides;
  const safeCur = Math.max(0, Math.min(cur, slides.length - 1));
  const slide = slides[safeCur] ?? slides[0];
  const isFirst = safeCur === 0;
  const isLast = safeCur === slides.length - 1;
  const overflowIndices = Object.entries(overflowMap)
    .filter(([, v]) => v)
    .map(([k]) => Number(k))
    .sort((a, b) => a - b);
  const curOverflow = overflowMap[safeCur] === true;
  const hasKey = aiKey?.active === true;

  const selectSlide = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(slides.length - 1, nextIdx));
    setCur(clamped);
    if (revise.phase !== "working") setRevise({ phase: "idle" });
  };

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
    setSaveState("saved");
  };

  const switchTemplate = async (template: DeckContent["template"]) => {
    if (template === content.template) return;
    if (isLibraryTemplate(template)) {
      const { themeTokens: _drop, ...rest } = content;
      const next: DeckContent = { ...rest, template };
      contentRef.current = next;
      setContent(next);
      try {
        const { deck } = await apiPatchDeck(deckId, { template });
        setServerDeck(deck);
        showToast(t(lang, "editor.templateSwitched"));
      } catch {
        showToast(t(lang, "editor.saveFailedInline"), { err: true });
      }
    }
  };

  const activePalette = resolveThemePalette(content.template, content.themeTokens);

  const applyCustomTheme = (rawTokens: Partial<ThemeTokens>) => {
    const normalized = normalizeThemeTokens({ ...activePalette, ...rawTokens });
    updateContent({ ...content, template: "custom", themeTokens: normalized });
  };

  const shufflePalette = () => {
    const curBg = activePalette.bg.toUpperCase();
    const pool = CURATED_SHUFFLE_PALETTES.filter((p) => p.bg.toUpperCase() !== curBg);
    const pick = pool[Math.floor(Math.random() * pool.length)] ?? CURATED_SHUFFLE_PALETTES[0];
    if (pick) applyCustomTheme(pick);
  };

  const addSlide = () => {
    if (slides.length >= 10) {
      showToast(t(lang, "editor.maxSlidesErr"), { err: true });
      return;
    }
    const fresh = defaultSlideFor("bullets", slide, content.dlang);
    fresh.t = content.dlang === "id" ? "Slide baru" : "New slide";
    const next = [...slides, fresh];
    updateContent({ ...content, slides: next });
    setCur(next.length - 1);
  };

  const duplicateSlide = () => {
    if (slides.length >= 10) {
      showToast(t(lang, "editor.maxSlidesErr"), { err: true });
      return;
    }
    if (!slide || isFirst) return;
    const copy = JSON.parse(JSON.stringify(slide)) as DeckSlide;
    const next = [...slides];
    next.splice(safeCur + 1, 0, copy);
    updateContent({ ...content, slides: next });
    setCur(safeCur + 1);
  };

  const deleteSlide = () => {
    if (!slide || isFirst) return;
    if (slides.length <= 5) {
      showToast(t(lang, "outline.minSlides"), { err: true });
      return;
    }
    lastDeleted.current = { slide, index: safeCur };
    const next = slides.filter((_, i) => i !== safeCur);
    updateContent({ ...content, slides: next });
    setCur(Math.min(safeCur, next.length - 1));
    showToast(t(lang, "editor.deleted"), {
      actionLabel: t(lang, "editor.undo"),
      onAction: () => {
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
      showToast(t(lang, "editor.maxSlidesErr"), { err: true });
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

  const handleDuplicateDeck = async () => {
    setMoreOpen(false);
    try {
      await apiDuplicateDeck(deckId);
      showToast(t(lang, "editor.copyCreated"));
    } catch {
      showToast(t(lang, "dashboard.limitBanner"), { err: true });
    }
  };

  const handleDeleteDeck = async () => {
    setDeleteBusy(true);
    try {
      await apiDeleteDeck(deckId);
      setDeleteOpen(false);
      void navigate({ to: "/dashboard" });
    } catch {
      setDeleteBusy(false);
      showToast(t(lang, "job.err.default"), { err: true });
    }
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
        actionLabel: t(lang, "editor.undo"),
        onAction: () => void undoRevision(),
      });
    } catch (err) {
      const code =
        err && typeof err === "object" && "code" in err && typeof err.code === "string"
          ? err.code
          : "default";
      if (code === "stale_suggestion") {
        setRevise((r) => (r.phase === "compare" ? { ...r, stale: true } : r));
      } else {
        showToast(jobErrorText(lang, code), { err: true });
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
      showToast(jobErrorText(lang, "default"), { err: true });
    }
  };

  const isLayoutAllowed = (ly: DeckSlide["ly"]) => {
    if (isFirst) return ly === "cover";
    return ly !== "cover";
  };

  const customLen = Array.from(customInstruction).length;
  const deckLangName = content.dlang === "id" ? "Bahasa Indonesia" : "English";

  const handleImagePick = async (file: File | undefined) => {
    if (!file || !slide || (slide.ly !== "cover" && slide.ly !== "split" && slide.ly !== "media")) {
      return;
    }
    setImgErr(null);
    setImgNote(null);
    if (deckAssets.length >= LIMITS.maxAssetsPerDeck) {
      setImgErr(t(lang, "editor.imageLimitErr", { max: LIMITS.maxAssetsPerDeck }));
      return;
    }
    setUploadingImg(true);
    try {
      const compressed = await compressImageForSlide(file);
      const { asset } = await apiUploadDeckAsset(deckId, compressed.blob, compressed.filename);
      setDeckAssets((prev) => [...prev, asset]);
      setImgNote(
        t(lang, "editor.imageCompressed", {
          from: formatBytesShort(compressed.originalBytes),
          to: formatBytesShort(compressed.compressedBytes),
        }),
      );
      const prevMedia = slide.media;
      const nextMedia: SlideMedia = {
        assetId: asset.id,
        alt: prevMedia?.alt || slide.t || "Slide image",
        caption: prevMedia?.caption,
        credit: prevMedia?.credit,
        position: prevMedia?.position ?? "right",
        fit: prevMedia?.fit ?? "cover",
      };
      updateSlide({ ...slide, media: nextMedia });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      const code =
        err && typeof err === "object" && "code" in err && typeof err.code === "string"
          ? err.code
          : msg;
      if (code === "invalid_image_type") setImgErr(t(lang, "editor.imageTypeErr"));
      else if (code === "asset_too_large" || code === "storage_limit")
        setImgErr(t(lang, "editor.imageSizeErr"));
      else if (code === "asset_limit")
        setImgErr(t(lang, "editor.imageLimitErr", { max: LIMITS.maxAssetsPerDeck }));
      else setImgErr(t(lang, "editor.imageUploadErr"));
    } finally {
      setUploadingImg(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDeleteAsset = async (assetId: string) => {
    try {
      await apiDeleteDeckAsset(deckId, assetId);
      setDeckAssets((prev) => prev.filter((a) => a.id !== assetId));
      // Detach from any slide referencing the deleted asset so broken images never remain.
      const cleaned = slides.map((s) =>
        "media" in s && s.media?.assetId === assetId ? { ...s, media: undefined } : s,
      );
      updateContent({ ...content, slides: cleaned });
    } catch {
      showToast(t(lang, "editor.imageUploadErr"), { err: true });
    }
  };

  const handleStockSearch = async (rawQuery = stockQuery) => {
    const q = rawQuery.trim();
    if (!q) return;
    setImgErr(null);
    setImgNote(null);
    setStockSearching(true);
    try {
      const res = await apiSearchStock(q);
      setStockConfigured(res.configured);
      setStockResults(res.photos);
      setStockSearched(true);
    } catch (err) {
      const code =
        err && typeof err === "object" && "code" in err && typeof err.code === "string"
          ? err.code
          : "";
      setImgErr(
        code === "stock_unavailable"
          ? t(lang, "editor.stockUnavailable")
          : t(lang, "editor.imageUploadErr"),
      );
    } finally {
      setStockSearching(false);
    }
  };

  const handleStockPick = async (photo: StockPhotoItem) => {
    if (!slide || (slide.ly !== "cover" && slide.ly !== "split" && slide.ly !== "media")) {
      return;
    }
    setImgErr(null);
    setImgNote(null);
    if (deckAssets.length >= LIMITS.maxAssetsPerDeck) {
      setImgErr(t(lang, "editor.imageLimitErr", { max: LIMITS.maxAssetsPerDeck }));
      return;
    }
    const key = `${photo.provider}:${photo.id}`;
    setImportingStockKey(key);
    try {
      const { asset, alt } = await apiImportStockAsset(deckId, {
        provider: photo.provider,
        photoId: photo.id,
        fetchUrl: photo.fetchUrl,
        alt: photo.alt,
        credit: photo.credit,
      });
      setDeckAssets((prev) => [...prev, asset]);
      const credit = asset.credit ?? photo.credit;
      setImgNote(
        t(lang, "editor.stockImported", {
          size: formatBytesShort(asset.bytes),
          credit,
        }),
      );
      const prevMedia = slide.media;
      const nextMedia: SlideMedia = {
        assetId: asset.id,
        alt: alt || photo.alt || slide.t || "Slide photo",
        caption: prevMedia?.caption,
        credit,
        position: prevMedia?.position ?? "right",
        fit: prevMedia?.fit ?? "cover",
      };
      updateSlide({ ...slide, media: nextMedia });
    } catch (err) {
      const code =
        err && typeof err === "object" && "code" in err && typeof err.code === "string"
          ? err.code
          : "";
      if (code === "asset_limit")
        setImgErr(t(lang, "editor.imageLimitErr", { max: LIMITS.maxAssetsPerDeck }));
      else if (code === "storage_limit" || code === "asset_too_large")
        setImgErr(t(lang, "editor.imageSizeErr"));
      else if (code === "stock_not_configured") setImgErr(t(lang, "editor.stockNotConfigured"));
      else if (code === "stock_unavailable") setImgErr(t(lang, "editor.stockUnavailable"));
      else setImgErr(t(lang, "editor.imageUploadErr"));
    } finally {
      setImportingStockKey(null);
    }
  };

  return (
    <div className="ed">
      <header className="etop">
        <Link className="btn icon ghost" to="/dashboard" aria-label={t(lang, "deck.backDashboard")}>
          <Icon name="arrow-left" />
        </Link>
        <Link className="brand hide-sm" to="/dashboard" aria-label="AzSlides">
          <LogoMark />
        </Link>
        <div className="etitle">
          <input
            id="dTitle"
            className="tinput"
            aria-label={t(lang, "dashboard.deckName")}
            value={content.title}
            onChange={(e) => updateContent({ ...content, title: e.target.value })}
          />
          <div className="emeta">
            <span className="badge lang" title={t(lang, "lang.deck")} id="dLang">
              {content.dlang.toUpperCase()}
            </span>
            <label className="tplsel">
              <Icon name="layout-template" />
              <select
                id="tplSel"
                aria-label={t(lang, "new.template")}
                value={content.template}
                onChange={(e) => void switchTemplate(e.target.value as DeckContent["template"])}
              >
                {content.template === "custom" ? (
                  <option value="custom">{t(lang, "editor.themeCustom")}</option>
                ) : null}
                {TEMPLATE_ORDER.map((tpl) => (
                  <option key={tpl} value={tpl}>
                    {TEMPLATE_NAMES[tpl][lang]}
                  </option>
                ))}
              </select>
            </label>
            <div ref={themeWrapRef} className="tpl-color-wrap">
              <button
                type="button"
                className="tpl-color-btn"
                aria-expanded={themePopOpen}
                onClick={() => setThemePopOpen((v) => !v)}
              >
                <span
                  className="tpl-swatch"
                  style={{
                    background: `linear-gradient(135deg, ${activePalette.bg} 50%, ${activePalette.accent} 50%)`,
                  }}
                />
                <span className="hide-sm">{t(lang, "editor.themeColors")}</span>
              </button>
              {themePopOpen ? (
                <div className="ed-theme-pop">
                  <div className="ed-theme-row">
                    <span>{t(lang, "editor.themeMode")}</span>
                    <div className="seg sm">
                      <button
                        type="button"
                        className={activePalette.mode === "light" ? "on" : ""}
                        onClick={() =>
                          applyCustomTheme({
                            mode: "light",
                            bg: "#FFFFFF",
                            ink: "#18181B",
                            sub: "#52525B",
                            panel: undefined,
                          })
                        }
                      >
                        <Icon name="sun" size="sm" /> {t(lang, "new.themeFilterLight")}
                      </button>
                      <button
                        type="button"
                        className={activePalette.mode === "dark" ? "on" : ""}
                        onClick={() =>
                          applyCustomTheme({
                            mode: "dark",
                            bg: "#0F172A",
                            ink: "#F8FAFC",
                            sub: "#94A3B8",
                            panel: undefined,
                          })
                        }
                      >
                        <Icon name="moon" size="sm" /> {t(lang, "new.themeFilterDark")}
                      </button>
                    </div>
                  </div>
                  <div className="ed-theme-row">
                    <span>{t(lang, "editor.themeAccent")}</span>
                    <div className="ed-swatches">
                      {[
                        "#7C3AED",
                        "#2563EB",
                        "#059669",
                        "#EA580C",
                        "#DB2777",
                        "#EAB308",
                        "#38BDF8",
                        "#18181B",
                      ].map((c) => (
                        <button
                          key={c}
                          type="button"
                          aria-label={c}
                          className={activePalette.accent.toUpperCase() === c ? "on" : ""}
                          style={{ background: c }}
                          onClick={() => applyCustomTheme({ accent: c })}
                        />
                      ))}
                      <input
                        type="color"
                        className="ed-color-pick"
                        aria-label={t(lang, "editor.themeAccent")}
                        value={activePalette.accent}
                        onChange={(e) => applyCustomTheme({ accent: e.target.value })}
                      />
                    </div>
                  </div>
                  <div className="ed-theme-row">
                    <label htmlFor="edBgColor">{t(lang, "editor.themeBg")}</label>
                    <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                      <input
                        id="edBgColor"
                        type="color"
                        className="ed-color-pick"
                        value={activePalette.bg}
                        onChange={(e) => applyCustomTheme({ bg: e.target.value, panel: undefined })}
                      />
                      <span className="mono tiny muted">{activePalette.bg}</span>
                    </div>
                  </div>
                  <div className="ed-theme-row">
                    <span>{t(lang, "editor.themeRadius")}</span>
                    <div className="seg sm">
                      {THEME_RADII.map((r) => (
                        <button
                          key={r}
                          type="button"
                          className={activePalette.radius === r ? "on" : ""}
                          onClick={() => applyCustomTheme({ radius: r })}
                        >
                          {r}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="ed-theme-row">
                    <span>{t(lang, "editor.themeDeco")}</span>
                    <select
                      className="select sm"
                      aria-label={t(lang, "editor.themeDeco")}
                      value={activePalette.deco}
                      onChange={(e) =>
                        applyCustomTheme({ deco: e.target.value as ThemeTokens["deco"] })
                      }
                    >
                      {THEME_DECOS.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button type="button" className="btn sm" onClick={shufflePalette}>
                    <Icon name="shuffle" size="sm" />
                    {t(lang, "editor.themeShuffle")}
                  </button>
                </div>
              ) : null}
            </div>
            <span id="save">
              {saveState === "saving" ? (
                <span className="svst">
                  <Icon name="loader-circle" className="spin" />
                  {t(lang, "outline.saving")}
                </span>
              ) : saveState === "error" ? (
                <span className="svst err">
                  <Icon name="cloud-off" />
                  {t(lang, "editor.saveFailedInline")}{" "}
                  <button type="button" onClick={() => void saveNow()}>
                    {t(lang, "job.retry")}
                  </button>
                </span>
              ) : (
                <span className="svst ok">
                  <Icon name="circle-check" />
                  {t(lang, "outline.saved")}
                </span>
              )}
            </span>
          </div>
        </div>
        <div className="eacts">
          <div ref={moreWrapRef} className="hide-sm" style={{ position: "relative" }}>
            <button
              className="btn icon ghost"
              type="button"
              id="moreBtn"
              aria-label={t(lang, "editor.more")}
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((v) => !v)}
            >
              <Icon name="ellipsis" />
            </button>
            {moreOpen ? (
              <div className="menu" role="menu" style={{ top: "calc(100% + 6px)", right: 0 }}>
                <Link to="/new" onClick={() => setMoreOpen(false)}>
                  <Icon name="copy" size="sm" />
                  {t(lang, "editor.duplicateInput")}
                </Link>
                <button type="button" onClick={() => void handleDuplicateDeck()}>
                  <Icon name="copy" size="sm" />
                  {t(lang, "dashboard.duplicate")}
                </button>
                <button
                  type="button"
                  style={{ color: "var(--danger)" }}
                  onClick={() => {
                    setMoreOpen(false);
                    setDeleteOpen(true);
                  }}
                >
                  <Icon name="trash-2" size="sm" />
                  {t(lang, "dashboard.deleteDeck")}
                </button>
              </div>
            ) : null}
          </div>
          <span className="hide-sm">
            <LangSwitch />
          </span>
          <span className="hide-sm">
            <ThemeToggle />
          </span>
          <a
            className="btn"
            id="presBtn"
            href={`/present/${deckId}`}
            aria-label={t(lang, "editor.present")}
          >
            <Icon name="monitor-play" />
            <span className="hide-sm">{t(lang, "editor.present")}</span>
          </a>
          <button
            className="btn primary"
            type="button"
            id="expBtn"
            aria-label={t(lang, "editor.export")}
            onClick={() => setExportOpen(true)}
          >
            <Icon name="download" />
            <span className="hide-sm">{t(lang, "editor.export")}</span>
          </button>
        </div>
      </header>

      <div className="mob-note">
        <Icon name="monitor" />
        <span>{t(lang, "editor.mobileNote")}</span>
      </div>

      <div className="ebody">
        <nav className="rail" aria-label={t(lang, "editor.slides")}>
          <div className="rail-hd">
            <b>{t(lang, "editor.slides")}</b>
            <span className="mono tiny muted" id="cntS">
              {slides.length}
            </span>
          </div>
          <ol className="rlist" id="rlist">
            {slides.map((s, i) => (
              <li
                // biome-ignore lint/suspicious/noArrayIndexKey: slides are position-based in the rail
                key={`${s.ly}-${i}`}
                className={`ri${i === safeCur ? " on" : ""}${dragFrom === i ? " drag" : ""}${
                  dragOver === i ? " over" : ""
                }`}
                draggable
                style={{ "--td": `${i * 0.04}s` } as React.CSSProperties}
                onDragStart={() => setDragFrom(i)}
                onDragOver={(e) => {
                  e.preventDefault();
                  if (i !== 0) setDragOver(i);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  const from = dragFrom;
                  setDragFrom(null);
                  setDragOver(null);
                  if (from === null || from === i) return;
                  if (from === 0 || i === 0) return;
                  const nextSlides = [...slides];
                  const [moved] = nextSlides.splice(from, 1);
                  if (!moved) return;
                  nextSlides.splice(i, 0, moved);
                  if (nextSlides[0]?.ly !== "cover") return;
                  updateContent({ ...content, slides: nextSlides });
                  setCur(i);
                }}
                onDragEnd={() => {
                  setDragFrom(null);
                  setDragOver(null);
                }}
              >
                <span className="rn">{i + 1}</span>
                <button
                  type="button"
                  className="ri-hit"
                  aria-current={i === safeCur ? "true" : undefined}
                  aria-label={`${t(lang, "editor.slides")} ${i + 1}: ${s.t}`}
                  onClick={() => selectSlide(i)}
                >
                  <SlidePreview
                    frame
                    slide={s}
                    theme={content.template}
                    themeTokens={content.themeTokens}
                    n={i + 1}
                    total={slides.length}
                    showOverflowLine={false}
                  />
                </button>
                {overflowMap[i] ? (
                  <span className="warn" title={t(lang, "editor.tooMuchContent")}>
                    <Icon name="triangle-alert" />
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
          <button className="btn sm addS" type="button" id="addS" onClick={addSlide}>
            <Icon name="plus" />
            {t(lang, "editor.addSlide")}
          </button>
        </nav>

        <main className="stage" id="main">
          {showLocalBanner ? (
            <div className="note warn" style={{ maxWidth: 980, margin: "0 auto", width: "100%" }}>
              <Icon name="triangle-alert" />
              <div style={{ flex: 1 }}>
                <span>{t(lang, "editor.localDraftNewer")}</span>
                <div className="acts">
                  <button
                    type="button"
                    className="btn sm primary"
                    onClick={() => setShowLocalBanner(false)}
                  >
                    {t(lang, "editor.restoreLocal")}
                  </button>
                  <button type="button" className="btn sm ghost" onClick={discardLocal}>
                    {t(lang, "editor.discardLocal")}
                  </button>
                </div>
              </div>
            </div>
          ) : null}

          <div id="ovf">
            {curOverflow ? (
              <div className="note warn">
                <Icon name="triangle-alert" />
                <div>
                  <b>{t(lang, "editor.tooMuchTitle")}</b> {t(lang, "editor.tooMuchBody")}
                  <div className="acts">
                    <button
                      className="btn sm"
                      type="button"
                      disabled={reviseBusy}
                      onClick={() => {
                        setTab("ai");
                        if (hasKey) void startRevise("shorten");
                      }}
                    >
                      <Icon name="minimize-2" />
                      {t(lang, "editor.shortenAi")}
                    </button>
                    <button
                      className="btn sm ghost"
                      type="button"
                      disabled={
                        slide?.ly !== "bullets" ||
                        (slide.items?.length ?? 0) < 2 ||
                        slides.length >= 10
                      }
                      onClick={splitSlide}
                    >
                      <Icon name="square-split-horizontal" />
                      {t(lang, "editor.split")}
                    </button>
                  </div>
                </div>
              </div>
            ) : null}
          </div>

          <div className="canvas">
            <div className="cv-in" id="cv" ref={setStageEl}>
              {slide ? (
                <SlidePreview
                  frame
                  slide={slide}
                  theme={content.template}
                  themeTokens={content.themeTokens}
                  n={safeCur + 1}
                  total={slides.length}
                  onOverflow={(over) =>
                    setOverflowMap((m) => (m[safeCur] === over ? m : { ...m, [safeCur]: over }))
                  }
                />
              ) : null}
            </div>
          </div>

          <div className="cv-bar">
            <button
              className="btn icon sm"
              type="button"
              id="pv"
              aria-label={t(lang, "present.prev")}
              disabled={safeCur === 0}
              onClick={() => selectSlide(safeCur - 1)}
            >
              <Icon name="chevron-left" />
            </button>
            <span className="mono small" id="pos">
              {safeCur + 1} / {slides.length}
            </span>
            <button
              className="btn icon sm"
              type="button"
              id="nx"
              aria-label={t(lang, "present.next")}
              disabled={safeCur === slides.length - 1}
              onClick={() => selectSlide(safeCur + 1)}
            >
              <Icon name="chevron-right" />
            </button>
            <span className="fact">
              <Icon name="scan-text" />
              {t(lang, "editor.factCheck")}
            </span>
          </div>

          <div className="notes card">
            <label className="label" htmlFor="notesIn">
              <Icon name="message-square-text" />
              {t(lang, "editor.notesLabel")}
              <span className="opt">{t(lang, "editor.notesHint")}</span>
            </label>
            <textarea
              id="notesIn"
              className="textarea"
              rows={3}
              value={slide?.notes ?? ""}
              onChange={(e) =>
                slide && updateSlide({ ...slide, notes: e.target.value || undefined })
              }
            />
          </div>
        </main>

        <aside className="panel" id="panel">
          <div className="tabs" role="tablist">
            <button
              className={`tab${tab === "content" ? " on" : ""}`}
              type="button"
              role="tab"
              aria-selected={tab === "content"}
              onClick={() => setTab("content")}
            >
              <Icon name="square-pen" />
              {t(lang, "revise.contentTab")}
            </button>
            <button
              className={`tab${tab === "ai" ? " on" : ""}`}
              type="button"
              role="tab"
              aria-selected={tab === "ai"}
              onClick={() => setTab("ai")}
            >
              <Icon name="wand-sparkles" />
              {t(lang, "revise.tab")}
            </button>
          </div>

          <div className="pbody" id="pbody">
            {tab === "content" && slide ? (
              <>
                <div className="blk">
                  <span className="label">{t(lang, "editor.layout")}</span>
                  <div className="lay">
                    {LAYOUT_BUTTONS.map((l) => {
                      const allowed = isLayoutAllowed(l.ly);
                      return (
                        <button
                          key={l.ly}
                          type="button"
                          aria-pressed={slide.ly === l.ly}
                          disabled={!allowed}
                          onClick={() => {
                            if (allowed && slide.ly !== l.ly) {
                              updateSlide(defaultSlideFor(l.ly, slide, content.dlang));
                            }
                          }}
                        >
                          <Icon name={l.icon} />
                          {t(lang, l.labelKey)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <EditorTextField
                  id="ed-kick"
                  label={t(lang, "editor.label")}
                  value={slide.kick ?? ""}
                  onChange={(v) => updateSlide({ ...slide, kick: v || undefined })}
                />
                <EditorTextField
                  id="ed-title"
                  label={t(lang, "outline.slideTitle")}
                  value={slide.t}
                  onChange={(v) => updateSlide({ ...slide, t: v })}
                />

                {slide.ly === "cover" || slide.ly === "end" ? (
                  <EditorTextField
                    id="ed-sub"
                    label={t(lang, "editor.subtitle")}
                    value={slide.sub ?? ""}
                    onChange={(v) => updateSlide({ ...slide, sub: v || undefined })}
                  />
                ) : null}

                {slide.ly === "bullets" ? (
                  <>
                    {slide.p !== undefined ? (
                      <EditorTextField
                        id="ed-intro"
                        label={t(lang, "editor.introLine")}
                        value={slide.p}
                        onChange={(v) => updateSlide({ ...slide, p: v || undefined })}
                      />
                    ) : null}
                    <ItemsEditor
                      label={
                        <>
                          {t(lang, "editor.points")}
                          <span className="opt">{t(lang, "editor.pointsHint")}</span>
                        </>
                      }
                      ariaPrefix={t(lang, "editor.points")}
                      items={slide.items ?? []}
                      maxItems={8}
                      addLabel={t(lang, "editor.addPoint")}
                      removeLabel={t(lang, "editor.removePoint")}
                      onChange={(items) => updateSlide({ ...slide, items })}
                    />
                  </>
                ) : null}

                {slide.ly === "quote" ? (
                  <>
                    <div className="field">
                      <label className="label" htmlFor="ed-quote">
                        {t(lang, "editor.quote")}
                      </label>
                      <textarea
                        id="ed-quote"
                        className="textarea"
                        rows={3}
                        value={slide.quote ?? ""}
                        onChange={(e) => updateSlide({ ...slide, quote: e.target.value })}
                      />
                    </div>
                    <EditorTextField
                      id="ed-by"
                      label={t(lang, "editor.attribution")}
                      value={slide.by ?? ""}
                      onChange={(v) => updateSlide({ ...slide, by: v || undefined })}
                    />
                  </>
                ) : null}

                {slide.ly === "code" ? (
                  <div className="field">
                    <label className="label" htmlFor="ed-code">
                      <Icon name="code" />
                      {t(lang, "editor.code")}
                      <span className="opt">{t(lang, "editor.codeHint")}</span>
                    </label>
                    <textarea
                      id="ed-code"
                      className="textarea code-in"
                      spellCheck={false}
                      value={slide.code ?? ""}
                      onChange={(e) => updateSlide({ ...slide, code: e.target.value })}
                    />
                  </div>
                ) : null}

                {slide.ly === "diagram" ? (
                  <>
                    <ItemsEditor
                      label={
                        <>
                          <Icon name="workflow" />
                          {t(lang, "editor.diagramSteps")}
                          <span className="opt">· Mermaid flowchart</span>
                        </>
                      }
                      ariaPrefix={t(lang, "editor.diagramSteps")}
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
                      ariaPrefix={t(lang, "editor.arrowLabels")}
                      items={slide.edges ?? []}
                      fixedCount
                      addLabel={t(lang, "editor.addPoint")}
                      removeLabel={t(lang, "editor.removePoint")}
                      onChange={(edges) => updateSlide({ ...slide, edges })}
                    />
                    <EditorTextField
                      id="ed-cap"
                      label={t(lang, "editor.caption")}
                      value={slide.cap ?? ""}
                      onChange={(v) => updateSlide({ ...slide, cap: v || undefined })}
                    />
                    <p className="tiny muted">{t(lang, "editor.diagramHint")}</p>
                  </>
                ) : null}

                {slide.ly === "two"
                  ? (slide.cols ?? []).map((col, ci) => (
                      <div
                        // biome-ignore lint/suspicious/noArrayIndexKey: exactly two fixed columns
                        key={ci}
                        className="blk"
                      >
                        <span className="label">
                          {t(lang, "editor.column")} {ci + 1}
                        </span>
                        <input
                          className="input"
                          aria-label={`${t(lang, "editor.column")} ${ci + 1} ${t(lang, "editor.columnHeading")}`}
                          value={col.h}
                          onChange={(e) =>
                            updateSlide({
                              ...slide,
                              cols: (slide.cols ?? []).map((c, x) =>
                                x === ci ? { ...c, h: e.target.value } : c,
                              ),
                            })
                          }
                        />
                        <ItemsEditor
                          ariaPrefix={`${t(lang, "editor.column")} ${ci + 1}`}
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

                {slide.ly === "stats" ? (
                  <div className="blk">
                    <span className="label">{t(lang, "editor.statsItems")}</span>
                    {slide.items.map((st, si) => (
                      <div
                        // biome-ignore lint/suspicious/noArrayIndexKey: ordered metric cards
                        key={si}
                        className="card"
                        style={{ padding: 10, display: "grid", gap: 6 }}
                      >
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <input
                            className="input"
                            style={{ flex: "0 0 92px" }}
                            placeholder={t(lang, "editor.statValue")}
                            aria-label={`${t(lang, "editor.statValue")} ${si + 1}`}
                            value={st.value}
                            onChange={(e) =>
                              updateSlide({
                                ...slide,
                                items: slide.items.map((x, xi) =>
                                  xi === si ? { ...x, value: e.target.value } : x,
                                ),
                              })
                            }
                          />
                          <input
                            className="input"
                            style={{ flex: 1 }}
                            placeholder={t(lang, "editor.statLabel")}
                            aria-label={`${t(lang, "editor.statLabel")} ${si + 1}`}
                            value={st.label}
                            onChange={(e) =>
                              updateSlide({
                                ...slide,
                                items: slide.items.map((x, xi) =>
                                  xi === si ? { ...x, label: e.target.value } : x,
                                ),
                              })
                            }
                          />
                          <button
                            type="button"
                            className="btn icon sm ghost"
                            aria-label={t(lang, "editor.removePoint")}
                            disabled={slide.items.length <= 2}
                            onClick={() =>
                              updateSlide({
                                ...slide,
                                items: slide.items.filter((_, xi) => xi !== si),
                              })
                            }
                          >
                            <Icon name="x" size="sm" />
                          </button>
                        </div>
                        <input
                          className="input"
                          placeholder={t(lang, "editor.statNote")}
                          aria-label={`${t(lang, "editor.statNote")} ${si + 1}`}
                          value={st.note ?? ""}
                          onChange={(e) =>
                            updateSlide({
                              ...slide,
                              items: slide.items.map((x, xi) =>
                                xi === si ? { ...x, note: e.target.value || undefined } : x,
                              ),
                            })
                          }
                        />
                      </div>
                    ))}
                    <button
                      type="button"
                      className="btn sm ghost"
                      style={{ justifySelf: "start" }}
                      disabled={slide.items.length >= 4}
                      onClick={() =>
                        updateSlide({
                          ...slide,
                          items: [
                            ...slide.items,
                            { value: "0%", label: t(lang, "editor.statLabel") },
                          ],
                        })
                      }
                    >
                      <Icon name="plus" size="sm" />
                      {t(lang, "editor.addStat")}
                    </button>
                  </div>
                ) : null}

                {slide.ly === "timeline" ? (
                  <div className="blk">
                    <span className="label">{t(lang, "editor.timelineSteps")}</span>
                    {slide.steps.map((st, si) => (
                      <div
                        // biome-ignore lint/suspicious/noArrayIndexKey: ordered timeline steps
                        key={si}
                        className="card"
                        style={{ padding: 10, display: "grid", gap: 6 }}
                      >
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <input
                            className="input"
                            style={{ flex: "0 0 68px" }}
                            placeholder={t(lang, "editor.stepBadge")}
                            aria-label={`${t(lang, "editor.stepBadge")} ${si + 1}`}
                            value={st.step ?? ""}
                            onChange={(e) =>
                              updateSlide({
                                ...slide,
                                steps: slide.steps.map((x, xi) =>
                                  xi === si ? { ...x, step: e.target.value || undefined } : x,
                                ),
                              })
                            }
                          />
                          <input
                            className="input"
                            style={{ flex: 1 }}
                            placeholder={t(lang, "editor.stepTitle")}
                            aria-label={`${t(lang, "editor.stepTitle")} ${si + 1}`}
                            value={st.title}
                            onChange={(e) =>
                              updateSlide({
                                ...slide,
                                steps: slide.steps.map((x, xi) =>
                                  xi === si ? { ...x, title: e.target.value } : x,
                                ),
                              })
                            }
                          />
                          <button
                            type="button"
                            className="btn icon sm ghost"
                            aria-label={t(lang, "editor.removePoint")}
                            disabled={slide.steps.length <= 3}
                            onClick={() =>
                              updateSlide({
                                ...slide,
                                steps: slide.steps.filter((_, xi) => xi !== si),
                              })
                            }
                          >
                            <Icon name="x" size="sm" />
                          </button>
                        </div>
                        <input
                          className="input"
                          placeholder={t(lang, "editor.stepDetail")}
                          aria-label={`${t(lang, "editor.stepDetail")} ${si + 1}`}
                          value={st.detail ?? ""}
                          onChange={(e) =>
                            updateSlide({
                              ...slide,
                              steps: slide.steps.map((x, xi) =>
                                xi === si ? { ...x, detail: e.target.value || undefined } : x,
                              ),
                            })
                          }
                        />
                      </div>
                    ))}
                    <button
                      type="button"
                      className="btn sm ghost"
                      style={{ justifySelf: "start" }}
                      disabled={slide.steps.length >= 5}
                      onClick={() =>
                        updateSlide({
                          ...slide,
                          steps: [
                            ...slide.steps,
                            {
                              step: String(slide.steps.length + 1).padStart(2, "0"),
                              title: `${t(lang, "editor.step")} ${slide.steps.length + 1}`,
                            },
                          ],
                        })
                      }
                    >
                      <Icon name="plus" size="sm" />
                      {t(lang, "editor.addStep")}
                    </button>
                  </div>
                ) : null}

                {slide.ly === "table" ? (
                  <>
                    <div className="blk">
                      <span className="label">{t(lang, "editor.tableHeaders")}</span>
                      <div className="items">
                        {slide.headers.map((h, ci) => (
                          // biome-ignore lint/suspicious/noArrayIndexKey: positional column headers
                          <div key={ci} className="itm">
                            <span className="h mono tiny">{ci + 1}</span>
                            <input
                              className="input"
                              value={h}
                              aria-label={`${t(lang, "editor.column")} ${ci + 1}`}
                              onChange={(e) =>
                                updateSlide({
                                  ...slide,
                                  headers: slide.headers.map((x, xi) =>
                                    xi === ci ? e.target.value : x,
                                  ),
                                })
                              }
                            />
                            <button
                              type="button"
                              className="btn icon sm ghost"
                              aria-label={t(lang, "editor.removePoint")}
                              disabled={slide.headers.length <= 2}
                              onClick={() =>
                                updateSlide({
                                  ...slide,
                                  headers: slide.headers.filter((_, xi) => xi !== ci),
                                  rows: slide.rows.map((r) => r.filter((_, xi) => xi !== ci)),
                                })
                              }
                            >
                              <Icon name="x" size="sm" />
                            </button>
                          </div>
                        ))}
                        <button
                          type="button"
                          className="btn sm ghost"
                          style={{ justifySelf: "start" }}
                          disabled={slide.headers.length >= 4}
                          onClick={() =>
                            updateSlide({
                              ...slide,
                              headers: [
                                ...slide.headers,
                                `${t(lang, "editor.column")} ${slide.headers.length + 1}`,
                              ],
                              rows: slide.rows.map((r) => [...r, ""]),
                            })
                          }
                        >
                          <Icon name="plus" size="sm" />
                          {t(lang, "editor.addColumn")}
                        </button>
                      </div>
                    </div>
                    <div className="blk">
                      <span className="label">{t(lang, "editor.tableRows")}</span>
                      {slide.rows.map((row, ri) => (
                        <div
                          // biome-ignore lint/suspicious/noArrayIndexKey: positional table rows
                          key={ri}
                          className="card"
                          style={{ padding: 10, display: "grid", gap: 6 }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                            }}
                          >
                            <span className="tiny muted mono">#{ri + 1}</span>
                            <button
                              type="button"
                              className="btn icon sm ghost"
                              aria-label={t(lang, "editor.removePoint")}
                              disabled={slide.rows.length <= 2}
                              onClick={() =>
                                updateSlide({
                                  ...slide,
                                  rows: slide.rows.filter((_, xi) => xi !== ri),
                                })
                              }
                            >
                              <Icon name="x" size="sm" />
                            </button>
                          </div>
                          {slide.headers.map((h, ci) => (
                            <input
                              // biome-ignore lint/suspicious/noArrayIndexKey: positional table cell
                              key={ci}
                              className="input"
                              placeholder={h}
                              aria-label={`${h || ci + 1} #${ri + 1}`}
                              value={row[ci] ?? ""}
                              onChange={(e) =>
                                updateSlide({
                                  ...slide,
                                  rows: slide.rows.map((r, rxi) =>
                                    rxi === ri
                                      ? r.map((c, cxi) => (cxi === ci ? e.target.value : c))
                                      : r,
                                  ),
                                })
                              }
                            />
                          ))}
                        </div>
                      ))}
                      <button
                        type="button"
                        className="btn sm ghost"
                        style={{ justifySelf: "start" }}
                        disabled={slide.rows.length >= 5}
                        onClick={() =>
                          updateSlide({
                            ...slide,
                            rows: [...slide.rows, slide.headers.map(() => "")],
                          })
                        }
                      >
                        <Icon name="plus" size="sm" />
                        {t(lang, "editor.addRow")}
                      </button>
                    </div>
                    <EditorTextField
                      id="ed-tbl-cap"
                      label={t(lang, "editor.caption")}
                      value={slide.cap ?? ""}
                      onChange={(v) => updateSlide({ ...slide, cap: v || undefined })}
                    />
                  </>
                ) : null}

                {slide.ly === "cards" ? (
                  <div className="blk">
                    <span className="label">{t(lang, "editor.cards")}</span>
                    {slide.cards.map((c, ci) => (
                      <div
                        // biome-ignore lint/suspicious/noArrayIndexKey: ordered feature cards
                        key={ci}
                        className="card"
                        style={{ padding: 10, display: "grid", gap: 6 }}
                      >
                        <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                          <input
                            className="input"
                            style={{ flex: "0 0 92px" }}
                            placeholder={t(lang, "editor.cardTag")}
                            aria-label={`${t(lang, "editor.cardTag")} ${ci + 1}`}
                            value={c.tag ?? ""}
                            onChange={(e) =>
                              updateSlide({
                                ...slide,
                                cards: slide.cards.map((x, xi) =>
                                  xi === ci ? { ...x, tag: e.target.value || undefined } : x,
                                ),
                              })
                            }
                          />
                          <input
                            className="input"
                            style={{ flex: 1 }}
                            placeholder={t(lang, "editor.cardTitle")}
                            aria-label={`${t(lang, "editor.cardTitle")} ${ci + 1}`}
                            value={c.title}
                            onChange={(e) =>
                              updateSlide({
                                ...slide,
                                cards: slide.cards.map((x, xi) =>
                                  xi === ci ? { ...x, title: e.target.value } : x,
                                ),
                              })
                            }
                          />
                          <button
                            type="button"
                            className="btn icon sm ghost"
                            aria-label={t(lang, "editor.removePoint")}
                            disabled={slide.cards.length <= 2}
                            onClick={() =>
                              updateSlide({
                                ...slide,
                                cards: slide.cards.filter((_, xi) => xi !== ci),
                              })
                            }
                          >
                            <Icon name="x" size="sm" />
                          </button>
                        </div>
                        <textarea
                          className="textarea"
                          rows={2}
                          placeholder={t(lang, "editor.cardBody")}
                          aria-label={`${t(lang, "editor.cardBody")} ${ci + 1}`}
                          value={c.body}
                          onChange={(e) =>
                            updateSlide({
                              ...slide,
                              cards: slide.cards.map((x, xi) =>
                                xi === ci ? { ...x, body: e.target.value } : x,
                              ),
                            })
                          }
                        />
                      </div>
                    ))}
                    <button
                      type="button"
                      className="btn sm ghost"
                      style={{ justifySelf: "start" }}
                      disabled={slide.cards.length >= 4}
                      onClick={() =>
                        updateSlide({
                          ...slide,
                          cards: [
                            ...slide.cards,
                            {
                              title: `${t(lang, "editor.cards")} ${slide.cards.length + 1}`,
                              body: t(lang, "editor.newPoint"),
                            },
                          ],
                        })
                      }
                    >
                      <Icon name="plus" size="sm" />
                      {t(lang, "editor.addCard")}
                    </button>
                  </div>
                ) : null}

                {slide.ly === "callout" ? (
                  <>
                    <div className="field">
                      <label className="label" htmlFor="ed-highlight">
                        {t(lang, "editor.highlight")}
                      </label>
                      <textarea
                        id="ed-highlight"
                        className="textarea"
                        rows={3}
                        value={slide.highlight}
                        onChange={(e) => updateSlide({ ...slide, highlight: e.target.value })}
                      />
                    </div>
                    <ItemsEditor
                      label={t(lang, "editor.supportingPoints")}
                      ariaPrefix={t(lang, "editor.supportingPoints")}
                      items={slide.points ?? []}
                      minItems={0}
                      maxItems={3}
                      addLabel={t(lang, "editor.addPoint")}
                      removeLabel={t(lang, "editor.removePoint")}
                      onChange={(points) =>
                        updateSlide({ ...slide, points: points.length ? points : undefined })
                      }
                    />
                  </>
                ) : null}

                {slide.ly === "split" ? (
                  <>
                    <EditorTextField
                      id="ed-split-p"
                      label={t(lang, "editor.introLine")}
                      value={slide.p ?? ""}
                      onChange={(v) => updateSlide({ ...slide, p: v || undefined })}
                    />
                    <ItemsEditor
                      label={
                        <>
                          {t(lang, "editor.points")}
                          <span className="opt">{t(lang, "editor.pointsHint")}</span>
                        </>
                      }
                      ariaPrefix={t(lang, "editor.points")}
                      items={slide.items ?? []}
                      maxItems={6}
                      addLabel={t(lang, "editor.addPoint")}
                      removeLabel={t(lang, "editor.removePoint")}
                      onChange={(items) => updateSlide({ ...slide, items })}
                    />
                  </>
                ) : null}

                {slide.ly === "media" ? (
                  <EditorTextField
                    id="ed-media-sub"
                    label={t(lang, "editor.subtitle")}
                    value={slide.sub ?? ""}
                    onChange={(v) => updateSlide({ ...slide, sub: v || undefined })}
                  />
                ) : null}

                {slide.ly === "cover" || slide.ly === "split" || slide.ly === "media" ? (
                  <div className="ed-img-box">
                    <div className="ed-img-hd">
                      <span className="label" style={{ margin: 0 }}>
                        <Icon name="image" size="sm" />
                        {t(lang, "editor.image")}
                      </span>
                      <span className="tiny muted mono">
                        {t(lang, "editor.imageCount", {
                          n: deckAssets.length,
                          max: LIMITS.maxAssetsPerDeck,
                        })}
                      </span>
                    </div>

                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      hidden
                      onChange={(e) => void handleImagePick(e.target.files?.[0])}
                    />

                    {slide.media?.assetId ? (
                      <div className="ed-img-prev">
                        <img src={mediaUrl(slide.media.assetId)} alt={slide.media.alt} />
                      </div>
                    ) : null}

                    <div className="seg sm" role="tablist" aria-label={t(lang, "editor.image")}>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={imgTab === "upload"}
                        className={imgTab === "upload" ? "on" : ""}
                        onClick={() => {
                          setImgTab("upload");
                          setImgErr(null);
                        }}
                      >
                        <Icon name="upload" size="sm" />
                        {t(lang, "editor.tabUpload")}
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={imgTab === "stock"}
                        className={imgTab === "stock" ? "on" : ""}
                        onClick={() => {
                          setImgTab("stock");
                          setImgErr(null);
                          if (!stockQuery.trim() && slide.t) {
                            setStockQuery(slide.t.slice(0, 60));
                          }
                        }}
                      >
                        <Icon name="search" size="sm" />
                        {t(lang, "editor.tabStock")}
                      </button>
                    </div>

                    {imgTab === "upload" ? (
                      <div className="ed-img-actions">
                        <button
                          type="button"
                          className="btn sm"
                          disabled={uploadingImg}
                          onClick={() => fileInputRef.current?.click()}
                        >
                          <Icon
                            name={uploadingImg ? "loader-circle" : "upload"}
                            size="sm"
                            className={uploadingImg ? "spin" : undefined}
                          />
                          {uploadingImg
                            ? t(lang, "editor.uploadingImage")
                            : slide.media?.assetId
                              ? t(lang, "editor.replaceImage")
                              : t(lang, "editor.uploadImage")}
                        </button>
                        {slide.media ? (
                          <button
                            type="button"
                            className="btn sm ghost"
                            onClick={() => updateSlide({ ...slide, media: undefined })}
                          >
                            <Icon name="x" size="sm" />
                            {t(lang, "editor.removeImage")}
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <div className="blk" style={{ gap: 8 }}>
                        <div className="ed-stock-bar">
                          <input
                            className="input"
                            type="search"
                            value={stockQuery}
                            placeholder={t(lang, "editor.stockPlaceholder")}
                            aria-label={t(lang, "editor.tabStock")}
                            onChange={(e) => setStockQuery(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                void handleStockSearch();
                              }
                            }}
                          />
                          <button
                            type="button"
                            className="btn sm"
                            disabled={stockSearching || !stockQuery.trim()}
                            onClick={() => void handleStockSearch()}
                          >
                            <Icon
                              name={stockSearching ? "loader-circle" : "search"}
                              size="sm"
                              className={stockSearching ? "spin" : undefined}
                            />
                            {t(lang, "editor.stockSearchBtn")}
                          </button>
                        </div>

                        {stockConfigured === false ? (
                          <p className="tiny muted">{t(lang, "editor.stockNotConfigured")}</p>
                        ) : stockSearching ? (
                          <p className="tiny muted">{t(lang, "editor.stockSearching")}</p>
                        ) : stockResults.length > 0 ? (
                          <div className="ed-stock-grid">
                            {stockResults.map((photo) => {
                              const key = `${photo.provider}:${photo.id}`;
                              const busy = importingStockKey === key;
                              return (
                                <button
                                  key={key}
                                  type="button"
                                  className="ed-stock-item"
                                  disabled={importingStockKey !== null}
                                  title={photo.credit}
                                  aria-label={photo.alt || photo.credit}
                                  onClick={() => void handleStockPick(photo)}
                                >
                                  <img src={photo.thumbUrl} alt={photo.alt} loading="lazy" />
                                  <span className="ed-stock-badge">{photo.credit}</span>
                                  {busy ? (
                                    <span className="ed-stock-spin">
                                      <Icon name="loader-circle" size="sm" className="spin" />
                                    </span>
                                  ) : null}
                                </button>
                              );
                            })}
                          </div>
                        ) : stockSearched ? (
                          <p className="tiny muted">{t(lang, "editor.stockEmpty")}</p>
                        ) : (
                          <p className="tiny muted">{t(lang, "editor.stockHint")}</p>
                        )}

                        {slide.media ? (
                          <div className="ed-img-actions">
                            <button
                              type="button"
                              className="btn sm ghost"
                              onClick={() => updateSlide({ ...slide, media: undefined })}
                            >
                              <Icon name="x" size="sm" />
                              {t(lang, "editor.removeImage")}
                            </button>
                          </div>
                        ) : null}
                      </div>
                    )}

                    {imgNote ? <p className="tiny muted">{imgNote}</p> : null}
                    {imgErr ? (
                      <p className="tiny" style={{ color: "var(--danger)" }}>
                        {imgErr}
                      </p>
                    ) : null}

                    {deckAssets.length > 0 ? (
                      <div className="blk" style={{ gap: 6 }}>
                        <span className="tiny muted">{t(lang, "editor.imageReuse")}</span>
                        <div className="ed-img-thumbs">
                          {deckAssets.map((a) => (
                            <div
                              key={a.id}
                              className={`ed-img-thumb${
                                slide.media?.assetId === a.id ? " on" : ""
                              }`}
                            >
                              <button
                                type="button"
                                style={{
                                  width: "100%",
                                  height: "100%",
                                  border: 0,
                                  padding: 0,
                                  background: "none",
                                  cursor: "pointer",
                                }}
                                aria-label={a.id}
                                onClick={() =>
                                  updateSlide({
                                    ...slide,
                                    media: {
                                      assetId: a.id,
                                      alt: slide.media?.alt || slide.t || "Slide image",
                                      caption: slide.media?.caption,
                                      credit: a.credit ?? slide.media?.credit,
                                      position: slide.media?.position ?? "right",
                                      fit: slide.media?.fit ?? "cover",
                                    },
                                  })
                                }
                              >
                                <img src={mediaUrl(a.id)} alt="" />
                              </button>
                              <button
                                type="button"
                                className="ed-img-del"
                                aria-label={t(lang, "editor.removeImage")}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleDeleteAsset(a.id);
                                }}
                              >
                                <Icon name="x" size="sm" />
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    ) : null}

                    {slide.media ? (
                      <>
                        {slide.ly === "cover" || slide.ly === "split" ? (
                          <div className="field">
                            <span className="label">{t(lang, "editor.imagePosition")}</span>
                            <div className="seg sm">
                              <button
                                type="button"
                                className={slide.media.position === "left" ? "on" : ""}
                                onClick={() =>
                                  slide.media &&
                                  updateSlide({
                                    ...slide,
                                    media: { ...slide.media, position: "left" },
                                  })
                                }
                              >
                                {t(lang, "editor.posLeft")}
                              </button>
                              <button
                                type="button"
                                className={
                                  !slide.media.position || slide.media.position === "right"
                                    ? "on"
                                    : ""
                                }
                                onClick={() =>
                                  slide.media &&
                                  updateSlide({
                                    ...slide,
                                    media: { ...slide.media, position: "right" },
                                  })
                                }
                              >
                                {t(lang, "editor.posRight")}
                              </button>
                              {slide.ly === "cover" ? (
                                <button
                                  type="button"
                                  className={slide.media.position === "cover" ? "on" : ""}
                                  onClick={() =>
                                    slide.media &&
                                    updateSlide({
                                      ...slide,
                                      media: { ...slide.media, position: "cover" },
                                    })
                                  }
                                >
                                  {t(lang, "editor.posCover")}
                                </button>
                              ) : null}
                            </div>
                          </div>
                        ) : null}

                        {slide.media.position !== "cover" ? (
                          <div className="field">
                            <span className="label">{t(lang, "editor.imageFit")}</span>
                            <div className="seg sm">
                              <button
                                type="button"
                                className={
                                  !slide.media.fit || slide.media.fit === "cover" ? "on" : ""
                                }
                                onClick={() =>
                                  slide.media &&
                                  updateSlide({
                                    ...slide,
                                    media: { ...slide.media, fit: "cover" },
                                  })
                                }
                              >
                                {t(lang, "editor.fitCover")}
                              </button>
                              <button
                                type="button"
                                className={slide.media.fit === "contain" ? "on" : ""}
                                onClick={() =>
                                  slide.media &&
                                  updateSlide({
                                    ...slide,
                                    media: { ...slide.media, fit: "contain" },
                                  })
                                }
                              >
                                {t(lang, "editor.fitContain")}
                              </button>
                            </div>
                          </div>
                        ) : null}

                        <EditorTextField
                          id="ed-img-alt"
                          label={t(lang, "editor.imageAlt")}
                          value={slide.media.alt}
                          onChange={(v) =>
                            slide.media &&
                            updateSlide({ ...slide, media: { ...slide.media, alt: v } })
                          }
                        />
                        <EditorTextField
                          id="ed-img-cap"
                          label={t(lang, "editor.imageCaption")}
                          value={slide.media.caption ?? ""}
                          onChange={(v) =>
                            slide.media &&
                            updateSlide({
                              ...slide,
                              media: { ...slide.media, caption: v || undefined },
                            })
                          }
                        />
                        {slide.media.credit ? (
                          <p className="tiny muted">
                            {t(lang, "editor.imageCredit")}: {slide.media.credit}
                          </p>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                ) : null}

                <div
                  style={{
                    display: "flex",
                    gap: 8,
                    flexWrap: "wrap",
                    paddingTop: 6,
                    borderTop: "1px solid var(--line)",
                  }}
                >
                  <button
                    className="btn sm"
                    type="button"
                    disabled={isFirst || isLast || slides.length >= 10}
                    onClick={duplicateSlide}
                  >
                    <Icon name="copy" size="sm" />
                    {t(lang, "editor.duplicateSlide")}
                  </button>
                  <button
                    className="btn sm danger-o"
                    type="button"
                    disabled={isFirst || isLast || slides.length <= 5}
                    onClick={deleteSlide}
                  >
                    <Icon name="trash-2" size="sm" />
                    {t(lang, "editor.deleteSlide")}
                  </button>
                </div>
                <p className="tiny muted">
                  <Icon name="circle-check" size="sm" /> {t(lang, "editor.manualFree")}
                </p>
              </>
            ) : null}

            {tab === "ai" ? (
              revise.phase === "working" ? (
                <div className="working">
                  <div
                    className="genhero"
                    style={{ display: "flex", gap: 14, alignItems: "center", width: "100%" }}
                  >
                    <div
                      className="orb"
                      style={{ width: 46, height: 46, position: "relative", flex: "none" }}
                    >
                      <span />
                      <span />
                      <span />
                    </div>
                    <div>
                      <b>{t(lang, "revise.working", { n: safeCur + 1 })}</b>
                      <div className="tiny muted">
                        {aiKey?.provider ?? "AI"} · {t(lang, "revise.yourKey")}
                      </div>
                    </div>
                  </div>
                  <div className="bar ind" style={{ width: "100%" }}>
                    <i />
                  </div>
                  <div className="note">
                    <Icon name="info" />
                    <div>{t(lang, "revise.workingInfo")}</div>
                  </div>
                  <button
                    className="btn sm"
                    type="button"
                    disabled={reviseBusy}
                    onClick={() => void cancelRevise()}
                  >
                    <Icon name="x" size="sm" />
                    {t(lang, "revise.cancel")}
                  </button>
                </div>
              ) : revise.phase === "compare" ? (
                <div className="cmp">
                  <div className="side-l">
                    <span>{t(lang, "revise.before")}</span>
                  </div>
                  <SlidePreview
                    frame
                    slide={revise.baseSlide}
                    theme={content.template}
                    themeTokens={content.themeTokens}
                    n={safeCur + 1}
                    total={slides.length}
                  />
                  <div className="side-l">
                    <span style={{ color: "var(--accent)" }}>{t(lang, "revise.after")}</span>
                  </div>
                  <div className="after">
                    <SlidePreview
                      frame
                      slide={revise.suggestion}
                      theme={content.template}
                      themeTokens={content.themeTokens}
                      n={safeCur + 1}
                      total={slides.length}
                    />
                  </div>
                  <DiffList lang={lang} base={revise.baseSlide} suggestion={revise.suggestion} />
                  {revise.stale ? (
                    <div className="note warn">
                      <Icon name="triangle-alert" />
                      <div>{t(lang, "revise.editedWhileWorking")}</div>
                    </div>
                  ) : null}
                  <p className="tiny muted">{t(lang, "revise.applyNote")}</p>
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      className="btn primary"
                      type="button"
                      disabled={reviseBusy}
                      onClick={() => void applyRevision(revise.stale)}
                    >
                      <Icon
                        name={reviseBusy ? "loader-circle" : "check"}
                        className={reviseBusy ? "spin" : undefined}
                      />
                      {revise.stale ? t(lang, "revise.applyAnyway") : t(lang, "revise.apply")}
                    </button>
                    <button
                      className="btn"
                      type="button"
                      onClick={() => {
                        setRevise({ phase: "idle" });
                        showToast(t(lang, "revise.discarded"));
                      }}
                    >
                      <Icon name="undo-2" />
                      {t(lang, "revise.discard")}
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  <div>
                    <b style={{ fontSize: 15 }}>{t(lang, "revise.title", { n: safeCur + 1 })}</b>
                    <p className="small muted">{t(lang, "revise.body", { lang: deckLangName })}</p>
                  </div>

                  {revise.phase === "failed" ? (
                    <div className="note err" role="alert">
                      <Icon name="circle-alert" />
                      <div>{jobErrorText(lang, revise.errorCode)}</div>
                    </div>
                  ) : null}

                  {!hasKey ? (
                    <div className="lock">
                      <span className="lk">
                        <Icon name="key-round" />
                      </span>
                      <b>{t(lang, "revise.needKeyTitle")}</b>
                      <p className="small muted">{t(lang, "revise.needKeyBody")}</p>
                      <Link
                        className="btn primary sm"
                        to="/settings"
                        search={{ tab: "provider" }}
                        style={{ justifySelf: "start" }}
                      >
                        <Icon name="key-round" />
                        {t(lang, "revise.useOwnKey")}
                      </Link>
                    </div>
                  ) : null}

                  <div className="aiacts">
                    <button
                      className={`aia${hasKey ? "" : " dis"}`}
                      type="button"
                      disabled={!hasKey || reviseBusy}
                      onClick={() => void startRevise("shorten")}
                    >
                      <span className="ai-i">
                        <Icon name="minimize-2" />
                      </span>
                      <span>
                        <b>{t(lang, "revise.shorten")}</b>
                        <small>{t(lang, "revise.shortenHint")}</small>
                      </span>
                      <Icon name="chevron-right" />
                    </button>
                    <button
                      className={`aia${hasKey ? "" : " dis"}`}
                      type="button"
                      disabled={!hasKey || reviseBusy}
                      onClick={() => void startRevise("clarify")}
                    >
                      <span className="ai-i">
                        <Icon name="lightbulb" />
                      </span>
                      <span>
                        <b>{t(lang, "revise.clarify")}</b>
                        <small>{t(lang, "revise.clarifyHint")}</small>
                      </span>
                      <Icon name="chevron-right" />
                    </button>
                  </div>

                  <div className="field">
                    <label className="label" htmlFor="instr">
                      {t(lang, "revise.custom")}
                      <span className={`cnt${customLen > 200 ? " over" : ""}`}>
                        {customLen} / 200
                      </span>
                    </label>
                    <div className="inwrap">
                      <input
                        className="input"
                        id="instr"
                        maxLength={220}
                        placeholder={t(lang, "revise.customPlaceholder")}
                        disabled={!hasKey || reviseBusy}
                        value={customInstruction}
                        onChange={(e) => setCustomInstruction(e.target.value)}
                      />
                      <button
                        className="in-btn"
                        type="button"
                        aria-label={t(lang, "revise.send")}
                        disabled={
                          !hasKey || reviseBusy || !customInstruction.trim() || customLen > 200
                        }
                        onClick={() => void startRevise("custom", customInstruction.trim())}
                      >
                        <Icon name="send" />
                      </button>
                    </div>
                  </div>

                  <div className="note">
                    <Icon name="shield-check" />
                    <div className="small">{t(lang, "revise.contextNote")}</div>
                  </div>

                  {serverDeck.snapshot ? (
                    <button className="btn sm" type="button" onClick={() => void undoRevision()}>
                      <Icon name="undo-2" size="sm" />
                      {t(lang, "revise.undoRevision")}
                    </button>
                  ) : null}
                </>
              )
            ) : null}
          </div>
        </aside>
      </div>

      {toast ? (
        <div className="toasts" role="status" aria-live="polite">
          <div className="toast">
            <Icon
              name={toast.err ? "circle-alert" : "circle-check"}
              className={toast.err ? "t-err" : "t-ok"}
            />
            <span>{toast.text}</span>
            {toast.actionLabel && toast.onAction ? (
              <button
                type="button"
                className="tbtn"
                onClick={() => {
                  toast.onAction?.();
                  setToast(null);
                }}
              >
                {toast.actionLabel}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {exportOpen ? (
        <ExportModal
          lang={lang}
          content={content}
          overflowIndices={overflowIndices}
          onClose={() => setExportOpen(false)}
          onGoToSlide={(idx) => selectSlide(idx)}
        />
      ) : null}

      {deleteOpen ? (
        <Modal
          onClose={() => setDeleteOpen(false)}
          icon="trash-2"
          iconClass="err"
          title={t(lang, "dashboard.deleteTitle")}
          subtitle={content.title}
          footer={
            <>
              <button type="button" className="btn" onClick={() => setDeleteOpen(false)}>
                {t(lang, "export.cancel")}
              </button>
              <button
                type="button"
                className="btn danger"
                disabled={deleteBusy}
                onClick={() => void handleDeleteDeck()}
              >
                {deleteBusy ? (
                  <Icon name="loader-circle" className="spin" />
                ) : (
                  <Icon name="trash-2" />
                )}
                {t(lang, "dashboard.deleteDeck")}
              </button>
            </>
          }
        >
          <p className="small muted">{t(lang, "dashboard.deleteBody")}</p>
        </Modal>
      ) : null}

      <DeckOverflowProbe decks={probeDecks} width={stageWidth} onMeasure={onProbeMeasure} />
    </div>
  );
}

function EditorTextField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <div className="field">
      <label className="label" htmlFor={id}>
        {label}
      </label>
      <input id={id} className="input" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function ItemsEditor({
  label,
  ariaPrefix,
  items,
  onChange,
  addLabel,
  removeLabel,
  minItems = 1,
  maxItems,
  fixedCount = false,
}: {
  label?: React.ReactNode;
  ariaPrefix: string;
  items: string[];
  onChange: (items: string[]) => void;
  addLabel: string;
  removeLabel: string;
  minItems?: number;
  maxItems?: number;
  fixedCount?: boolean;
}) {
  return (
    <div className="blk">
      {label ? <span className="label">{label}</span> : null}
      <div className="items">
        {items.map((item, i) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: list rows are position-based by design
            key={i}
            className="itm"
          >
            <span className="h" aria-hidden="true">
              <Icon name="grip-vertical" size="sm" />
            </span>
            <input
              className="input"
              value={item}
              aria-label={`${ariaPrefix} ${i + 1}`}
              onChange={(e) => onChange(items.map((x, xi) => (xi === i ? e.target.value : x)))}
            />
            <button
              type="button"
              className="btn icon sm ghost"
              aria-label={removeLabel}
              disabled={fixedCount || items.length <= minItems}
              onClick={() => onChange(items.filter((_, xi) => xi !== i))}
            >
              <Icon name="x" size="sm" />
            </button>
          </div>
        ))}
        {!fixedCount ? (
          <button
            type="button"
            className="btn sm ghost"
            style={{ justifySelf: "start" }}
            disabled={maxItems !== undefined && items.length >= maxItems}
            onClick={() => onChange([...items, ""])}
          >
            <Icon name="plus" size="sm" />
            {addLabel}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function DiffList({
  lang,
  base,
  suggestion,
}: {
  lang: Lang;
  base: DeckSlide;
  suggestion: DeckSlide;
}) {
  const before = slideLines(base);
  const after = slideLines(suggestion);
  const beforeSet = new Set(before);
  const afterSet = new Set(after);
  const removed = before.filter((x) => !afterSet.has(x));
  const added = after.filter((x) => !beforeSet.has(x));
  const titleChanged = base.t !== suggestion.t;
  if (!titleChanged && removed.length === 0 && added.length === 0) return null;

  return (
    <ul className="diff">
      {titleChanged ? (
        <>
          <li className="del">{base.t}</li>
          <li className="add">{suggestion.t}</li>
        </>
      ) : null}
      {removed.slice(0, 2).map((line) => (
        <li key={`del-${line}`} className="del">
          {line}
        </li>
      ))}
      {removed.length > 2 ? (
        <li className="del" style={{ textDecoration: "none" }}>
          {t(lang, "revise.moreRemoved", { n: removed.length - 2 })}
        </li>
      ) : null}
      {added.map((line) => (
        <li key={`add-${line}`} className="add">
          {line}
        </li>
      ))}
    </ul>
  );
}
