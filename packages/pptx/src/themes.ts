import {
  type CoreTemplateId,
  type DeckTemplateId,
  isCoreTemplate,
  mixHex,
  resolveThemePalette,
  type ThemeTokens,
} from "@azslides/shared";

/**
 * PPTX theme tokens taken from the design's slides.css (DEV_PLAN v1.1 §4.2).
 * bgImage themes (pitch/technical) use a generated decorative background
 * whose data URI the caller supplies via buildPptx options.
 */
export interface PptxTheme {
  bg: string;
  bgImage?: "pitch" | "technical";
  ink: string;
  sub: string;
  kick: string;
  kickPrefix?: string;
  kickPrefixColor?: string;
  kickMono: boolean;
  kickUppercase: boolean;
  accent: string;
  bulletCharacterCode?: string;
  numberedBullets?: boolean;
  codeBg: string;
  codeBorder: string;
  codeInk: string;
  codeKeyword: string;
  codeString: string;
  codeComment: string;
  codeFunction: string;
  codeDash?: boolean;
  codeSquare?: boolean;
  codeWindowDots?: boolean;
  panelBg: string;
  panelInk: string;
  panelLine?: string;
  panelTransparency?: number;
  panelSquare?: boolean;
  panelTopRule?: boolean;
  nodeBg: string;
  nodeInk: string;
  nodeBorder: string;
  nodeSquare?: boolean;
  nodeTransparency?: number;
  titleSize: number;
  coverTitleSize: number;
  endTitleSize: number;
  quoteMarkColor: string;
  accentBar?: boolean;
  topRule?: boolean;
  topStrip?: boolean;
  lessonBadge?: boolean;
  decoCircles?: boolean;
  decoCircleColor?: string;
  decoDotColor?: string;
  topStripColors?: [string, string, string];
  decoGlow?: boolean;
  cornerTriangle?: boolean;
}

export const THEMES: Record<CoreTemplateId, PptxTheme> = {
  minimal: {
    bg: "FFFFFF",
    ink: "18181B",
    sub: "52525B",
    kick: "7C3AED",
    kickMono: true,
    kickUppercase: true,
    accent: "7C3AED",
    codeBg: "F6F5FA",
    codeBorder: "EBE9F3",
    codeInk: "27272A",
    codeKeyword: "7C3AED",
    codeString: "0F766E",
    codeComment: "A1A1AA",
    codeFunction: "1D4ED8",
    panelBg: "F6F5FA",
    panelInk: "18181B",
    nodeBg: "FFFFFF",
    nodeInk: "18181B",
    nodeBorder: "18181B",
    titleSize: 32,
    coverTitleSize: 44,
    endTitleSize: 48,
    quoteMarkColor: "7C3AED",
    accentBar: true,
    decoCircles: true,
  },
  technical: {
    bg: "0B1020",
    bgImage: "technical",
    ink: "FFFFFF",
    sub: "A9B1CC",
    kick: "5EEAD4",
    kickPrefix: "> ",
    kickPrefixColor: "A78BFA",
    kickMono: true,
    kickUppercase: true,
    accent: "5EEAD4",
    bulletCharacterCode: "25C6",
    codeBg: "060914",
    codeBorder: "222A45",
    codeInk: "D8DEF3",
    codeKeyword: "C4B5FD",
    codeString: "5EEAD4",
    codeComment: "6B7394",
    codeFunction: "93C5FD",
    codeWindowDots: true,
    panelBg: "171E36",
    panelInk: "5EEAD4",
    panelLine: "2A335C",
    nodeBg: "121A33",
    nodeInk: "FFFFFF",
    nodeBorder: "3B4675",
    titleSize: 32,
    coverTitleSize: 44,
    endTitleSize: 48,
    quoteMarkColor: "A78BFA",
  },
  editorial: {
    bg: "F4F1EA",
    ink: "111111",
    sub: "3A3A3A",
    kick: "111111",
    kickMono: false,
    kickUppercase: true,
    accent: "111111",
    bulletCharacterCode: "25AA",
    codeBg: "111111",
    codeBorder: "111111",
    codeInk: "F4F1EA",
    codeKeyword: "FFD84D",
    codeString: "9BE7C4",
    codeComment: "8A8A8A",
    codeFunction: "FFFFFF",
    codeSquare: true,
    panelBg: "F4F1EA",
    panelInk: "111111",
    panelSquare: true,
    panelTopRule: true,
    nodeBg: "111111",
    nodeInk: "F4F1EA",
    nodeBorder: "111111",
    nodeSquare: true,
    titleSize: 36,
    coverTitleSize: 56,
    endTitleSize: 60,
    quoteMarkColor: "E11D48",
    topRule: true,
    cornerTriangle: true,
  },
  lesson: {
    bg: "FBF6EC",
    ink: "2A2117",
    sub: "6B5B48",
    kick: "C2410C",
    kickMono: false,
    kickUppercase: false,
    accent: "EA580C",
    numberedBullets: true,
    codeBg: "FFFDF8",
    codeBorder: "E8D6BD",
    codeInk: "3B2F22",
    codeKeyword: "C2410C",
    codeString: "15803D",
    codeComment: "A8957C",
    codeFunction: "7C3AED",
    codeDash: true,
    panelBg: "FFFFFF",
    panelInk: "C2410C",
    panelLine: "F1E4D0",
    nodeBg: "FFFFFF",
    nodeInk: "2A2117",
    nodeBorder: "F1D3B0",
    titleSize: 30,
    coverTitleSize: 44,
    endTitleSize: 48,
    quoteMarkColor: "EA580C",
    topStrip: true,
    lessonBadge: true,
  },
  pitch: {
    bg: "6D28D9",
    bgImage: "pitch",
    ink: "FFFFFF",
    sub: "F3E8FF",
    kick: "FDE68A",
    kickMono: true,
    kickUppercase: true,
    accent: "FDE68A",
    codeBg: "1D1040",
    codeBorder: "FFFFFF",
    codeInk: "FAF5FF",
    codeKeyword: "FDE68A",
    codeString: "A7F3D0",
    codeComment: "C4B5FD",
    codeFunction: "FBCFE8",
    panelBg: "FFFFFF",
    panelInk: "FDE68A",
    panelTransparency: 86,
    nodeBg: "FFFFFF",
    nodeInk: "FFFFFF",
    nodeBorder: "FFFFFF",
    nodeTransparency: 84,
    titleSize: 32,
    coverTitleSize: 44,
    endTitleSize: 48,
    quoteMarkColor: "FDE68A",
  },
};

export const FONTS = { sans: "Plus Jakarta Sans", mono: "JetBrains Mono" } as const;

const hex = (v: string) => v.replace(/^#/, "").toUpperCase();

/** Convert normalized ThemeTokens / extended preset into a native PPTX theme. */
export function resolvePptxTheme(
  template: DeckTemplateId,
  themeTokens?: Partial<ThemeTokens> | null,
): PptxTheme {
  if (isCoreTemplate(template) && !themeTokens) {
    return THEMES[template];
  }
  const p = resolveThemePalette(template, themeTokens);
  const softAccent = hex(mixHex(p.bg, p.accent, p.mode === "dark" ? 0.35 : 0.25));
  return {
    bg: hex(p.bg),
    ink: hex(p.ink),
    sub: hex(p.sub),
    kick: hex(p.accent),
    kickMono: true,
    kickUppercase: true,
    accent: hex(p.accent),
    codeBg: hex(p.codeBg),
    codeBorder: hex(p.codeBorder),
    codeInk: hex(p.codeInk),
    codeKeyword: hex(p.codeKeyword),
    codeString: hex(p.codeString),
    codeComment: hex(p.codeComment),
    codeFunction: hex(p.codeFunction),
    codeSquare: p.radius === "sharp",
    codeWindowDots: p.mode === "dark",
    panelBg: hex(p.panel),
    panelInk: hex(p.accent),
    panelLine: hex(p.panelBorder),
    panelSquare: p.radius === "sharp",
    nodeBg: hex(p.nodeBg),
    nodeInk: hex(p.nodeInk),
    nodeBorder: hex(p.nodeBorder),
    nodeSquare: p.radius === "sharp",
    titleSize: 32,
    coverTitleSize: 44,
    endTitleSize: 48,
    quoteMarkColor: hex(p.accent),
    accentBar: true,
    topStrip: p.deco === "strip",
    topStripColors:
      p.deco === "strip" ? [hex(p.accent), softAccent, hex(p.panelBorder)] : undefined,
    topRule: p.deco === "rule",
    decoCircles: p.deco === "circles",
    decoCircleColor: softAccent,
    decoDotColor: hex(p.accent),
    cornerTriangle: p.deco === "corner",
    decoGlow: p.deco === "glow",
  };
}
