import type { PptxTheme } from "./themes.ts";
import { FONTS } from "./themes.ts";

export interface CodeRun {
  text: string;
  options: { color: string; bold?: boolean; italic?: boolean; fontFace: string; fontSize: number };
}

// Simplified port of the design mockup tokenizer (slides.js hl()):
// comments and strings first, then keywords, then function-call names.
const TOKEN_RE =
  /(\/\/[^\n]*|#[^\n{]*$)|('[^'\n]*'|"[^"\n]*"|`[^`\n]*`)|\b(const|let|await|async|if|else|throw|new|return|function|def|for|in|import|from|export|try|catch|null|true|false)\b|([A-Za-z_][\w]*)(?=\()/gm;

export function highlightCode(code: string, theme: PptxTheme, fontSize: number): CodeRun[][] {
  const base = { fontFace: FONTS.mono, fontSize };
  return code.split("\n").map((line) => {
    const runs: CodeRun[] = [];
    let last = 0;
    for (const m of line.matchAll(TOKEN_RE)) {
      const idx = m.index ?? 0;
      if (idx > last)
        runs.push({ text: line.slice(last, idx), options: { color: theme.codeInk, ...base } });
      const [full, comment, str, keyword] = m;
      const color = comment
        ? theme.codeComment
        : str
          ? theme.codeString
          : keyword
            ? theme.codeKeyword
            : theme.codeFunction;
      runs.push({
        text: full,
        options: {
          color,
          bold: Boolean(keyword),
          italic: Boolean(comment),
          ...base,
        },
      });
      last = idx + full.length;
    }
    if (last < line.length)
      runs.push({ text: line.slice(last), options: { color: theme.codeInk, ...base } });
    if (runs.length === 0) runs.push({ text: " ", options: { color: theme.codeInk, ...base } });
    return runs;
  });
}
