import { z } from "zod";
import { CREATE_TEMPLATES, DECK_TEMPLATES, themeTokensSchema } from "./themes.ts";

/** Confirmed service limits (design revision, 9 Dec 2026). */
export const LIMITS = {
  inputChars: 12_000,
  minSlides: 5,
  maxSlides: 10,
  maxDecks: 20,
  maxBytesPerAccount: 100 * 1024 * 1024,
  maxAssetsPerDeck: 8,
  maxAssetBytes: 2 * 1024 * 1024,
  allowedAssetMimes: ["image/jpeg", "image/png", "image/webp"] as const,
  maxDiagramNodes: 5,
} as const;

export const MIDDLE_LAYOUTS = [
  "bullets",
  "two",
  "code",
  "diagram",
  "quote",
  "stats",
  "timeline",
  "table",
  "cards",
  "callout",
  "split",
  "media",
] as const;
export type MiddleLayoutId = (typeof MIDDLE_LAYOUTS)[number];

export const LAYOUTS = ["cover", ...MIDDLE_LAYOUTS, "end"] as const;
export type LayoutId = (typeof LAYOUTS)[number];

const base = {
  kick: z.string().max(120).optional(),
  t: z.string().min(1).max(200),
  notes: z.string().max(4000).optional(),
};

const col = z.object({ h: z.string().min(1).max(80), items: z.array(z.string().max(300)).max(6) });

export const statItemSchema = z.object({
  value: z.string().min(1).max(32),
  label: z.string().min(1).max(80),
  note: z.string().max(140).optional(),
});
export type StatItem = z.infer<typeof statItemSchema>;

export const timelineStepSchema = z.object({
  step: z.string().max(24).optional(),
  title: z.string().min(1).max(100),
  detail: z.string().max(200).optional(),
});
export type TimelineStep = z.infer<typeof timelineStepSchema>;

export const cardItemSchema = z.object({
  tag: z.string().max(32).optional(),
  title: z.string().min(1).max(100),
  body: z.string().min(1).max(240),
});
export type CardItem = z.infer<typeof cardItemSchema>;

const safeHttpsUrl = (maxLen = 600) =>
  z
    .string()
    .url()
    .max(maxLen)
    .refine((raw) => {
      try {
        const u = new URL(raw);
        return u.protocol === "https:" && !u.username && !u.password && !u.port;
      } catch {
        return false;
      }
    }, "URL must use https without credentials or custom port");

export const slideMediaSchema = z.object({
  assetId: z.string().regex(/^[a-zA-Z0-9_-]{4,80}$/),
  alt: z.string().max(240),
  caption: z.string().max(240).optional(),
  credit: z.string().max(160).optional(),
  hotlinkUrl: safeHttpsUrl(600).optional(),
  creditUrl: safeHttpsUrl(400).optional(),
  providerUrl: safeHttpsUrl(400).optional(),
  position: z.enum(["left", "right", "cover"]).optional(),
  fit: z.enum(["cover", "contain"]).optional(),
});
export type SlideMedia = z.infer<typeof slideMediaSchema>;

function hasUnsafeMarkup(v: unknown): boolean {
  const prose = (node: unknown): string[] =>
    typeof node === "string"
      ? [node]
      : Array.isArray(node)
        ? node.flatMap(prose)
        : node && typeof node === "object"
          ? Object.entries(node as Record<string, unknown>)
              .filter(([k]) => k !== "code")
              .flatMap(([, val]) => prose(val))
          : [];
  for (const text of prose(v)) {
    if (/<\s*script/i.test(text) || /javascript\s*:/i.test(text)) return true;
  }
  return false;
}

const rawSlideSchema = z.discriminatedUnion("ly", [
  z.object({
    ...base,
    ly: z.literal("cover"),
    sub: z.string().max(300).optional(),
    media: slideMediaSchema.optional(),
    imageQuery: z.string().max(120).optional(),
  }),
  z.object({
    ...base,
    ly: z.literal("bullets"),
    p: z.string().max(400).optional(),
    items: z.array(z.string().min(1).max(300)).min(1).max(8),
  }),
  z.object({ ...base, ly: z.literal("two"), cols: z.array(col).length(2) }),
  z.object({
    ...base,
    ly: z.literal("code"),
    code: z.string().min(1).max(4000),
    lang: z.string().max(30).optional(),
  }),
  z.object({
    ...base,
    ly: z.literal("diagram"),
    nodes: z.array(z.string().min(1).max(60)).min(2).max(LIMITS.maxDiagramNodes),
    edges: z.array(z.string().max(60)).max(LIMITS.maxDiagramNodes - 1),
    cap: z.string().max(300).optional(),
  }),
  z.object({
    ...base,
    ly: z.literal("quote"),
    quote: z.string().min(1).max(600),
    by: z.string().max(120).optional(),
  }),
  z.object({
    ...base,
    ly: z.literal("stats"),
    items: z.array(statItemSchema).min(2).max(4),
  }),
  z.object({
    ...base,
    ly: z.literal("timeline"),
    steps: z.array(timelineStepSchema).min(3).max(5),
  }),
  z.object({
    ...base,
    ly: z.literal("table"),
    headers: z.array(z.string().min(1).max(60)).min(2).max(4),
    rows: z
      .array(z.array(z.string().max(140)).min(2).max(4))
      .min(2)
      .max(5),
    cap: z.string().max(300).optional(),
  }),
  z.object({
    ...base,
    ly: z.literal("cards"),
    cards: z.array(cardItemSchema).min(2).max(4),
  }),
  z.object({
    ...base,
    ly: z.literal("callout"),
    highlight: z.string().min(1).max(360),
    points: z.array(z.string().min(1).max(200)).max(3).optional(),
  }),
  z.object({
    ...base,
    ly: z.literal("split"),
    p: z.string().max(400).optional(),
    items: z.array(z.string().min(1).max(300)).min(1).max(6),
    media: slideMediaSchema.optional(),
    imageQuery: z.string().max(120).optional(),
  }),
  z.object({
    ...base,
    ly: z.literal("media"),
    sub: z.string().max(300).optional(),
    media: slideMediaSchema.optional(),
    imageQuery: z.string().max(120).optional(),
  }),
  z.object({ ...base, ly: z.literal("end"), sub: z.string().max(300).optional() }),
]);

export const slideSchema = rawSlideSchema.superRefine((s, ctx) => {
  if (hasUnsafeMarkup(s)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Slide text must not contain script markup or javascript: URLs",
    });
    return;
  }
  if (s.ly === "code" && s.code.split("\n").length > 24) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Code slide exceeds 24 lines",
    });
    return;
  }
  if (s.ly === "table" && s.rows.some((r) => r.length !== s.headers.length)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: "Table rows must match header column count",
    });
  }
});

export const deckSchema = z
  .object({
    title: z.string().min(1).max(200),
    dlang: z.enum(["en", "id"]),
    template: z.enum(DECK_TEMPLATES),
    themeTokens: themeTokensSchema.optional(),
    layoutMode: z.enum(["auto", "manual"]),
    slides: z.array(slideSchema).min(LIMITS.minSlides).max(LIMITS.maxSlides),
  })
  .superRefine((deck, ctx) => {
    if (deck.template === "custom" && !deck.themeTokens) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Custom template requires themeTokens",
      });
      return;
    }
    if (hasUnsafeMarkup({ title: deck.title })) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Slide text must not contain script markup or javascript: URLs",
      });
    }
  });

export const outlineItemSchema = z.object({
  t: z.string().min(1).max(200),
  purpose: z.string().max(400).optional(),
  /** Per-slide layout override from outline review. Undefined = AI/deck choice. */
  ly: z.enum(LAYOUTS).optional(),
});
export type OutlineItem = z.infer<typeof outlineItemSchema>;

export const outlineSchema = z.object({
  slides: z.array(outlineItemSchema).min(1).max(LIMITS.maxSlides),
});
export type Outline = z.infer<typeof outlineSchema>;

/** Outline as edited by the user: always a full 5-10 slide deck. */
export const outlineEditSchema = z.object({
  slides: z.array(outlineItemSchema).min(LIMITS.minSlides).max(LIMITS.maxSlides),
});
export type OutlineEdit = z.infer<typeof outlineEditSchema>;

/** Character count by Unicode code point, so emoji/surrogates never split. */
export function countChars(text: string): number {
  return Array.from(text).length;
}

/** Input for creating a new deck (Phase 4). Validated again server-side. */
export const createDeckInputSchema = z.object({
  mode: z.enum(["topic", "notes"]),
  input: z
    .string()
    .refine((v) => countChars(v.trim()) >= 1, "input_required")
    .refine((v) => countChars(v) <= LIMITS.inputChars, "input_too_long"),
  audience: z.string().max(200).optional(),
  purpose: z.string().max(400).optional(),
  slideCount: z.number().int().min(LIMITS.minSlides).max(LIMITS.maxSlides),
  deckLang: z.enum(["en", "id"]),
  template: z.enum(CREATE_TEMPLATES),
  layoutMode: z.enum(["auto", "manual"]),
  manualLayout: z.enum(MIDDLE_LAYOUTS).optional(),
  source: z.enum(["free", "byok"]),
});
export type CreateDeckInput = z.infer<typeof createDeckInputSchema>;

export const DECK_SOURCES = ["free", "byok"] as const;
export type DeckSource = (typeof DECK_SOURCES)[number];

export type SlideBlock = z.infer<typeof slideSchema>;
export type DeckDocument = z.infer<typeof deckSchema>;
export { SAMPLE_DECK_EN, SAMPLE_DECK_ID } from "./fixtures.ts";
export { type CodeToken, type CodeTokenKind, tokenizeCode, tokenizeLine } from "./highlight.ts";
export * from "./themes.ts";
