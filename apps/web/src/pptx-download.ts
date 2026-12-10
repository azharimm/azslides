import pitchBg from "@azslides/pptx/src/assets/bg-pitch.png?inline";
import technicalBg from "@azslides/pptx/src/assets/bg-technical.png?inline";
import type { DeckDocument } from "@azslides/shared";
import type { DeckContent } from "./api.ts";

export interface PptxExportResult {
  filename: string;
  sizeBytes: number;
  bytes: Uint8Array;
}

/** Trigger a browser download for already-built PPTX bytes. */
export function triggerPptxDownload(bytes: Uint8Array, filename: string): void {
  const blob = new Blob([bytes.buffer as ArrayBuffer], {
    type: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/** Generate the native editable PPTX locally in the browser (lazy engine load). */
export async function downloadDeckPptx(deck: DeckContent): Promise<PptxExportResult> {
  const { deckToPptxBytes, slugifyTitle } = await import("@azslides/pptx");
  const bytes = await deckToPptxBytes(deck as unknown as DeckDocument, {
    bgData: { pitch: pitchBg, technical: technicalBg },
  });
  const filename = `${slugifyTitle(deck.title)}.pptx`;
  triggerPptxDownload(bytes, filename);
  return { filename, sizeBytes: bytes.byteLength, bytes };
}
