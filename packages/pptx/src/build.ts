import type { DeckDocument, SlideBlock } from "@azslides/shared";
import PptxGenJS from "pptxgenjs";
import { highlightCode } from "./highlight.ts";
import { FONTS, THEMES } from "./themes.ts";

const W = 13.3333;
const H = 7.5;
const MX = 0.9; // side margin (inches), mirrors design padding

type Theme = (typeof THEMES)[keyof typeof THEMES];

function addHeader(
  pptx: PptxGenJS,
  slide: PptxGenJS.Slide,
  s: SlideBlock,
  theme: Theme,
  n: number,
  total: number,
) {
  slide.background = { color: theme.bg };
  if (s.kick) {
    slide.addText(s.kick.toUpperCase(), {
      x: MX,
      y: 0.45,
      w: W - MX * 2,
      h: 0.35,
      fontFace: FONTS.mono,
      fontSize: 13,
      color: theme.kick,
      bold: true,
    });
  }
  const isCover = s.ly === "cover" || s.ly === "end";
  slide.addText(s.t, {
    x: MX,
    y: isCover ? 2.6 : 0.9,
    w: W - MX * 2,
    h: isCover ? 1.6 : 1.1,
    fontFace: FONTS.sans,
    fontSize: isCover ? 44 : 32,
    bold: true,
    color: theme.ink,
  });
  if (!isCover) {
    slide.addText(`${n} / ${total}`, {
      x: W - MX - 1.2,
      y: H - 0.55,
      w: 1.2,
      h: 0.3,
      align: "right",
      fontFace: FONTS.mono,
      fontSize: 11,
      color: theme.sub,
    });
  }
  void pptx;
}

function bulletRuns(items: string[], theme: Theme, fontSize: number): PptxGenJS.TextProps[] {
  return items.map((text) => ({
    text,
    options: {
      fontFace: FONTS.sans,
      fontSize,
      color: theme.ink,
      bullet: theme.bulletCharacterCode
        ? { type: "bullet" as const, characterCode: theme.bulletCharacterCode }
        : true,
      breakLine: true,
      paraSpaceAfterPt: 10,
    },
  }));
}

function addBody(slide: PptxGenJS.Slide, s: SlideBlock, theme: Theme) {
  const contentW = W - MX * 2;
  switch (s.ly) {
    case "cover":
    case "end":
      if (s.sub) {
        slide.addText(s.sub, {
          x: MX,
          y: 4.35,
          w: contentW * 0.72,
          h: 0.9,
          fontFace: FONTS.sans,
          fontSize: 20,
          color: theme.sub,
        });
      }
      break;
    case "bullets": {
      let y = 2.15;
      if (s.p) {
        slide.addText(s.p, {
          x: MX,
          y,
          w: contentW * 0.88,
          h: 0.6,
          fontFace: FONTS.sans,
          fontSize: 16,
          color: theme.sub,
        });
        y += 0.75;
      }
      slide.addText(bulletRuns(s.items, theme, 20), {
        x: MX,
        y,
        w: contentW,
        h: H - y - 0.8,
        valign: "top",
      });
      break;
    }
    case "two": {
      const gap = 0.4;
      const colW = (contentW - gap) / 2;
      s.cols.forEach((col, i) => {
        const x = MX + i * (colW + gap);
        slide.addShape("roundRect", {
          x,
          y: 2.2,
          w: colW,
          h: 4.2,
          fill: { color: theme.panelBg },
          line: { color: theme.panelInk, width: 0.75 },
        });
        slide.addText(col.h, {
          x: x + 0.3,
          y: 2.45,
          w: colW - 0.6,
          h: 0.45,
          fontFace: FONTS.sans,
          fontSize: 20,
          bold: true,
          color: theme.kick,
        });
        slide.addText(bulletRuns(col.items, theme, 16), {
          x: x + 0.3,
          y: 3.05,
          w: colW - 0.6,
          h: 3.1,
          valign: "top",
        });
      });
      break;
    }
    case "code": {
      slide.addShape("roundRect", {
        x: MX,
        y: 2.15,
        w: contentW,
        h: 4.35,
        fill: { color: theme.codeBg },
        line: { color: theme.codeInk, width: 0.75 },
      });
      const lines = highlightCode(s.code, theme, 15);
      const runs = lines.flatMap((line, i) =>
        line.map((r, j) => ({
          text: r.text,
          options: { ...r.options, breakLine: j === line.length - 1 && i < lines.length - 1 },
        })),
      );
      slide.addText(runs, {
        x: MX + 0.35,
        y: 2.4,
        w: contentW - 0.7,
        h: 3.9,
        valign: "top",
        lineSpacingMultiple: 1.25,
      });
      break;
    }
    case "diagram": {
      const n = s.nodes.length;
      const gapEdge = 1.55;
      const nodeW = Math.min(3.1, (contentW - gapEdge * (n - 1)) / n);
      const totalW = nodeW * n + gapEdge * (n - 1);
      let x = MX + (contentW - totalW) / 2;
      const y = 3.1;
      s.nodes.forEach((node, i) => {
        slide.addShape("roundRect", {
          x,
          y,
          w: nodeW,
          h: 1.05,
          fill: { color: theme.nodeBg },
          line: { color: theme.nodeBorder, width: 1.5 },
        });
        slide.addText(node, {
          x: x + 0.1,
          y: y + 0.32,
          w: nodeW - 0.2,
          h: 0.45,
          align: "center",
          fontFace: FONTS.sans,
          fontSize: 17,
          bold: true,
          color: theme.nodeInk,
        });
        if (i < n - 1) {
          slide.addShape("line", {
            x: x + nodeW,
            y: y + 0.52,
            w: gapEdge,
            h: 0,
            line: { color: theme.ink, width: 2, endArrowType: "triangle" },
          });
          const label = s.edges[i] ?? "";
          if (label) {
            slide.addText(label, {
              x: x + nodeW - 0.15,
              y: y - 0.05,
              w: gapEdge + 0.3,
              h: 0.32,
              align: "center",
              fontFace: FONTS.mono,
              fontSize: 11,
              color: theme.sub,
            });
          }
        }
        x += nodeW + gapEdge;
      });
      if (s.cap) {
        slide.addText(s.cap, {
          x: MX,
          y: 4.75,
          w: contentW,
          h: 0.5,
          align: "center",
          fontFace: FONTS.sans,
          fontSize: 15,
          color: theme.sub,
        });
      }
      break;
    }
    case "quote":
      slide.addText("\u201C", {
        x: MX,
        y: 1.95,
        w: 1.2,
        h: 1.0,
        fontFace: FONTS.sans,
        fontSize: 54,
        bold: true,
        color: theme.kick,
      });
      slide.addText(s.quote, {
        x: MX,
        y: 3.0,
        w: contentW * 0.86,
        h: 2.2,
        fontFace: FONTS.sans,
        fontSize: 28,
        bold: true,
        color: theme.ink,
      });
      if (s.by) {
        slide.addText(`\u2014 ${s.by}`, {
          x: MX,
          y: 5.35,
          w: contentW * 0.86,
          h: 0.45,
          fontFace: FONTS.sans,
          fontSize: 15,
          color: theme.sub,
        });
      }
      break;
  }
}

/**
 * Build a native, editable PPTX from a structured deck.
 * Every text/code/diagram element is a real PowerPoint shape or textbox.
 */
export function buildPptx(deck: DeckDocument): PptxGenJS {
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: "AZSLIDES_WIDE", width: W, height: H });
  pptx.layout = "AZSLIDES_WIDE";
  pptx.title = deck.title;
  pptx.author = "AzSlides";

  const theme = THEMES[deck.template];
  deck.slides.forEach((s, i) => {
    const slide = pptx.addSlide();
    slide.background = { color: theme.bg };
    addHeader(pptx, slide, s, theme, i + 1, deck.slides.length);
    addBody(slide, s, theme);
    if (s.notes) slide.addNotes(s.notes);
  });
  return pptx;
}

/** Browser/Worker-friendly export: returns raw PPTX bytes. */
export async function deckToPptxBytes(deck: DeckDocument): Promise<Uint8Array> {
  const pptx = buildPptx(deck);
  const out = await pptx.write({ outputType: "arraybuffer" });
  return new Uint8Array(out as ArrayBuffer);
}

export function slugifyTitle(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-")
    .replace(/-+/g, "-");
  return slug || "azslides-deck";
}
