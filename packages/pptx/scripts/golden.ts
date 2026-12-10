import { mkdir } from "node:fs/promises";
import type { TemplateId } from "@azslides/shared";
import { buildPptx } from "../src/index.ts";
import { loadBgData } from "./load-bg.ts";
import { SAMPLE_DECK_ID } from "./sample-deck.ts";
import { SAMPLE_DECK_EN } from "./sample-deck-en.ts";

// Golden set: both sample decks x all five templates.
const templates: TemplateId[] = ["minimal", "technical", "editorial", "lesson", "pitch"];
const bgData = await loadBgData();
const outDir = new URL("../../../output/golden/", import.meta.url).pathname;
await mkdir(outDir, { recursive: true });

for (const [lang, base] of [
  ["id", SAMPLE_DECK_ID],
  ["en", SAMPLE_DECK_EN],
] as const) {
  for (const template of templates) {
    const deck = { ...base, template };
    const file = `${outDir}${lang}-${template}.pptx`;
    await buildPptx(deck, { bgData }).writeFile({ fileName: file });
    console.log(`wrote ${file}`);
  }
}
