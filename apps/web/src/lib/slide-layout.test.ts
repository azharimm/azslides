import { describe, expect, test } from "bun:test";
import { slideSchema } from "@azslides/shared";
import {
  createInitialStashes,
  type DeckSlide,
  defaultSlideFor,
  loadStashesFromSession,
  type SlideLayout,
  saveStashesToSession,
  switchSlideLayout,
  syncStashOnSlideEdit,
} from "./slide-layout.ts";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => {
      map.set(k, v);
    },
  };
}

describe("slide-layout non-destructive switching", () => {
  test("preserves closing subtitle across closing -> cards -> closing and carries subtitle into cards", () => {
    const closingSub = "Mari memahami dan mendukung program untuk masyarakat yang lebih sejahtera";
    const closing: DeckSlide = {
      ly: "end",
      kick: "PENUTUP",
      t: "Penutup dan Ajakan",
      sub: closingSub,
      notes: "Catatan penutup",
    };

    const step1 = switchSlideLayout(closing, "cards", undefined, "id");
    expect(step1.nextSlide.ly).toBe("cards");
    if (step1.nextSlide.ly === "cards") {
      expect(step1.nextSlide.cards[0]?.title).toBe("Penutup dan Ajakan");
      expect(step1.nextSlide.cards[0]?.body).toBe(closingSub);
    }

    // Edit title while in cards; switching back should keep edited title and restore subtitle.
    const editedCards: DeckSlide = {
      ...step1.nextSlide,
      t: "Penutup & Aksi Nyata",
    };
    const synced = syncStashOnSlideEdit(step1.nextSlide, editedCards, step1.nextStash);

    const step2 = switchSlideLayout(editedCards, "split", synced, "id");
    expect(step2.nextSlide.ly).toBe("split");

    const step3 = switchSlideLayout(step2.nextSlide, "end", step2.nextStash, "id");
    expect(step3.nextSlide.ly).toBe("end");
    if (step3.nextSlide.ly === "end") {
      expect(step3.nextSlide.sub).toBe(closingSub);
      expect(step3.nextSlide.t).toBe("Penutup & Aksi Nyata");
      expect(step3.nextSlide.kick).toBe("PENUTUP");
      expect(step3.nextSlide.notes).toBe("Catatan penutup");
    }
  });

  test("preserves code and table data across round-trip layout switches", () => {
    const codeSlide: DeckSlide = {
      ly: "code",
      t: "API Handler",
      lang: "ts",
      code: "export const ok = true;\nconsole.log(ok);",
    };
    const toBullets = switchSlideLayout(codeSlide, "bullets", undefined, "en");
    const backToCode = switchSlideLayout(toBullets.nextSlide, "code", toBullets.nextStash, "en");
    expect(backToCode.nextSlide).toEqual(codeSlide);

    const tableSlide: DeckSlide = {
      ly: "table",
      t: "Perbandingan",
      headers: ["Paket", "Harga"],
      rows: [
        ["Gratis", "Rp 0"],
        ["Pro", "Rp 99rb"],
      ],
      cap: "Harga bulanan",
    };
    const toTwo = switchSlideLayout(tableSlide, "two", undefined, "id");
    const backToTable = switchSlideLayout(toTwo.nextSlide, "table", toTwo.nextStash, "id");
    expect(backToTable.nextSlide).toEqual(tableSlide);
  });

  test("preserves media across non-media layouts and respects explicit image removal", () => {
    const splitWithMedia: DeckSlide = {
      ly: "split",
      t: "Ringkasan Visual",
      items: ["Poin satu", "Poin dua"],
      media: {
        assetId: "ast_demo1234",
        alt: "Kantor modern",
        credit: "Photographer · Unsplash",
        position: "right",
        fit: "cover",
      },
    };

    const toCards = switchSlideLayout(splitWithMedia, "cards", undefined, "id");
    expect(toCards.nextSlide.ly).toBe("cards");

    // Switching to another media-capable layout carries the stashed media.
    const toMedia = switchSlideLayout(toCards.nextSlide, "media", toCards.nextStash, "id");
    expect(toMedia.nextSlide.ly).toBe("media");
    if (toMedia.nextSlide.ly === "media") {
      expect(toMedia.nextSlide.media?.assetId).toBe("ast_demo1234");
    }

    // Explicitly removing media clears cached media across stashes.
    if (toMedia.nextSlide.ly === "media") {
      const removed: DeckSlide = { ...toMedia.nextSlide, media: undefined };
      const clearedStash = syncStashOnSlideEdit(toMedia.nextSlide, removed, toMedia.nextStash);
      const backToSplit = switchSlideLayout(removed, "split", clearedStash, "id");
      if (backToSplit.nextSlide.ly === "split") {
        expect(backToSplit.nextSlide.media).toBeUndefined();
      }
    }
  });

  test("restores session stashes safely and keeps active slide authoritative", () => {
    const storage = memoryStorage();
    const closing: DeckSlide = {
      ly: "end",
      t: "Terima Kasih",
      sub: "Hubungi kami untuk demo langsung",
    };
    const switched = switchSlideLayout(closing, "cards", undefined, "id");
    saveStashesToSession(storage, "k1", [switched.nextStash]);

    const reloaded = loadStashesFromSession(storage, "k1", [switched.nextSlide]);
    expect(reloaded).toHaveLength(1);
    const back = switchSlideLayout(switched.nextSlide, "end", reloaded[0], "id");
    if (back.nextSlide.ly === "end") {
      expect(back.nextSlide.sub).toBe("Hubungi kami untuk demo langsung");
    }

    // Mismatched slide length falls back cleanly without throwing.
    expect(loadStashesFromSession(storage, "k1", [switched.nextSlide, closing])).toEqual(
      createInitialStashes([switched.nextSlide, closing]),
    );
  });

  test("defaultSlideFor always emits schema-valid slides for every layout target", () => {
    const targets: SlideLayout[] = [
      "cover",
      "bullets",
      "two",
      "stats",
      "timeline",
      "table",
      "cards",
      "callout",
      "split",
      "media",
      "code",
      "diagram",
      "quote",
      "end",
    ];
    const sources: DeckSlide[] = [
      { ly: "end", t: "Penutup", sub: "Ajakan singkat" },
      { ly: "bullets", t: "Agenda", p: "Pengantar", items: ["A", "B", "C", "D"] },
      {
        ly: "quote",
        t: "Kutipan",
        quote: "Kualitas adalah kebiasaan.",
        by: "Anonim",
      },
    ];
    for (const src of sources) {
      for (const target of targets) {
        const out = defaultSlideFor(target, src, "id");
        const check = slideSchema.safeParse(out);
        expect(check.success).toBe(true);
      }
    }
  });
});
