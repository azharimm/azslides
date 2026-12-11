import { contrastRatio, type DeckDocument, type SlideBlock } from "@azslides/shared";
import PptxGenJS from "pptxgenjs";
import { highlightCode } from "./highlight.ts";
import { FONTS, type PptxTheme, resolvePptxTheme } from "./themes.ts";

const W = 13.3333;
const H = 7.5;
const MX = 0.9;
const CONTENT_W = W - MX * 2;

export interface BuildOptions {
  /**
   * Decorative background images as data URIs
   * ("image/png;base64,..."), keyed by theme bgImage id.
   * Supplied by the caller (Node fs read, or Vite ?inline import in browser).
   * Without data, those themes fall back to their solid bg color.
   */
  bgData?: Partial<Record<"pitch" | "technical", string>>;
}

type Theme = PptxTheme;

function addDecorations(slide: PptxGenJS.Slide, theme: Theme) {
  if (theme.topStrip) {
    const colors = theme.topStripColors ?? ["EA580C", "F59E0B", "FDE3C8"];
    const segW = 1.1111;
    for (let i = 0; i < 12; i++) {
      slide.addShape("rect", {
        x: i * segW,
        y: 0,
        w: segW + 0.01,
        h: 0.09,
        fill: { color: colors[i % 3] },
        line: { type: "none" },
      });
    }
  }
  if (theme.topRule) {
    slide.addShape("rect", {
      x: MX,
      y: 0.42,
      w: CONTENT_W,
      h: 0.05,
      fill: { color: theme.ink },
      line: { type: "none" },
    });
  }
  if (theme.decoCircles) {
    slide.addShape("ellipse", {
      x: W - 1.7,
      y: -1.5,
      w: 3.2,
      h: 3.2,
      fill: { type: "none" },
      line: { color: theme.decoCircleColor ?? "EDE9FE", width: 2.5 },
    });
    slide.addShape("ellipse", {
      x: W - 1.15,
      y: H - 1.3,
      w: 0.3,
      h: 0.3,
      fill: { color: theme.decoDotColor ?? "F59E0B" },
      line: { type: "none" },
    });
  }
  if (theme.decoGlow) {
    slide.addShape("ellipse", {
      x: W - 2.2,
      y: -1.8,
      w: 4.2,
      h: 4.2,
      fill: { color: theme.accent, transparency: 88 },
      line: { type: "none" },
    });
  }
  if (theme.cornerTriangle) {
    slide.addShape("triangle", {
      x: W - 1.15,
      y: H - 2.3,
      w: 2.3,
      h: 2.3,
      rotate: 90,
      fill: { color: theme.accentBar && theme.decoCircleColor ? theme.accent : theme.ink },
      line: { type: "none" },
    });
  }
}

function addHeader(slide: PptxGenJS.Slide, s: SlideBlock, theme: Theme, n: number, total: number) {
  const isCover = s.ly === "cover" || s.ly === "end";
  if (s.kick) {
    let kickX = MX;
    if (theme.lessonBadge && !isCover) {
      slide.addShape("ellipse", {
        x: MX,
        y: 0.4,
        w: 0.44,
        h: 0.44,
        fill: { color: "EA580C" },
        line: { type: "none" },
      });
      slide.addText(String(n), {
        x: MX,
        y: 0.47,
        w: 0.44,
        h: 0.32,
        align: "center",
        fontFace: FONTS.sans,
        fontSize: 13,
        bold: true,
        color: "FFFFFF",
      });
      kickX = MX + 0.62;
    }
    const kickText = theme.kickUppercase ? s.kick.toUpperCase() : s.kick;
    const kickRuns: PptxGenJS.TextProps[] = [];
    if (theme.kickPrefix) {
      kickRuns.push({
        text: theme.kickPrefix,
        options: { color: theme.kickPrefixColor ?? theme.kick, fontSize: 13 },
      });
    }
    kickRuns.push({
      text: kickText,
      options: { color: theme.kick, fontSize: theme.kickMono ? 13 : 15, bold: true },
    });
    slide.addText(kickRuns, {
      x: kickX,
      y: 0.45,
      w: CONTENT_W - (kickX - MX),
      h: 0.35,
      fontFace: theme.kickMono ? FONTS.mono : FONTS.sans,
    });
  }

  const titleSize =
    s.ly === "cover"
      ? theme.coverTitleSize
      : s.ly === "end"
        ? theme.endTitleSize
        : s.ly === "quote"
          ? 20
          : theme.titleSize;
  const titleY = isCover ? 2.5 : 0.95;
  slide.addText(s.t, {
    x: MX,
    y: titleY,
    w: CONTENT_W,
    h: isCover ? 1.7 : 1.1,
    fontFace: FONTS.sans,
    fontSize: titleSize,
    bold: true,
    color: s.ly === "quote" ? theme.sub : theme.ink,
    valign: isCover ? "top" : "top",
  });

  if (theme.accentBar) {
    slide.addShape("rect", {
      x: MX,
      y: isCover ? 4.3 : 2.05,
      w: isCover ? 1.25 : 0.83,
      h: 0.08,
      fill: { color: theme.accent },
      line: { type: "none" },
    });
  }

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
}

function contrastTextHex(bgHex: string): string {
  const bg = `#${bgHex.replace(/^#/, "")}`;
  return contrastRatio("#FFFFFF", bg) >= contrastRatio("#111827", bg) ? "FFFFFF" : "111827";
}

function addPanelBox(
  slide: PptxGenJS.Slide,
  theme: Theme,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  if (theme.panelTopRule) {
    slide.addShape("rect", {
      x,
      y,
      w,
      h: 0.06,
      fill: { color: theme.ink },
      line: { type: "none" },
    });
  } else {
    slide.addShape(theme.panelSquare ? "rect" : "roundRect", {
      x,
      y,
      w,
      h,
      fill: { color: theme.panelBg, transparency: theme.panelTransparency },
      line: { color: theme.panelLine ?? theme.panelInk, width: 1 },
    });
  }
}

function bulletFontSize(count: number): number {
  return count <= 3 ? 22 : count <= 5 ? 20 : count <= 7 ? 18 : 16;
}

function bulletParas(items: string[], theme: Theme, fontSize: number): PptxGenJS.TextProps[] {
  if (theme.numberedBullets) {
    return items.flatMap(
      (text, i) =>
        [
          {
            text: `${i + 1}.  `,
            options: { fontFace: FONTS.sans, fontSize, bold: true, color: theme.kick },
          },
          {
            text,
            options: {
              fontFace: FONTS.sans,
              fontSize,
              color: theme.ink,
              breakLine: true,
              paraSpaceAfterPt: 10,
            },
          },
        ] as PptxGenJS.TextProps[],
    );
  }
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
  switch (s.ly) {
    case "cover":
    case "end": {
      if (s.sub) {
        slide.addText(s.sub, {
          x: MX,
          y: theme.accentBar ? 4.55 : 4.35,
          w: CONTENT_W * 0.72,
          h: 0.9,
          fontFace: FONTS.sans,
          fontSize: 20,
          color: theme.sub,
        });
      }
      break;
    }
    case "bullets": {
      let y = 2.15;
      if (s.p) {
        slide.addText(s.p, {
          x: MX,
          y,
          w: CONTENT_W * 0.88,
          h: 0.6,
          fontFace: FONTS.sans,
          fontSize: 16,
          color: theme.sub,
        });
        y += 0.75;
      }
      slide.addText(bulletParas(s.items, theme, bulletFontSize(s.items.length)), {
        x: MX,
        y,
        w: CONTENT_W,
        h: H - y - 0.8,
        valign: "top",
      });
      break;
    }
    case "two": {
      const gap = 0.4;
      const colW = (CONTENT_W - gap) / 2;
      s.cols.forEach((col, i) => {
        const x = MX + i * (colW + gap);
        addPanelBox(slide, theme, x, 2.2, colW, 4.2);
        slide.addText(col.h, {
          x,
          y: 2.45,
          w: colW - 0.2,
          h: 0.45,
          fontFace: FONTS.sans,
          fontSize: 20,
          bold: true,
          color: theme.panelInk,
        });
        slide.addText(bulletParas(col.items, theme, 16), {
          x,
          y: 3.05,
          w: colW - 0.2,
          h: 3.1,
          valign: "top",
        });
      });
      break;
    }
    case "code": {
      const shapeY = 2.15;
      const shapeH = 4.35;
      slide.addShape(theme.codeSquare ? "rect" : "roundRect", {
        x: MX,
        y: shapeY,
        w: CONTENT_W,
        h: shapeH,
        fill: { color: theme.codeBg },
        line: {
          color: theme.codeBorder,
          width: 1.25,
          dashType: theme.codeDash ? "dash" : "solid",
        },
      });
      let textY = 2.4;
      if (theme.codeWindowDots) {
        ["F87171", "FBBF24", "4ADE80"].forEach((c, i) => {
          slide.addShape("ellipse", {
            x: MX + 0.28 + i * 0.34,
            y: shapeY + 0.22,
            w: 0.17,
            h: 0.17,
            fill: { color: c },
            line: { type: "none" },
          });
        });
        textY = 2.78;
      }
      const lines = s.code.split("\n");
      const maxLen = Math.max(...lines.map((l) => l.length), 0);
      const fontSize =
        lines.length > 14 || maxLen > 84 ? 12 : lines.length > 9 || maxLen > 68 ? 14 : 15;
      const highlighted = highlightCode(s.code, theme, fontSize);
      const runs = highlighted.flatMap((line, i) =>
        line.map((r, j) => ({
          text: r.text,
          options: { ...r.options, breakLine: j === line.length - 1 && i < highlighted.length - 1 },
        })),
      );
      slide.addText(runs, {
        x: MX + 0.35,
        y: textY,
        w: CONTENT_W - 0.7,
        h: shapeY + shapeH - textY - 0.25,
        valign: "top",
        lineSpacingMultiple: 1.25,
      });
      break;
    }
    case "diagram": {
      const n = s.nodes.length;
      const gapEdge = 1.55;
      const nodeW = Math.min(3.1, (CONTENT_W - gapEdge * (n - 1)) / n);
      const totalW = nodeW * n + gapEdge * (n - 1);
      let x = MX + (CONTENT_W - totalW) / 2;
      const y = 3.1;
      s.nodes.forEach((node, i) => {
        slide.addShape(theme.nodeSquare ? "rect" : "roundRect", {
          x,
          y,
          w: nodeW,
          h: 1.05,
          fill: { color: theme.nodeBg, transparency: theme.nodeTransparency },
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
            line: { color: theme.accent, width: 2, endArrowType: "triangle" },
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
          w: CONTENT_W,
          h: 0.5,
          align: "center",
          fontFace: FONTS.sans,
          fontSize: 15,
          color: theme.sub,
        });
      }
      break;
    }
    case "quote": {
      slide.addText("\u201C", {
        x: MX,
        y: 1.95,
        w: 1.2,
        h: 1.0,
        fontFace: FONTS.sans,
        fontSize: 54,
        bold: true,
        color: theme.quoteMarkColor,
      });
      slide.addText(s.quote, {
        x: MX,
        y: 3.0,
        w: CONTENT_W * 0.86,
        h: 2.2,
        fontFace: FONTS.sans,
        fontSize: 27,
        bold: true,
        color: theme.ink,
      });
      if (s.by) {
        slide.addText(`\u2014 ${s.by}`, {
          x: MX,
          y: 5.35,
          w: CONTENT_W * 0.86,
          h: 0.45,
          fontFace: FONTS.sans,
          fontSize: 15,
          color: theme.sub,
        });
      }
      break;
    }
    case "stats": {
      const n = s.items.length;
      const cols = n === 4 ? 2 : n;
      const rows = n === 4 ? 2 : 1;
      const gapX = 0.3;
      const gapY = 0.3;
      const cardW = (CONTENT_W - gapX * (cols - 1)) / cols;
      const cardH = rows === 2 ? 1.95 : 3.8;
      s.items.forEach((item, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = MX + col * (cardW + gapX);
        const y = 2.25 + row * (cardH + gapY);
        addPanelBox(slide, theme, x, y, cardW, cardH);
        const valY = rows === 2 ? y + 0.2 : y + 0.65;
        slide.addText(item.value, {
          x: x + 0.22,
          y: valY,
          w: cardW - 0.44,
          h: rows === 2 ? 0.65 : 0.9,
          fontFace: FONTS.sans,
          fontSize: rows === 2 ? 30 : 38,
          bold: true,
          color: theme.accent,
          valign: "middle",
        });
        slide.addText(item.label, {
          x: x + 0.22,
          y: valY + (rows === 2 ? 0.68 : 0.98),
          w: cardW - 0.44,
          h: 0.52,
          fontFace: FONTS.sans,
          fontSize: 16,
          bold: true,
          color: theme.ink,
          valign: "top",
        });
        if (item.note) {
          slide.addText(item.note, {
            x: x + 0.22,
            y: valY + (rows === 2 ? 1.18 : 1.58),
            w: cardW - 0.44,
            h: 0.55,
            fontFace: FONTS.sans,
            fontSize: 12.5,
            color: theme.sub,
            valign: "top",
          });
        }
      });
      break;
    }
    case "timeline": {
      const n = s.steps.length;
      const gap = 0.26;
      const colW = (CONTENT_W - gap * (n - 1)) / n;
      const badgeW = 0.88;
      const badgeH = 0.44;
      const badgeY = 2.3;
      if (n > 1) {
        const lineX = MX + badgeW / 2;
        const lastX = MX + (n - 1) * (colW + gap) + badgeW / 2;
        slide.addShape("line", {
          x: lineX,
          y: badgeY + badgeH / 2,
          w: lastX - lineX,
          h: 0,
          line: { color: theme.accent, width: 2 },
        });
      }
      const badgeInk = contrastTextHex(theme.accent);
      s.steps.forEach((st, i) => {
        const x = MX + i * (colW + gap);
        slide.addShape(theme.panelSquare ? "rect" : "roundRect", {
          x,
          y: badgeY,
          w: badgeW,
          h: badgeH,
          fill: { color: theme.accent },
          line: { type: "none" },
        });
        slide.addText(st.step || String(i + 1).padStart(2, "0"), {
          x,
          y: badgeY + 0.04,
          w: badgeW,
          h: badgeH - 0.08,
          align: "center",
          valign: "middle",
          fontFace: FONTS.mono,
          fontSize: 12,
          bold: true,
          color: badgeInk,
        });
        const cardY = 2.98;
        const cardH = 3.3;
        addPanelBox(slide, theme, x, cardY, colW, cardH);
        slide.addText(st.title, {
          x: x + 0.16,
          y: cardY + 0.22,
          w: colW - 0.32,
          h: 0.75,
          fontFace: FONTS.sans,
          fontSize: n >= 5 ? 14 : 16,
          bold: true,
          color: theme.ink,
          valign: "top",
        });
        if (st.detail) {
          slide.addText(st.detail, {
            x: x + 0.16,
            y: cardY + 1.02,
            w: colW - 0.32,
            h: cardH - 1.2,
            fontFace: FONTS.sans,
            fontSize: n >= 5 ? 12 : 13.5,
            color: theme.sub,
            valign: "top",
          });
        }
      });
      break;
    }
    case "table": {
      const colCount = s.headers.length;
      const colW = Array.from({ length: colCount }, () => CONTENT_W / colCount);
      const headerInk = contrastTextHex(theme.accent);
      const borderColor = theme.panelLine ?? theme.codeBorder;
      const headerRow: PptxGenJS.TableRow = s.headers.map((h) => ({
        text: h,
        options: {
          fill: { color: theme.accent },
          color: headerInk,
          bold: true,
          fontFace: FONTS.sans,
          fontSize: 14.5,
          valign: "middle",
        },
      }));
      const bodyRows: PptxGenJS.TableRow[] = s.rows.map((row, ri) =>
        s.headers.map((_, ci) => ({
          text: row[ci] ?? "",
          options: {
            fill:
              ri % 2 === 1
                ? { color: theme.panelBg, transparency: theme.panelTransparency }
                : { color: theme.bg, transparency: theme.bgImage ? 45 : 0 },
            color: theme.ink,
            bold: ci === 0,
            fontFace: FONTS.sans,
            fontSize: 13.5,
            valign: "middle",
          },
        })),
      );
      slide.addTable([headerRow, ...bodyRows], {
        x: MX,
        y: 2.25,
        w: CONTENT_W,
        colW,
        rowH: 0.6,
        border: { type: "solid", pt: 1, color: borderColor },
        margin: [0.1, 0.14, 0.1, 0.14],
      });
      if (s.cap) {
        slide.addText(s.cap, {
          x: MX,
          y: 6.05,
          w: CONTENT_W,
          h: 0.4,
          align: "center",
          fontFace: FONTS.sans,
          fontSize: 14,
          color: theme.sub,
        });
      }
      break;
    }
    case "cards": {
      const n = s.cards.length;
      const cols = n === 4 ? 2 : n;
      const rows = n === 4 ? 2 : 1;
      const gapX = 0.3;
      const gapY = 0.3;
      const cardW = (CONTENT_W - gapX * (cols - 1)) / cols;
      const cardH = rows === 2 ? 1.98 : 3.85;
      s.cards.forEach((c, i) => {
        const col = i % cols;
        const row = Math.floor(i / cols);
        const x = MX + col * (cardW + gapX);
        const y = 2.22 + row * (cardH + gapY);
        addPanelBox(slide, theme, x, y, cardW, cardH);
        let textY = y + 0.24;
        if (c.tag) {
          slide.addText(c.tag.toUpperCase(), {
            x: x + 0.22,
            y: textY,
            w: cardW - 0.44,
            h: 0.28,
            fontFace: FONTS.mono,
            fontSize: 10.5,
            bold: true,
            color: theme.accent,
          });
          textY += 0.34;
        }
        slide.addText(c.title, {
          x: x + 0.22,
          y: textY,
          w: cardW - 0.44,
          h: 0.55,
          fontFace: FONTS.sans,
          fontSize: rows === 2 ? 16.5 : 18.5,
          bold: true,
          color: theme.ink,
          valign: "top",
        });
        slide.addText(c.body, {
          x: x + 0.22,
          y: textY + 0.56,
          w: cardW - 0.44,
          h: y + cardH - (textY + 0.65),
          fontFace: FONTS.sans,
          fontSize: rows === 2 ? 13 : 14.5,
          color: theme.sub,
          valign: "top",
        });
      });
      break;
    }
    case "callout": {
      const hasPoints = Boolean(s.points && s.points.length > 0);
      const boxY = 2.25;
      const boxH = hasPoints ? 1.85 : 3.4;
      addPanelBox(slide, theme, MX, boxY, CONTENT_W, boxH);
      slide.addShape("rect", {
        x: MX,
        y: boxY,
        w: 0.12,
        h: boxH,
        fill: { color: theme.accent },
        line: { type: "none" },
      });
      slide.addText(s.highlight, {
        x: MX + 0.34,
        y: boxY + 0.2,
        w: CONTENT_W - 0.56,
        h: boxH - 0.4,
        fontFace: FONTS.sans,
        fontSize: hasPoints ? 20 : 25,
        bold: true,
        color: theme.ink,
        valign: "middle",
      });
      if (s.points && s.points.length > 0) {
        slide.addText(bulletParas(s.points, theme, 17), {
          x: MX,
          y: 4.35,
          w: CONTENT_W,
          h: 2.15,
          valign: "top",
        });
      }
      break;
    }
  }
}

/**
 * Build a native, editable PPTX from a structured deck.
 * Every text/code/diagram element is a real PowerPoint shape or textbox.
 */
export function buildPptx(deck: DeckDocument, options: BuildOptions = {}): PptxGenJS {
  const pptx = new PptxGenJS();
  pptx.defineLayout({ name: "AZSLIDES_WIDE", width: W, height: H });
  pptx.layout = "AZSLIDES_WIDE";
  pptx.title = deck.title;
  pptx.author = "AzSlides";

  const theme = resolvePptxTheme(deck.template, deck.themeTokens);
  const bgData = theme.bgImage ? options.bgData?.[theme.bgImage] : undefined;
  deck.slides.forEach((s, i) => {
    const slide = pptx.addSlide();
    slide.background = bgData ? { data: bgData } : { color: theme.bg };
    addDecorations(slide, theme);
    addHeader(slide, s, theme, i + 1, deck.slides.length);
    addBody(slide, s, theme);
    if (s.notes) slide.addNotes(s.notes);
  });
  return pptx;
}

/** Browser/Worker-friendly export: returns raw PPTX bytes. */
export async function deckToPptxBytes(
  deck: DeckDocument,
  options: BuildOptions = {},
): Promise<Uint8Array> {
  const pptx = buildPptx(deck, options);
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
