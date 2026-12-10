import { mkdir } from "node:fs/promises";
import { buildPptx, slugifyTitle } from "../src/index.ts";
import { loadBgData } from "./load-bg.ts";
import { SAMPLE_DECK_ID } from "./sample-deck.ts";

// Phase 0 spike: DeckDocument JSON -> native editable PPTX file on disk.
const outDir = new URL("../../../output/", import.meta.url).pathname;
await mkdir(outDir, { recursive: true });
const fileName = `${outDir}${slugifyTitle(SAMPLE_DECK_ID.title)}-minimal-spike.pptx`;

const pptx = buildPptx(SAMPLE_DECK_ID, { bgData: await loadBgData() });
await pptx.writeFile({ fileName });
console.log(
  `Wrote ${fileName} (${SAMPLE_DECK_ID.slides.length} slides, template=${SAMPLE_DECK_ID.template})`,
);
