import type { TemplateId } from "@azslides/shared";

/**
 * Phase 0 spike tokens, taken from the design's slides.css.
 * Phase 2 completes per-template fidelity (Pitch gradient bg image,
 * Technical grid bg image, Editorial rules, Lesson numbered steps).
 */
export interface PptxTheme {
  bg: string;
  ink: string;
  sub: string;
  kick: string;
  accent: string;
  bulletCharacterCode?: string;
  codeBg: string;
  codeInk: string;
  codeKeyword: string;
  codeString: string;
  codeComment: string;
  codeFunction: string;
  panelBg: string;
  panelInk: string;
  nodeBg: string;
  nodeInk: string;
  nodeBorder: string;
}

export const THEMES: Record<TemplateId, PptxTheme> = {
  minimal: {
    bg: "FFFFFF",
    ink: "18181B",
    sub: "52525B",
    kick: "7C3AED",
    accent: "7C3AED",
    codeBg: "F6F5FA",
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
  },
  technical: {
    bg: "0B1020",
    ink: "FFFFFF",
    sub: "A9B1CC",
    kick: "5EEAD4",
    accent: "5EEAD4",
    bulletCharacterCode: "25C6",
    codeBg: "060914",
    codeInk: "D8DEF3",
    codeKeyword: "C4B5FD",
    codeString: "5EEAD4",
    codeComment: "6B7394",
    codeFunction: "93C5FD",
    panelBg: "171E36",
    panelInk: "E6E9F5",
    nodeBg: "121A33",
    nodeInk: "FFFFFF",
    nodeBorder: "3B4675",
  },
  editorial: {
    bg: "F4F1EA",
    ink: "111111",
    sub: "3A3A3A",
    kick: "111111",
    accent: "111111",
    bulletCharacterCode: "25AA",
    codeBg: "111111",
    codeInk: "F4F1EA",
    codeKeyword: "FFD84D",
    codeString: "9BE7C4",
    codeComment: "8A8A8A",
    codeFunction: "FFFFFF",
    panelBg: "F4F1EA",
    panelInk: "111111",
    nodeBg: "111111",
    nodeInk: "F4F1EA",
    nodeBorder: "111111",
  },
  lesson: {
    bg: "FBF6EC",
    ink: "2A2117",
    sub: "6B5B48",
    kick: "C2410C",
    accent: "EA580C",
    codeBg: "FFFDF8",
    codeInk: "3B2F22",
    codeKeyword: "C2410C",
    codeString: "15803D",
    codeComment: "A8957C",
    codeFunction: "7C3AED",
    panelBg: "FFFFFF",
    panelInk: "2A2117",
    nodeBg: "FFFFFF",
    nodeInk: "2A2117",
    nodeBorder: "F1D3B0",
  },
  pitch: {
    // Spike approximation: solid mid-gradient violet. Phase 2 replaces with
    // a generated gradient background image (DEV_PLAN v1.1 section 4.2).
    bg: "6D28D9",
    ink: "FFFFFF",
    sub: "F3E8FF",
    kick: "FDE68A",
    accent: "FDE68A",
    codeBg: "1D1040",
    codeInk: "FAF5FF",
    codeKeyword: "FDE68A",
    codeString: "A7F3D0",
    codeComment: "C4B5FD",
    codeFunction: "FBCFE8",
    panelBg: "7C4DDB",
    panelInk: "FFFFFF",
    nodeBg: "7C4DDB",
    nodeInk: "FFFFFF",
    nodeBorder: "FFFFFF",
  },
};

export const FONTS = { sans: "Plus Jakarta Sans", mono: "JetBrains Mono" } as const;
