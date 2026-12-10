/**
 * Tiny code tokenizer shared by the web preview and the PPTX engine.
 * Ported from the design mockup's hl() logic (slides.js):
 * comments and strings first, then keywords, then function-call names.
 * Output is pure data (text segments) — never HTML or executable code.
 */
export type CodeTokenKind = "plain" | "keyword" | "string" | "comment" | "function";

export interface CodeToken {
  text: string;
  kind: CodeTokenKind;
}

const TOKEN_RE =
  /(\/\/[^\n]*|#[^\n{]*$)|('[^'\n]*'|"[^"\n]*"|`[^`\n]*`)|\b(const|let|await|async|if|else|throw|new|return|function|def|for|in|import|from|export|try|catch|null|true|false)\b|([A-Za-z_][\w]*)(?=\()/gm;

export function tokenizeLine(line: string): CodeToken[] {
  const tokens: CodeToken[] = [];
  let last = 0;
  for (const m of line.matchAll(TOKEN_RE)) {
    const idx = m.index ?? 0;
    if (idx > last) tokens.push({ text: line.slice(last, idx), kind: "plain" });
    const [full, comment, str, keyword] = m;
    const kind: CodeTokenKind = comment
      ? "comment"
      : str
        ? "string"
        : keyword
          ? "keyword"
          : "function";
    tokens.push({ text: full, kind });
    last = idx + full.length;
  }
  if (last < line.length) tokens.push({ text: line.slice(last), kind: "plain" });
  if (tokens.length === 0) tokens.push({ text: " ", kind: "plain" });
  return tokens;
}

export function tokenizeCode(code: string): CodeToken[][] {
  return code.split("\n").map(tokenizeLine);
}
