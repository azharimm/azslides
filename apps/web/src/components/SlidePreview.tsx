import {
  type DeckTemplateChoice,
  isCoreTemplate,
  resolveThemePalette,
  type ThemeTokens,
  tokenizeCode,
} from "@azslides/shared";
import { useEffect, useRef, useState } from "react";

export interface PreviewSlide {
  ly: "cover" | "bullets" | "two" | "code" | "diagram" | "quote" | "end";
  kick?: string;
  t: string;
  sub?: string;
  p?: string;
  items?: string[];
  cols?: { h: string; items: string[] }[];
  code?: string;
  nodes?: string[];
  edges?: string[];
  cap?: string;
  quote?: string;
  by?: string;
  /** Sample slide flagged as intentionally too dense (design deck data). */
  over?: boolean;
}

const ul = (items: string[]) => (
  <ul className="sl-ul">
    {items.map((x) => (
      <li key={x}>{x}</li>
    ))}
  </ul>
);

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

  // biome-ignore lint/correctness/useExhaustiveDependencies: re-measure when the slide object changes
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
  }, [s]);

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
  }

  const content = (
    <>
      <div className="sl-in">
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
      </div>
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
