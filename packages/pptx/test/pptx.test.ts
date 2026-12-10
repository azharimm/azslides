import { describe, expect, test } from "bun:test";
import { type DeckDocument, deckSchema } from "@azslides/shared";
import { SAMPLE_DECK_ID } from "../scripts/sample-deck.ts";
import { deckToPptxBytes, slugifyTitle } from "../src/index.ts";

const minimalDeck: DeckDocument = {
  title: "Uji Coba",
  dlang: "id",
  template: "minimal",
  layoutMode: "auto",
  slides: [
    { ly: "cover", t: "Judul", sub: "Subjudul", notes: "catatan pembuka" },
    { ly: "bullets", t: "Poin", items: ["Satu", "Dua"] },
    { ly: "code", t: "Kode", code: "const ok = await verifyPassword(x) // cek" },
    { ly: "diagram", t: "Alur", nodes: ["A", "B"], edges: ["ke"] },
    { ly: "end", t: "Tanya jawab" },
  ],
};

describe("shared schema", () => {
  test("accepts the sample deck fixture", () => {
    expect(deckSchema.safeParse(SAMPLE_DECK_ID).success).toBe(true);
  });

  test("rejects diagram with more than 5 nodes", () => {
    const bad = {
      ...minimalDeck,
      slides: minimalDeck.slides.map((s) =>
        s.ly === "diagram" ? { ...s, nodes: ["1", "2", "3", "4", "5", "6"] } : s,
      ),
    };
    expect(deckSchema.safeParse(bad).success).toBe(false);
  });

  test("rejects decks outside 5-10 slides", () => {
    const bad = { ...minimalDeck, slides: minimalDeck.slides.slice(0, 4) };
    expect(deckSchema.safeParse(bad).success).toBe(false);
  });

  test("rejects script markup in prose but allows it as inert code text", () => {
    const badTitle = {
      ...minimalDeck,
      slides: minimalDeck.slides.map((s, i) =>
        i === 1 ? { ...s, t: "<script>alert(1)</script>" } : s,
      ),
    };
    expect(deckSchema.safeParse(badTitle).success).toBe(false);
    const okCode = {
      ...minimalDeck,
      slides: minimalDeck.slides.map((s) =>
        s.ly === "code" ? { ...s, code: 'const x = "<div>ok</div>"' } : s,
      ),
    };
    expect(deckSchema.safeParse(okCode).success).toBe(true);
  });

  test("rejects code slides over 24 lines", () => {
    const bad = {
      ...minimalDeck,
      slides: minimalDeck.slides.map((s) =>
        s.ly === "code" ? { ...s, code: Array(25).fill("x").join("\n") } : s,
      ),
    };
    expect(deckSchema.safeParse(bad).success).toBe(false);
  });
});

describe("pptx engine (spike)", () => {
  test("produces a valid zip-based PPTX buffer", async () => {
    const bytes = await deckToPptxBytes(minimalDeck);
    expect(bytes.length).toBeGreaterThan(10_000);
    // PPTX files are ZIP archives: PK\x03\x04 header.
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
  });

  test("sample deck (8 slides, all 7 layouts) builds", async () => {
    const bytes = await deckToPptxBytes(SAMPLE_DECK_ID);
    expect(bytes.length).toBeGreaterThan(50_000);
  });

  test("builds for all five templates", async () => {
    for (const template of ["minimal", "technical", "editorial", "lesson", "pitch"] as const) {
      const bytes = await deckToPptxBytes({ ...SAMPLE_DECK_ID, template });
      expect(bytes.length).toBeGreaterThan(50_000);
      expect(bytes[0]).toBe(0x50);
    }
  });

  test("slugifyTitle sanitizes file names", () => {
    expect(slugifyTitle("Dasar Autentikasi Web!")).toBe("dasar-autentikasi-web");
    expect(slugifyTitle("!!!")).toBe("azslides-deck");
  });
});
