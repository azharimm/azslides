import pitchBg from "@azslides/pptx/src/assets/bg-pitch.png?inline";
import technicalBg from "@azslides/pptx/src/assets/bg-technical.png?inline";
import type { DeckDocument } from "@azslides/shared";
import { type DeckContent, mediaUrl } from "./api.ts";

export interface PptxExportResult {
  filename: string;
  sizeBytes: number;
  bytes: Uint8Array;
}

function blobToDataUri(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("read_blob_failed"));
    reader.onerror = () => reject(new Error("read_blob_failed"));
    reader.readAsDataURL(blob);
  });
}

async function normalizeBlobForPptx(blob: Blob): Promise<string> {
  if (blob.type !== "image/webp") {
    return blobToDataUri(blob);
  }
  // Convert WebP to PNG in browser so PowerPoint & pptxgenjs always embed cleanly.
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("webp_decode_failed"));
      el.src = url;
    });
    const canvas = document.createElement("canvas");
    canvas.width = img.naturalWidth || img.width || 1280;
    canvas.height = img.naturalHeight || img.height || 720;
    const ctx = canvas.getContext("2d");
    if (!ctx) return blobToDataUri(blob);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function collectDeckMedia(deck: DeckContent): Promise<Record<string, string>> {
  const ids = new Set<string>();
  for (const s of deck.slides) {
    if ("media" in s && s.media?.assetId) ids.add(s.media.assetId);
  }
  if (ids.size === 0) return {};
  const entries = await Promise.all(
    [...ids].map(async (assetId) => {
      const res = await fetch(mediaUrl(assetId), { credentials: "include" });
      if (!res.ok) throw new Error(`media_fetch_failed:${assetId}`);
      const blob = await res.blob();
      const dataUri = await normalizeBlobForPptx(blob);
      return [assetId, dataUri] as const;
    }),
  );
  return Object.fromEntries(entries);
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
  const [{ deckToPptxBytes, slugifyTitle }, mediaData] = await Promise.all([
    import("@azslides/pptx"),
    collectDeckMedia(deck),
  ]);
  const bytes = await deckToPptxBytes(deck as unknown as DeckDocument, {
    bgData: { pitch: pitchBg, technical: technicalBg },
    mediaData,
  });
  const filename = `${slugifyTitle(deck.title)}.pptx`;
  triggerPptxDownload(bytes, filename);
  return { filename, sizeBytes: bytes.byteLength, bytes };
}
