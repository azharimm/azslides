import { type SlideBlock, type SlideMedia, slideSchema } from "@azslides/shared";

export type DeckSlide = SlideBlock;
export type SlideLayout = DeckSlide["ly"];
export type SlideLayoutStash = Partial<Record<SlideLayout, DeckSlide>> & {
  _media?: SlideMedia;
};

function cloneValue<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function cloneStash(stash: SlideLayoutStash | undefined): SlideLayoutStash {
  return stash ? cloneValue(stash) : {};
}

function hasMediaField(
  slide: DeckSlide,
): slide is Extract<DeckSlide, { ly: "cover" | "split" | "media" }> {
  return slide.ly === "cover" || slide.ly === "split" || slide.ly === "media";
}

export function createSlideStash(slide: DeckSlide): SlideLayoutStash {
  const stash: SlideLayoutStash = { [slide.ly]: cloneValue(slide) };
  if (hasMediaField(slide) && slide.media) {
    stash._media = cloneValue(slide.media);
  }
  return stash;
}

export function createInitialStashes(slides: DeckSlide[]): SlideLayoutStash[] {
  return slides.map(createSlideStash);
}

export function loadStashesFromSession(
  storage: Pick<Storage, "getItem"> | null | undefined,
  key: string,
  slides: DeckSlide[],
): SlideLayoutStash[] {
  const fresh = createInitialStashes(slides);
  if (!storage) return fresh;
  try {
    const raw = storage.getItem(key);
    if (!raw) return fresh;
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length !== slides.length) return fresh;

    return slides.map((slide, idx) => {
      const candidate = parsed[idx];
      const base = fresh[idx] ?? createSlideStash(slide);
      if (!candidate || typeof candidate !== "object") return base;

      const restored: SlideLayoutStash = {};
      for (const [entryKey, entryVal] of Object.entries(candidate as Record<string, unknown>)) {
        if (entryKey === "_media") continue;
        const checked = slideSchema.safeParse(entryVal);
        if (checked.success && checked.data.ly === entryKey) {
          restored[checked.data.ly] = checked.data;
        }
      }

      const rawMedia = (candidate as Record<string, unknown>)._media;
      if (rawMedia && typeof rawMedia === "object") {
        const mediaCheck = slideSchema.safeParse({
          ly: "media",
          t: slide.t || "Slide",
          media: rawMedia,
        });
        if (mediaCheck.success && mediaCheck.data.ly === "media" && mediaCheck.data.media) {
          restored._media = mediaCheck.data.media;
        }
      }

      // Active slide state always overrides the entry for its current layout.
      restored[slide.ly] = cloneValue(slide);
      if (hasMediaField(slide) && slide.media) {
        restored._media = cloneValue(slide.media);
      }
      return restored;
    });
  } catch {
    return fresh;
  }
}

export function saveStashesToSession(
  storage: Pick<Storage, "setItem"> | null | undefined,
  key: string,
  stashes: SlideLayoutStash[],
): void {
  if (!storage) return;
  try {
    storage.setItem(key, JSON.stringify(stashes));
  } catch {
    /* ignore quota / private mode errors */
  }
}

export function extractLines(base: DeckSlide): string[] {
  switch (base.ly) {
    case "cover":
    case "end":
      return base.sub?.trim() ? [base.sub.trim()] : [];
    case "bullets":
      return base.items;
    case "two":
      return base.cols.flatMap((c) => c.items);
    case "cards":
      return base.cards.map((c) => `${c.title}: ${c.body}`);
    case "timeline":
      return base.steps.map((st) => (st.detail ? `${st.title}: ${st.detail}` : st.title));
    case "stats":
      return base.items.map((it) => `${it.value} — ${it.label}`);
    case "callout":
      return [base.highlight, ...(base.points ?? [])];
    case "split":
      return base.items;
    case "media":
      return base.sub?.trim() ? [base.sub.trim()] : [];
    case "diagram":
      return base.nodes;
    case "quote":
      return [base.quote];
    default:
      return [];
  }
}

function subtitleCandidate(base: DeckSlide, lines: string[]): string {
  if (base.ly === "cover" || base.ly === "end") return base.sub ?? "";
  if (base.ly === "media") return base.sub ?? "";
  if (base.ly === "bullets" || base.ly === "split") {
    return (base.p?.trim() || lines[0] || "").slice(0, 300);
  }
  return (lines[0] ?? "").slice(0, 300);
}

export function defaultSlideFor(
  ly: SlideLayout,
  base: DeckSlide,
  deckLang: "en" | "id",
  mediaFallback?: SlideMedia,
): DeckSlide {
  const common = { kick: base.kick, t: base.t, notes: base.notes };
  const existingMedia = hasMediaField(base) ? base.media : undefined;
  const preservedMedia = existingMedia ?? mediaFallback;
  const point = deckLang === "id" ? "Poin baru" : "New point";
  const col = deckLang === "id" ? "Kolom" : "Column";
  const lines = extractLines(base).filter((x) => x.trim().length > 0);

  switch (ly) {
    case "cover":
      return {
        ...common,
        ly,
        sub: subtitleCandidate(base, lines),
        media: preservedMedia ? cloneValue(preservedMedia) : undefined,
      };
    case "end":
      return {
        ...common,
        ly,
        sub: subtitleCandidate(base, lines),
      };
    case "bullets":
      return {
        ...common,
        ly,
        p: base.ly === "bullets" || base.ly === "split" ? base.p : undefined,
        items: lines.length ? lines.slice(0, 8).map((x) => x.slice(0, 300)) : [point],
      };
    case "two":
      if (base.ly === "two") return { ...common, ly, cols: base.cols };
      if (base.ly === "table" && base.headers.length >= 2) {
        return {
          ...common,
          ly,
          cols: [
            {
              h: base.headers[0] ?? `${col} 1`,
              items: base.rows.map((r) => r[0] || point).slice(0, 6),
            },
            {
              h: base.headers[1] ?? `${col} 2`,
              items: base.rows.map((r) => r[1] || point).slice(0, 6),
            },
          ],
        };
      }
      return {
        ...common,
        ly,
        cols: [
          {
            h: `${col} 1`,
            items: lines.slice(0, 3).length
              ? lines.slice(0, 3).map((x) => x.slice(0, 300))
              : [point],
          },
          {
            h: `${col} 2`,
            items: lines.slice(3, 6).length
              ? lines.slice(3, 6).map((x) => x.slice(0, 300))
              : [point],
          },
        ],
      };
    case "code":
      return {
        ...common,
        ly,
        code: base.ly === "code" ? base.code : `// ${deckLang === "id" ? "contoh" : "example"}`,
      };
    case "diagram": {
      const nodes =
        base.ly === "diagram"
          ? base.nodes
          : lines.length >= 2
            ? lines.slice(0, 4).map((x) => x.slice(0, 40))
            : [
                deckLang === "id" ? "Langkah 1" : "Step 1",
                deckLang === "id" ? "Langkah 2" : "Step 2",
              ];
      const edges =
        base.ly === "diagram" ? base.edges : Array.from({ length: nodes.length - 1 }, () => "");
      return { ...common, ly, nodes, edges };
    }
    case "quote":
      return {
        ...common,
        ly,
        quote:
          base.ly === "quote"
            ? base.quote
            : base.ly === "callout"
              ? base.highlight
              : (lines[0] ?? base.t).slice(0, 600),
        by: base.ly === "quote" ? base.by : undefined,
      };
    case "stats":
      if (base.ly === "stats") return { ...common, ly, items: base.items };
      return {
        ...common,
        ly,
        items: [
          {
            value: "01",
            label: (lines[0] ?? (deckLang === "id" ? "Metrik utama" : "Key metric")).slice(0, 60),
          },
          {
            value: "02",
            label: (lines[1] ?? (deckLang === "id" ? "Metrik kedua" : "Second metric")).slice(
              0,
              60,
            ),
          },
        ],
      };
    case "timeline": {
      if (base.ly === "timeline") return { ...common, ly, steps: base.steps };
      const stepWord = deckLang === "id" ? "Tahap" : "Step";
      const src =
        base.ly === "cards"
          ? base.cards.map((c) => ({ title: c.title, detail: c.body }))
          : lines.map((l) => ({ title: l.slice(0, 80), detail: undefined }));
      const steps = Array.from({ length: Math.min(5, Math.max(3, src.length)) }, (_, i) => ({
        step: String(i + 1).padStart(2, "0"),
        title: src[i]?.title || `${stepWord} ${i + 1}`,
        detail: src[i]?.detail,
      }));
      return { ...common, ly, steps };
    }
    case "table": {
      if (base.ly === "table") return { ...common, ly, headers: base.headers, rows: base.rows };
      if (base.ly === "two") {
        const len = Math.max(
          2,
          Math.min(5, Math.max(base.cols[0].items.length, base.cols[1].items.length)),
        );
        return {
          ...common,
          ly,
          headers: [base.cols[0].h, base.cols[1].h],
          rows: Array.from({ length: len }, (_, i) => [
            (base.cols[0].items[i] ?? "").slice(0, 140),
            (base.cols[1].items[i] ?? "").slice(0, 140),
          ]),
        };
      }
      const hdr = deckLang === "id" ? ["Aspek", "Keterangan"] : ["Aspect", "Detail"];
      return {
        ...common,
        ly,
        headers: hdr,
        rows: [
          [lines[0]?.slice(0, 50) || `${col} 1`, lines[1]?.slice(0, 80) || point],
          [lines[2]?.slice(0, 50) || `${col} 2`, lines[3]?.slice(0, 80) || point],
        ],
      };
    }
    case "cards": {
      if (base.ly === "cards") return { ...common, ly, cards: base.cards };
      const cardLabel = deckLang === "id" ? "Kartu" : "Card";
      if ((base.ly === "cover" || base.ly === "end") && base.sub?.trim()) {
        return {
          ...common,
          ly,
          cards: [
            {
              tag: undefined,
              title: base.t.trim().slice(0, 100) || `${cardLabel} 1`,
              body: base.sub.trim().slice(0, 240),
            },
            {
              tag: undefined,
              title: `${cardLabel} 2`,
              body: point,
            },
          ],
        };
      }
      const src =
        base.ly === "timeline"
          ? base.steps.map((st) => ({
              tag: st.step,
              title: st.title.slice(0, 100),
              body: (st.detail || st.title).slice(0, 240),
            }))
          : lines.map((l, i) => ({
              tag: undefined,
              title: l.slice(0, 60) || `${cardLabel} ${i + 1}`,
              body: (l.length > 60 ? l : point).slice(0, 240),
            }));
      const cards = Array.from({ length: Math.min(4, Math.max(2, src.length)) }, (_, i) => ({
        tag: src[i]?.tag,
        title: src[i]?.title || `${cardLabel} ${i + 1}`,
        body: src[i]?.body || point,
      }));
      return { ...common, ly, cards };
    }
    case "callout":
      if (base.ly === "callout")
        return { ...common, ly, highlight: base.highlight, points: base.points };
      if (base.ly === "quote") {
        return {
          ...common,
          ly,
          highlight: base.quote.slice(0, 360),
          points: base.by ? [base.by.slice(0, 200)] : undefined,
        };
      }
      return {
        ...common,
        ly,
        highlight: (lines[0] ?? base.t).slice(0, 360),
        points: lines.slice(1, 4).length
          ? lines.slice(1, 4).map((x) => x.slice(0, 200))
          : undefined,
      };
    case "split":
      return {
        ...common,
        ly,
        p: base.ly === "bullets" || base.ly === "split" ? base.p : undefined,
        items: lines.length ? lines.slice(0, 6).map((x) => x.slice(0, 300)) : [point],
        media: preservedMedia ? cloneValue(preservedMedia) : undefined,
      };
    case "media":
      return {
        ...common,
        ly,
        sub:
          base.ly === "media"
            ? base.sub
            : base.ly === "cover" || base.ly === "end"
              ? base.sub
              : lines[0]?.slice(0, 300),
        media: preservedMedia ? cloneValue(preservedMedia) : undefined,
      };
  }
}

export function switchSlideLayout(
  slide: DeckSlide,
  targetLy: SlideLayout,
  stash: SlideLayoutStash | undefined,
  deckLang: "en" | "id",
): { nextSlide: DeckSlide; nextStash: SlideLayoutStash } {
  const nextStash = cloneStash(stash);
  nextStash[slide.ly] = cloneValue(slide);
  if (hasMediaField(slide) && slide.media) {
    nextStash._media = cloneValue(slide.media);
  }

  const cached = nextStash[targetLy];
  let nextSlide: DeckSlide;

  if (cached && cached.ly === targetLy) {
    const restored = cloneValue(cached);
    restored.kick = slide.kick;
    restored.t = slide.t;
    restored.notes = slide.notes;
    if (hasMediaField(restored)) {
      const media =
        hasMediaField(slide) && slide.media
          ? cloneValue(slide.media)
          : restored.media
            ? cloneValue(restored.media)
            : nextStash._media
              ? cloneValue(nextStash._media)
              : undefined;
      restored.media = media;
    }
    nextSlide = restored;
  } else {
    nextSlide = defaultSlideFor(
      targetLy,
      slide,
      deckLang,
      nextStash._media ? cloneValue(nextStash._media) : undefined,
    );
  }

  nextStash[targetLy] = cloneValue(nextSlide);
  return { nextSlide, nextStash };
}

export function syncStashOnSlideEdit(
  prevSlide: DeckSlide | undefined,
  nextSlide: DeckSlide,
  stash: SlideLayoutStash | undefined,
): SlideLayoutStash {
  const nextStash = cloneStash(stash);
  nextStash[nextSlide.ly] = cloneValue(nextSlide);

  if (hasMediaField(nextSlide)) {
    if (nextSlide.media) {
      nextStash._media = cloneValue(nextSlide.media);
    } else if (
      prevSlide &&
      prevSlide.ly === nextSlide.ly &&
      hasMediaField(prevSlide) &&
      prevSlide.media
    ) {
      // User explicitly removed the image: drop cached media so switching layouts won't restore it.
      delete nextStash._media;
      for (const mediaLy of ["cover", "split", "media"] as const) {
        const entry = nextStash[mediaLy];
        if (entry && hasMediaField(entry)) {
          entry.media = undefined;
        }
      }
    }
  }

  return nextStash;
}
