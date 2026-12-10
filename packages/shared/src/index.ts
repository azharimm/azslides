import { z } from "zod";

/** Confirmed service limits (design revision, 9 Dec 2026). */
export const LIMITS = {
  inputChars: 12_000,
  minSlides: 5,
  maxSlides: 10,
  maxDecks: 20,
  maxBytesPerAccount: 100 * 1024 * 1024,
  maxDiagramNodes: 5,
} as const;

export const TEMPLATES = ["minimal", "technical", "editorial", "lesson", "pitch"] as const;
export type TemplateId = (typeof TEMPLATES)[number];

export const LAYOUTS = ["cover", "bullets", "two", "code", "diagram", "quote", "end"] as const;
export type LayoutId = (typeof LAYOUTS)[number];

const base = {
  kick: z.string().max(120).optional(),
  t: z.string().min(1).max(200),
  notes: z.string().max(4000).optional(),
};

const col = z.object({ h: z.string().min(1).max(80), items: z.array(z.string().max(300)).max(6) });

export const slideSchema = z.discriminatedUnion("ly", [
  z.object({ ...base, ly: z.literal("cover"), sub: z.string().max(300).optional() }),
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
  z.object({ ...base, ly: z.literal("end"), sub: z.string().max(300).optional() }),
]);

export const deckSchema = z.object({
  title: z.string().min(1).max(200),
  dlang: z.enum(["en", "id"]),
  template: z.enum(TEMPLATES),
  layoutMode: z.enum(["auto", "manual"]),
  slides: z.array(slideSchema).min(LIMITS.minSlides).max(LIMITS.maxSlides),
});

export type SlideBlock = z.infer<typeof slideSchema>;
export type DeckDocument = z.infer<typeof deckSchema>;
