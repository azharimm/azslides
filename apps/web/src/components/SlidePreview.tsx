import type { TemplateId } from "@azslides/shared";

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
}

const ul = (items: string[]) => (
  <ul className="sl-ul">
    {items.map((x) => (
      <li key={x}>{x}</li>
    ))}
  </ul>
);

/** Static Phase 1 preview renderer (full SlideFrame lands in Phase 2). */
export function SlidePreview({
  slide,
  theme,
  n = 1,
  total = 1,
}: {
  slide: PreviewSlide;
  theme: TemplateId;
  n?: number;
  total?: number;
}) {
  const s = slide;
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
    body = <div className="sl-code">{s.code ?? ""}</div>;
  } else if (s.ly === "diagram") {
    body = (
      <>
        <div className="sl-flow">
          {(s.nodes ?? []).map((nd, i) => (
            <span key={nd} style={{ display: "contents" }}>
              {i > 0 ? (
                <span className="sl-edge">
                  <span>{(s.edges ?? [])[i - 1] ?? ""}</span>
                  <i />
                </span>
              ) : null}
              <span className="sl-node">{nd}</span>
            </span>
          ))}
        </div>
        {s.cap ? <p className="sl-cap">{s.cap}</p> : null}
      </>
    );
  } else if (s.ly === "quote") {
    body = (
      <blockquote className="sl-quote">
        <p>“{s.quote}”</p>
        {s.by ? <footer>— {s.by}</footer> : null}
      </blockquote>
    );
  }

  return (
    <div className={`sl th-${theme} ly-${s.ly}`} role="img" aria-label={s.t}>
      <div className="sl-in">
        {s.kick ? <div className="sl-kick">{s.kick}</div> : null}
        <h3 className="sl-t">{s.t}</h3>
        <div className="sl-body">{body}</div>
      </div>
      {s.ly !== "cover" ? (
        <div className="sl-pg">
          {n} / {total}
        </div>
      ) : null}
    </div>
  );
}
