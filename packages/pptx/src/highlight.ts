import { type CodeTokenKind, tokenizeCode } from "@azslides/shared";
import type { PptxTheme } from "./themes.ts";
import { FONTS } from "./themes.ts";

export interface CodeRun {
  text: string;
  options: {
    color: string;
    bold?: boolean;
    italic?: boolean;
    fontFace: string;
    fontSize: number;
  };
}

const KIND_STYLE: Record<
  CodeTokenKind,
  { colorOf: (t: PptxTheme) => string; bold?: boolean; italic?: boolean }
> = {
  plain: { colorOf: (t) => t.codeInk },
  keyword: { colorOf: (t) => t.codeKeyword, bold: true },
  string: { colorOf: (t) => t.codeString },
  comment: { colorOf: (t) => t.codeComment, italic: true },
  function: { colorOf: (t) => t.codeFunction },
};

/** Map shared tokenizer output to pptxgenjs rich-text runs per theme. */
export function highlightCode(code: string, theme: PptxTheme, fontSize: number): CodeRun[][] {
  return tokenizeCode(code).map((line) =>
    line.map((tok) => {
      const style = KIND_STYLE[tok.kind];
      return {
        text: tok.text,
        options: {
          color: style.colorOf(theme),
          bold: style.bold,
          italic: style.italic,
          fontFace: FONTS.mono,
          fontSize,
        },
      };
    }),
  );
}
