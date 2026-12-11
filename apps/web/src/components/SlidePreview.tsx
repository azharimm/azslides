import {
  type DeckTemplateChoice,
  isCoreTemplate,
  resolveThemePalette,
  type SlideBlock,
  type SlideMedia,
  type ThemeTokens,
  tokenizeCode,
} from "@azslides/shared";
import { useEffect, useRef, useState } from "react";
import { mediaUrl } from "../api.ts";

export type PreviewSlide = SlideBlock & {
  /** Sample slide flagged as intentionally too dense (design deck data). */
  over?: boolean;
};

const ul = (items: string[]) => (
  <ul className="sl-ul">
    {items.map((x, i) => (
      // biome-ignore lint/suspicious/noArrayIndexKey: list order tracks slide items
      <li key={`${i}-${x}`}>{x}</li>
    ))}
  </ul>
);

function isAllowedStockHotlink(rawUrl: string | undefined): rawUrl is string {
  if (!rawUrl) return false;
  try {
    const u = new URL(rawUrl);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return false;
    const host = u.hostname.toLowerCase();
    return (
      host === "images.unsplash.com" || host === "plus.unsplash.com" || host === "images.pexels.com"
    );
  } catch {
    return false;
  }
}

function isSafeHttpsLink(rawUrl: string | undefined): rawUrl is string {
  if (!rawUrl) return false;
  try {
    const u = new URL(rawUrl);
    return u.protocol === "https:" && !u.username && !u.password && !u.port;
  } catch {
    return false;
  }
}

function parseCreditParts(credit: string | undefined): {
  photographer: string;
  providerLabel: string;
} {
  if (!credit) return { photographer: "Creator", providerLabel: "Unsplash" };
  const sep = " · ";
  const idx = credit.lastIndexOf(sep);
  if (idx === -1) return { photographer: credit, providerLabel: "Unsplash" };
  return {
    photographer: credit.slice(0, idx).trim() || "Creator",
    providerLabel: credit.slice(idx + sep.length).trim() || "Unsplash",
  };
}

function SlideCredit({ media }: { media: SlideMedia }) {
  if (isSafeHttpsLink(media.creditUrl) && isSafeHttpsLink(media.providerUrl)) {
    const { photographer, providerLabel } = parseCreditParts(media.credit);
    return (
      <>
        Photo by{" "}
        <a
          href={media.creditUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
        >
          {photographer}
        </a>{" "}
        on{" "}
        <a
          href={media.providerUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={(e) => e.stopPropagation()}
        >
          {providerLabel}
        </a>
      </>
    );
  }
  return <>{media.credit}</>;
}

function SlideMediaImg({
  media,
  alt,
  className,
}: {
  media: SlideMedia;
  alt: string;
  className: string;
}) {
  const hotlink = isAllowedStockHotlink(media.hotlinkUrl) ? media.hotlinkUrl : null;
  const [failedHotlink, setFailedHotlink] = useState<string | null>(null);
  const src = hotlink && failedHotlink !== hotlink ? hotlink : mediaUrl(media.assetId);
  return (
    <img
      src={src}
      alt={alt}
      className={className}
      loading="lazy"
      onError={() => {
        if (hotlink && failedHotlink !== hotlink) setFailedHotlink(hotlink);
      }}
    />
  );
}

function MediaBox({
  media,
  className,
  skipMedia = false,
}: {
  media?: SlideMedia;
  className?: string;
  skipMedia?: boolean;
}) {
  if (!media?.assetId) {
    return (
      <div
        className={`sl-media-box is-empty${className ? ` ${className}` : ""}`}
        aria-hidden="true"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          aria-hidden="true"
        >
          <rect x="3" y="4" width="18" height="16" rx="2.5" />
          <circle cx="8.5" cy="9.5" r="1.5" />
          <path d="M21 16l-4.5-4.5a1.5 1.5 0 0 0-2.1 0L7 19" />
        </svg>
      </div>
    );
  }
  const hasCap = Boolean(media.caption || media.credit || (media.creditUrl && media.providerUrl));
  return (
    <figure className={`sl-media-box${className ? ` ${className}` : ""}`}>
      <div className="sl-media-frame">
        {skipMedia ? (
          <div className={`sl-img fit-${media.fit ?? "cover"}`} aria-hidden="true" />
        ) : (
          <SlideMediaImg
            media={media}
            alt={media.alt || ""}
            className={`sl-img fit-${media.fit ?? "cover"}`}
          />
        )}
      </div>
      {hasCap ? (
        <figcaption className="sl-media-cap">
          {media.caption ? <span>{media.caption}</span> : null}
          {media.caption && (media.credit || (media.creditUrl && media.providerUrl)) ? " · " : null}
          {media.credit || (media.creditUrl && media.providerUrl) ? (
            <SlideCredit media={media} />
          ) : null}
        </figcaption>
      ) : null}
    </figure>
  );
}

function CodeBlock({ code }: { code: string }) {
  return (
    <div className="sl-code">
      {tokenizeCode(code).map((line, li) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static token list, order never changes
        <div key={li}>
          {line.map((tok, ti) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: static token list, order never changes
            <span key={ti} className={`tok-${tok.kind === "plain" ? "p" : tok.kind[0]}`}>
              {tok.text}
            </span>
          ))}
          {line.length === 1 && line[0]?.text === " " ? " " : null}
        </div>
      ))}
    </div>
  );
}

/**
 * Slide renderer shared by landing/templates/preview.
 * Phase 2 adds real overflow detection: after fonts load, body content
 * taller than its box (scrollHeight > clientHeight + 2) is flagged (F07).
 */
export function SlidePreview({
  slide,
  theme,
  themeTokens,
  n = 1,
  total = 1,
  onOverflow,
  showOverflowBadge = false,
  showOverflowLine = true,
  skipMedia = false,
  frame = false,
  className,
  style,
}: {
  slide: PreviewSlide;
  theme: DeckTemplateChoice;
  themeTokens?: ThemeTokens | null;
  n?: number;
  total?: number;
  onOverflow?: (overflow: boolean) => void;
  showOverflowBadge?: boolean;
  /** Draw the red bottom overflow indicator line when overflowing. */
  showOverflowLine?: boolean;
  /** Skip loading external media images (used by offscreen overflow probes). */
  skipMedia?: boolean;
  /** Wrap in the design `.sframe` (shadowed card) used by marketing showcases. */
  frame?: boolean;
  className?: string;
  style?: React.CSSProperties;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const onOverflowRef = useRef(onOverflow);
  onOverflowRef.current = onOverflow;
  const [overflow, setOverflow] = useState(false);
  const s = slide;

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure when slide or theme changes
  useEffect(() => {
    let cancelled = false;
    const measure = () => {
      const el = bodyRef.current;
      if (!el || cancelled) return;
      const over = el.scrollHeight > el.clientHeight + 2;
      setOverflow(over);
      onOverflowRef.current?.(over);
    };
    const t = requestAnimationFrame(measure);
    if (document.fonts?.ready) void document.fonts.ready.then(measure);
    const ro = bodyRef.current ? new ResizeObserver(measure) : null;
    if (bodyRef.current && ro) ro.observe(bodyRef.current);
    return () => {
      cancelled = true;
      cancelAnimationFrame(t);
      ro?.disconnect();
    };
  }, [s, theme, themeTokens]);

  let body: React.ReactNode = null;
  if (s.ly === "cover" || s.ly === "end") {
    body = s.sub ? <p className="sl-sub">{s.sub}</p> : null;
  } else if (s.ly === "bullets") {
    body = (
      <>
        {s.p ? <p className="sl-p">{s.p}</p> : null}
        {ul(s.items ?? [])}
      </>
    );
  } else if (s.ly === "two") {
    body = (
      <div className="sl-cols">
        {(s.cols ?? []).map((c) => (
          <div className="sl-col" key={c.h}>
            <h4>{c.h}</h4>
            {ul(c.items)}
          </div>
        ))}
      </div>
    );
  } else if (s.ly === "code") {
    body = <CodeBlock code={s.code ?? ""} />;
  } else if (s.ly === "diagram") {
    body = (
      <>
        <div className="sl-flow">
          {(s.nodes ?? []).map((nd, i) => {
            const occ = (s.nodes ?? []).slice(0, i).filter((x) => x === nd).length;
            return (
              <span key={occ > 0 ? `${nd}#${occ}` : nd} style={{ display: "contents" }}>
                {i > 0 ? (
                  <span className="sl-edge">
                    <span>{(s.edges ?? [])[i - 1] ?? ""}</span>
                    <i />
                  </span>
                ) : null}
                <span className="sl-node">{nd}</span>
              </span>
            );
          })}
        </div>
        {s.cap ? <p className="sl-cap">{s.cap}</p> : null}
      </>
    );
  } else if (s.ly === "quote") {
    body = (
      <blockquote className="sl-quote">
        <span className="qm" aria-hidden="true">
          “
        </span>
        <p>{s.quote}</p>
        {s.by ? <footer>— {s.by}</footer> : null}
      </blockquote>
    );
  } else if (s.ly === "stats") {
    const count = Math.min(4, Math.max(2, s.items.length));
    body = (
      <div className={`sl-stats sl-stats-${count}`}>
        {s.items.map((it, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: ordered metric cards
          <div className="sl-stat" key={`${i}-${it.label}`}>
            <div className="sl-stat-val">{it.value}</div>
            <div className="sl-stat-lbl">{it.label}</div>
            {it.note ? <div className="sl-stat-note">{it.note}</div> : null}
          </div>
        ))}
      </div>
    );
  } else if (s.ly === "timeline") {
    body = (
      <div className="sl-tl">
        {s.steps.map((st, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: ordered timeline steps
          <div className="sl-tl-step" key={`${i}-${st.title}`}>
            <div className="sl-tl-head">
              <span className="sl-tl-dot">{st.step || String(i + 1).padStart(2, "0")}</span>
              {i < s.steps.length - 1 ? <span className="sl-tl-line" aria-hidden="true" /> : null}
            </div>
            <div className="sl-tl-card">
              <h4>{st.title}</h4>
              {st.detail ? <p>{st.detail}</p> : null}
            </div>
          </div>
        ))}
      </div>
    );
  } else if (s.ly === "table") {
    body = (
      <>
        <div className="sl-tbl-wrap">
          <table className="sl-tbl">
            <thead>
              <tr>
                {s.headers.map((h, i) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: ordered table columns
                  <th key={`${i}-${h}`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {s.rows.map((row, ri) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: ordered table rows
                <tr key={ri}>
                  {s.headers.map((_, ci) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: positional table cells
                    <td key={ci}>{row[ci] ?? ""}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {s.cap ? <p className="sl-cap">{s.cap}</p> : null}
      </>
    );
  } else if (s.ly === "cards") {
    const count = Math.min(4, Math.max(2, s.cards.length));
    body = (
      <div className={`sl-cards sl-cards-${count}`}>
        {s.cards.map((c, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: ordered feature cards
          <div className="sl-card" key={`${i}-${c.title}`}>
            {c.tag ? <span className="sl-card-tag">{c.tag}</span> : null}
            <h4>{c.title}</h4>
            <p>{c.body}</p>
          </div>
        ))}
      </div>
    );
  } else if (s.ly === "callout") {
    body = (
      <div className="sl-callout">
        <div className="sl-callout-box">
          <p>{s.highlight}</p>
        </div>
        {s.points && s.points.length > 0 ? ul(s.points) : null}
      </div>
    );
  } else if (s.ly === "split") {
    body = (
      <div className={`sl-split${s.media?.position === "left" ? " is-left" : ""}`}>
        <div className="sl-split-txt">
          {s.p ? <p className="sl-p">{s.p}</p> : null}
          {ul(s.items ?? [])}
        </div>
        <MediaBox media={s.media} skipMedia={skipMedia} />
      </div>
    );
  } else if (s.ly === "media") {
    body = (
      <div className="sl-media-layout">
        {s.sub ? <p className="sl-p">{s.sub}</p> : null}
        <MediaBox media={s.media} className="sl-media-hero" skipMedia={skipMedia} />
      </div>
    );
  }

  const coverMedia = s.ly === "cover" ? s.media : undefined;
  const coverBg = coverMedia?.position === "cover";
  const coverSplit = Boolean(coverMedia && !coverBg);

  const headerAndBody = (
    <>
      {s.kick ? (
        <div className="sl-kick">
          {theme === "lesson" && s.ly !== "cover" && s.ly !== "end" ? (
            <span className="lnb">{n}</span>
          ) : null}
          {theme === "technical" ? <span style={{ color: "#a78bfa" }}>&gt; </span> : null}
          {s.kick}
        </div>
      ) : null}
      <h2 className="sl-t">{s.t}</h2>
      <div className="sl-body" ref={bodyRef}>
        {body}
      </div>
    </>
  );

  const content = (
    <>
      {coverBg && coverMedia?.assetId ? (
        <div className="sl-cover-bg" aria-hidden="true">
          {skipMedia ? null : (
            <SlideMediaImg media={coverMedia} alt="" className="sl-img fit-cover" />
          )}
          <div className="sl-cover-scrim" />
        </div>
      ) : null}
      {coverBg && coverMedia && !skipMedia && (coverMedia.credit || coverMedia.creditUrl) ? (
        <div className="sl-cover-credit">
          <SlideCredit media={coverMedia} />
        </div>
      ) : null}
      {coverSplit && coverMedia ? (
        <div className={`sl-in sl-cover-split${coverMedia.position === "left" ? " is-left" : ""}`}>
          <div className="sl-cover-txt">{headerAndBody}</div>
          <MediaBox media={coverMedia} className="sl-cover-img" skipMedia={skipMedia} />
        </div>
      ) : (
        <div className="sl-in">{headerAndBody}</div>
      )}
      {overflow && showOverflowLine && (showOverflowBadge || !!onOverflow) ? (
        <div className="sl-ovf" aria-hidden="true" />
      ) : null}
      {showOverflowBadge && overflow ? <div className="sl-ovf-badge">⚠ overflow</div> : null}
      {s.ly !== "cover" ? (
        <div className="sl-pg">
          {n} / {total}
        </div>
      ) : null}
    </>
  );

  const useTokenTheme = !isCoreTemplate(theme) || !!themeTokens;
  const palette = useTokenTheme ? resolveThemePalette(theme, themeTokens) : null;
  const themeClass = palette
    ? `th-tokens deco-${palette.deco} rad-${palette.radius}`
    : `th-${theme}`;
  const tokenVars = palette
    ? ({
        "--sl-bg": palette.bg,
        "--sl-ink": palette.ink,
        "--sl-sub": palette.sub,
        "--sl-accent": palette.accent,
        "--sl-accent-soft": palette.accentSoft,
        "--sl-panel": palette.panel,
        "--sl-panel-border": palette.panelBorder,
        "--sl-code-bg": palette.codeBg,
        "--sl-code-border": palette.codeBorder,
        "--sl-code-ink": palette.codeInk,
        "--sl-tok-k": palette.codeKeyword,
        "--sl-tok-s": palette.codeString,
        "--sl-tok-c": palette.codeComment,
        "--sl-tok-f": palette.codeFunction,
        "--sl-node-bg": palette.nodeBg,
        "--sl-node-ink": palette.nodeInk,
        "--sl-node-border": palette.nodeBorder,
      } as React.CSSProperties)
    : undefined;

  if (frame) {
    return (
      <div className={`sframe${className ? ` ${className}` : ""}`} style={style}>
        <div
          className={`sl ${themeClass} ly-${s.ly}`}
          style={tokenVars}
          role="img"
          aria-label={s.t}
        >
          {content}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`sl ${themeClass} ly-${s.ly}${className ? ` ${className}` : ""}`}
      role="img"
      aria-label={s.t}
      style={{ ...tokenVars, ...style }}
    >
      {content}
    </div>
  );
}

export interface OverflowProbeDeck {
  id: string;
  slides: PreviewSlide[];
  template: DeckTemplateChoice;
  themeTokens?: ThemeTokens | null;
}

/**
 * Offscreen canonical-width slide renderer that measures real DOM overflow
 * identically across Dashboard, NewDeck, and Editor thumbnails.
 */
export function DeckOverflowProbe({
  decks,
  width = 720,
  onMeasure,
}: {
  decks: OverflowProbeDeck[];
  width?: number;
  onMeasure: (overflowsByDeck: Record<string, Record<number, boolean>>) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const onMeasureRef = useRef(onMeasure);
  onMeasureRef.current = onMeasure;

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure whenever probe deck contents or width change
  useEffect(() => {
    if (decks.length === 0) return;
    let cancelled = false;
    let innerRaf = 0;
    const measure = () => {
      const root = rootRef.current;
      if (!root || cancelled) return;
      const next: Record<string, Record<number, boolean>> = {};
      for (const d of decks) {
        next[d.id] = {};
      }
      const nodes = root.querySelectorAll<HTMLElement>("[data-probe-deck]");
      for (const node of nodes) {
        const deckId = node.dataset.probeDeck;
        const idxStr = node.dataset.probeSlide;
        if (!deckId || idxStr === undefined) continue;
        const idx = Number(idxStr);
        const body = node.querySelector<HTMLElement>(".sl-body");
        if (!body) continue;
        next[deckId] ??= {};
        next[deckId][idx] = body.scrollHeight > body.clientHeight + 2;
      }
      onMeasureRef.current(next);
    };
    const raf = requestAnimationFrame(measure);
    if (document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        if (!cancelled) innerRaf = requestAnimationFrame(measure);
      });
    }
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      if (innerRaf) cancelAnimationFrame(innerRaf);
    };
  }, [decks, width]);

  if (decks.length === 0) return null;

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      style={{
        position: "fixed",
        left: -10000,
        top: 0,
        width,
        visibility: "hidden",
        pointerEvents: "none",
        zIndex: -1,
        contain: "layout style",
      }}
    >
      {decks.map((d) =>
        d.slides.map((s, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: probe tracks positional slide indices
          <div key={`${d.id}::${i}`} data-probe-deck={d.id} data-probe-slide={i}>
            <SlidePreview
              slide={s}
              theme={d.template}
              themeTokens={d.themeTokens}
              n={i + 1}
              total={d.slides.length}
              skipMedia
              showOverflowLine={false}
            />
          </div>
        )),
      )}
    </div>
  );
}
