import { z } from "zod";

export const CORE_TEMPLATES = ["minimal", "technical", "editorial", "lesson", "pitch"] as const;
export type CoreTemplateId = (typeof CORE_TEMPLATES)[number];

export const EXTRA_LIBRARY_TEMPLATES = [
  "ocean",
  "forest",
  "sunset",
  "paper",
  "sage",
  "mono",
  "cobalt",
  "noir",
  "berry",
  "sand",
] as const;
export type ExtraLibraryTemplateId = (typeof EXTRA_LIBRARY_TEMPLATES)[number];

/** Curated built-in template library (15 themes: 5 core + 10 extended). */
export const TEMPLATES = [...CORE_TEMPLATES, ...EXTRA_LIBRARY_TEMPLATES] as const;
export type TemplateId = (typeof TEMPLATES)[number];

/** Template choices available when creating a new deck. */
export const CREATE_TEMPLATES = ["auto", ...TEMPLATES] as const;
export type CreateTemplateChoice = (typeof CREATE_TEMPLATES)[number];

/** Stored template identifiers on a generated/edited DeckDocument or DeckRecord. */
export const DECK_TEMPLATES = [...TEMPLATES, "custom"] as const;
export type DeckTemplateId = (typeof DECK_TEMPLATES)[number];
export type DeckTemplateChoice = CreateTemplateChoice | "custom";

export const THEME_RADII = ["sharp", "soft", "pill"] as const;
export type ThemeRadius = (typeof THEME_RADII)[number];

export const THEME_DECOS = ["none", "strip", "rule", "circles", "corner", "glow"] as const;
export type ThemeDeco = (typeof THEME_DECOS)[number];

const HEX_RE = /^#[0-9a-fA-F]{6}$/;

export const themeTokensSchema = z.object({
  mode: z.enum(["light", "dark"]),
  bg: z.string().regex(HEX_RE),
  ink: z.string().regex(HEX_RE),
  sub: z.string().regex(HEX_RE),
  accent: z.string().regex(HEX_RE),
  panel: z.string().regex(HEX_RE).optional(),
  radius: z.enum(THEME_RADII).optional(),
  deco: z.enum(THEME_DECOS).optional(),
});

export type ThemeTokens = z.infer<typeof themeTokensSchema>;

export interface NormalizedThemeTokens {
  mode: "light" | "dark";
  bg: string;
  ink: string;
  sub: string;
  accent: string;
  panel: string;
  radius: ThemeRadius;
  deco: ThemeDeco;
}

export interface ResolvedThemePalette extends NormalizedThemeTokens {
  accentSoft: string;
  panelBorder: string;
  codeBg: string;
  codeBorder: string;
  codeInk: string;
  codeKeyword: string;
  codeString: string;
  codeComment: string;
  codeFunction: string;
  nodeBg: string;
  nodeInk: string;
  nodeBorder: string;
}

export const LIBRARY_PRESET_TOKENS: Record<ExtraLibraryTemplateId, ThemeTokens> = {
  ocean: {
    mode: "dark",
    bg: "#0F172A",
    ink: "#F8FAFC",
    sub: "#94A3B8",
    accent: "#38BDF8",
    panel: "#1E293B",
    radius: "soft",
    deco: "glow",
  },
  forest: {
    mode: "dark",
    bg: "#052E16",
    ink: "#F0FDF4",
    sub: "#A7F3D0",
    accent: "#4ADE80",
    panel: "#0B3D22",
    radius: "soft",
    deco: "circles",
  },
  sunset: {
    mode: "dark",
    bg: "#1C1917",
    ink: "#FAF7F5",
    sub: "#D6D3D1",
    accent: "#FB923C",
    panel: "#292524",
    radius: "soft",
    deco: "corner",
  },
  paper: {
    mode: "light",
    bg: "#FAF7F2",
    ink: "#292524",
    sub: "#57534E",
    accent: "#C2410C",
    panel: "#FFFFFF",
    radius: "soft",
    deco: "rule",
  },
  sage: {
    mode: "light",
    bg: "#F2F6F3",
    ink: "#14532D",
    sub: "#4D6B57",
    accent: "#059669",
    panel: "#FFFFFF",
    radius: "pill",
    deco: "circles",
  },
  mono: {
    mode: "light",
    bg: "#F8FAFC",
    ink: "#09090B",
    sub: "#52525B",
    accent: "#18181B",
    panel: "#FFFFFF",
    radius: "sharp",
    deco: "rule",
  },
  cobalt: {
    mode: "light",
    bg: "#FFFFFF",
    ink: "#0F172A",
    sub: "#475569",
    accent: "#2563EB",
    panel: "#EFF6FF",
    radius: "soft",
    deco: "strip",
  },
  noir: {
    mode: "dark",
    bg: "#09090B",
    ink: "#FAFAF9",
    sub: "#A1A1AA",
    accent: "#FACC15",
    panel: "#18181B",
    radius: "sharp",
    deco: "rule",
  },
  berry: {
    mode: "light",
    bg: "#FFF7FA",
    ink: "#3B0764",
    sub: "#701A75",
    accent: "#DB2777",
    panel: "#FFFFFF",
    radius: "pill",
    deco: "circles",
  },
  sand: {
    mode: "light",
    bg: "#F5EFE6",
    ink: "#27272A",
    sub: "#57534E",
    accent: "#B45309",
    panel: "#FFFDF9",
    radius: "soft",
    deco: "corner",
  },
};

export const CORE_PREVIEW_TOKENS: Record<CoreTemplateId, ThemeTokens> = {
  minimal: {
    mode: "light",
    bg: "#FFFFFF",
    ink: "#18181B",
    sub: "#52525B",
    accent: "#7C3AED",
    panel: "#F6F5FA",
    radius: "soft",
    deco: "circles",
  },
  technical: {
    mode: "dark",
    bg: "#0B1020",
    ink: "#FFFFFF",
    sub: "#A9B1CC",
    accent: "#5EEAD4",
    panel: "#171E36",
    radius: "soft",
    deco: "glow",
  },
  editorial: {
    mode: "light",
    bg: "#F4F1EA",
    ink: "#111111",
    sub: "#3A3A3A",
    accent: "#111111",
    panel: "#F4F1EA",
    radius: "sharp",
    deco: "rule",
  },
  lesson: {
    mode: "light",
    bg: "#FBF6EC",
    ink: "#2A2117",
    sub: "#6B5B48",
    accent: "#EA580C",
    panel: "#FFFFFF",
    radius: "soft",
    deco: "strip",
  },
  pitch: {
    mode: "dark",
    bg: "#5B21B6",
    ink: "#FFFFFF",
    sub: "#F3E8FF",
    accent: "#FDE68A",
    panel: "#6D28D9",
    radius: "soft",
    deco: "glow",
  },
};

export const CURATED_SHUFFLE_PALETTES: readonly ThemeTokens[] = [
  ...Object.values(LIBRARY_PRESET_TOKENS),
  {
    mode: "dark",
    bg: "#13111C",
    ink: "#F8FAFC",
    sub: "#C4B5FD",
    accent: "#F472B6",
    panel: "#1F1B2E",
    radius: "soft",
    deco: "glow",
  },
  {
    mode: "light",
    bg: "#F0F9FF",
    ink: "#0C4A6E",
    sub: "#334155",
    accent: "#0284C7",
    panel: "#FFFFFF",
    radius: "soft",
    deco: "circles",
  },
  {
    mode: "dark",
    bg: "#0F171A",
    ink: "#ECFEFF",
    sub: "#99F6E4",
    accent: "#2DD4BF",
    panel: "#162429",
    radius: "sharp",
    deco: "corner",
  },
  {
    mode: "light",
    bg: "#FEFCE8",
    ink: "#1E293B",
    sub: "#475569",
    accent: "#CA8A04",
    panel: "#FFFFFF",
    radius: "pill",
    deco: "strip",
  },
];

export function isCoreTemplate(t: string): t is CoreTemplateId {
  return (CORE_TEMPLATES as readonly string[]).includes(t);
}

export function isLibraryTemplate(t: string): t is TemplateId {
  return (TEMPLATES as readonly string[]).includes(t);
}

export function getPresetTokens(t: TemplateId): ThemeTokens {
  return isCoreTemplate(t) ? CORE_PREVIEW_TOKENS[t] : LIBRARY_PRESET_TOKENS[t];
}

// ---- Color math & WCAG contrast guardrails ---------------------------------

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

export function normalizeHex(hex: string | undefined, fallback: string): string {
  if (!hex) return fallback.toUpperCase();
  const clean = hex.trim();
  if (HEX_RE.test(clean)) return clean.toUpperCase();
  return fallback.toUpperCase();
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = normalizeHex(hex, "#000000").slice(1);
  return [
    Number.parseInt(clean.slice(0, 2), 16),
    Number.parseInt(clean.slice(2, 4), 16),
    Number.parseInt(clean.slice(4, 6), 16),
  ];
}

export function rgbToHex(r: number, g: number, b: number): string {
  return `#${[clampByte(r), clampByte(g), clampByte(b)]
    .map((v) => v.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase()}`;
}

export function mixHex(hexA: string, hexB: string, ratioB: number): string {
  const t = Math.max(0, Math.min(1, ratioB));
  const [r1, g1, b1] = hexToRgb(hexA);
  const [r2, g2, b2] = hexToRgb(hexB);
  return rgbToHex(r1 + (r2 - r1) * t, g1 + (g2 - g1) * t, b1 + (b2 - b1) * t);
}

export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(fg: string, bg: string): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

function tuneTowardTarget(color: string, bg: string, target: string, minContrast: number): string {
  if (contrastRatio(color, bg) >= minContrast) return color;
  for (let step = 1; step <= 16; step++) {
    const candidate = mixHex(color, target, step / 16);
    if (contrastRatio(candidate, bg) >= minContrast) return candidate;
  }
  return target;
}

/**
 * Normalizes untrusted AI/user theme tokens so background brightness matches
 * mode and ink/sub/accent/panel always satisfy readable contrast ratios.
 */
export function normalizeThemeTokens(raw?: Partial<ThemeTokens> | null): NormalizedThemeTokens {
  const mode: "light" | "dark" = raw?.mode === "dark" ? "dark" : "light";
  const defaultBg = mode === "dark" ? "#0F172A" : "#FFFFFF";
  let bg = normalizeHex(raw?.bg, defaultBg);

  // Keep background safely out of muddy mid-gray and aligned with declared mode.
  const bgLum = relativeLuminance(bg);
  if (mode === "dark" && bgLum > 0.22) {
    bg = mixHex(bg, "#0B1020", 0.72);
    if (relativeLuminance(bg) > 0.22) bg = "#0F172A";
  } else if (mode === "light" && bgLum < 0.52) {
    bg = mixHex(bg, "#FFFFFF", 0.78);
    if (relativeLuminance(bg) < 0.52) bg = "#FAF7F2";
  }

  const safeInkTarget = mode === "dark" ? "#F8FAFC" : "#18181B";
  const safeSubTarget = mode === "dark" ? "#CBD5E1" : "#475569";
  const safeAccentTarget = mode === "dark" ? "#38BDF8" : "#4F46E5";

  let ink = normalizeHex(raw?.ink, safeInkTarget);
  ink = tuneTowardTarget(ink, bg, safeInkTarget, 7.0);

  let sub = normalizeHex(raw?.sub, safeSubTarget);
  sub = tuneTowardTarget(sub, bg, ink, 4.5);

  let accent = normalizeHex(raw?.accent, safeAccentTarget);
  if (contrastRatio(accent, bg) < 3.6) {
    accent = tuneTowardTarget(accent, bg, mode === "dark" ? "#FFFFFF" : "#0F172A", 4.0);
    if (contrastRatio(accent, bg) < 3.6) accent = safeAccentTarget;
  }

  let panel = raw?.panel
    ? normalizeHex(raw.panel, bg)
    : mode === "dark"
      ? mixHex(bg, "#FFFFFF", 0.08)
      : relativeLuminance(bg) < 0.94
        ? "#FFFFFF"
        : mixHex(bg, accent, 0.06);

  if (contrastRatio(ink, panel) < 4.5) {
    panel = mode === "dark" ? mixHex(bg, "#FFFFFF", 0.08) : "#FFFFFF";
    if (contrastRatio(ink, panel) < 4.5) {
      ink = safeInkTarget;
    }
  }

  const radius: ThemeRadius = (THEME_RADII as readonly string[]).includes(raw?.radius ?? "")
    ? (raw?.radius as ThemeRadius)
    : "soft";
  const deco: ThemeDeco = (THEME_DECOS as readonly string[]).includes(raw?.deco ?? "")
    ? (raw?.deco as ThemeDeco)
    : "circles";

  return { mode, bg, ink, sub, accent, panel, radius, deco };
}

/** Resolve full slide palette (surface, code syntax, diagram nodes) for web & PPTX. */
export function resolveThemePalette(
  template: DeckTemplateChoice,
  themeTokens?: Partial<ThemeTokens> | null,
): ResolvedThemePalette {
  const baseTokens =
    themeTokens ??
    (isLibraryTemplate(template) ? getPresetTokens(template) : LIBRARY_PRESET_TOKENS.ocean);
  const norm = normalizeThemeTokens(baseTokens);
  const dark = norm.mode === "dark";

  const accentSoft = mixHex(norm.bg, norm.accent, dark ? 0.22 : 0.14);
  const panelBorder = mixHex(norm.bg, norm.ink, dark ? 0.18 : 0.12);

  const codeBg = dark ? mixHex(norm.bg, "#000000", 0.35) : mixHex(norm.bg, norm.ink, 0.04);
  const codeBorder = dark ? mixHex(norm.bg, norm.ink, 0.22) : mixHex(norm.bg, norm.ink, 0.14);
  const codeInk = dark ? "#E2E8F0" : "#1E293B";
  const codeKeyword = dark ? mixHex(norm.accent, "#FFFFFF", 0.35) : norm.accent;
  const codeString = dark ? "#5EEAD4" : "#0F766E";
  const codeComment = dark ? "#94A3B8" : "#64748B";
  const codeFunction = dark ? "#93C5FD" : "#1D4ED8";

  const nodeBg = norm.panel;
  const nodeInk = norm.ink;
  const nodeBorder = contrastRatio(norm.accent, norm.panel) >= 2.5 ? norm.accent : panelBorder;

  return {
    ...norm,
    accentSoft,
    panelBorder,
    codeBg,
    codeBorder,
    codeInk,
    codeKeyword,
    codeString,
    codeComment,
    codeFunction,
    nodeBg,
    nodeInk,
    nodeBorder,
  };
}
