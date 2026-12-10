import pitchBg from "@azslides/pptx/src/assets/bg-pitch.png?inline";
import technicalBg from "@azslides/pptx/src/assets/bg-technical.png?inline";
import type { DeckDocument } from "@azslides/shared";
import type { DeckContent } from "./api.ts";

/** Generate the native editable PPTX locally in the browser (lazy engine load). */
export async function downloadDeckPptx(deck: DeckContent): Promise<void> {
  const { deckToPptxBytes, slugifyTitle } = await import("@azslides/pptx");
  const bytes = await deckToPptxBytes(deck as unknown as DeckDocument, {
    bgData: { pitch: pitchBg, technical: technicalBg },
  });
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${slugifyTitle(deck.title)}.pptx`;
  a.click();
  URL.revokeObjectURL(url);
}
