export interface CompressedImage {
  blob: Blob;
  filename: string;
  mime: "image/jpeg" | "image/png";
  width: number;
  height: number;
  originalBytes: number;
  compressedBytes: number;
}

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.82;
const MAX_RAW_INPUT_BYTES = 25 * 1024 * 1024;

function isSvgFile(file: File): boolean {
  const name = file.name.toLowerCase();
  return file.type === "image/svg+xml" || name.endsWith(".svg") || name.endsWith(".svgz");
}

function hasAlphaChannel(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  w: number,
  h: number,
): boolean {
  try {
    const data = ctx.getImageData(0, 0, w, h).data;
    // Sample every 16th pixel for fast alpha detection.
    for (let i = 3; i < data.length; i += 64) {
      if ((data[i] ?? 255) < 250) return true;
    }
    return false;
  } catch {
    return false;
  }
}

function canvasToBlob(canvas: HTMLCanvasElement, mime: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("compress_failed"))), mime, quality);
  });
}

async function decodeImage(file: File): Promise<{
  width: number;
  height: number;
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void;
  cleanup: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    const bmp = await createImageBitmap(file);
    return {
      width: bmp.width,
      height: bmp.height,
      draw: (ctx, w, h) => ctx.drawImage(bmp, 0, 0, w, h),
      cleanup: () => bmp.close(),
    };
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("invalid_image_type"));
      el.src = url;
    });
    return {
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      draw: (ctx, w, h) => ctx.drawImage(img, 0, 0, w, h),
      cleanup: () => URL.revokeObjectURL(url),
    };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}

export function scaleDimensions(
  width: number,
  height: number,
  maxDim = MAX_DIMENSION,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 1, height: 1 };
  const longest = Math.max(width, height);
  if (longest <= maxDim) return { width, height };
  const ratio = maxDim / longest;
  return {
    width: Math.max(1, Math.round(width * ratio)),
    height: Math.max(1, Math.round(height * ratio)),
  };
}

/**
 * Resize and compress a user-picked image in the browser before uploading to R2 / local storage:
 * - Rejects SVG & non-image files
 * - Scales down longest edge to <= 1600px preserving aspect ratio
 * - Uses JPEG (0.82) for photos, or PNG only when transparency is present
 */
export async function compressImageForSlide(file: File): Promise<CompressedImage> {
  if (isSvgFile(file) || !file.type.startsWith("image/")) {
    throw new Error("invalid_image_type");
  }
  if (file.size > MAX_RAW_INPUT_BYTES) {
    throw new Error("asset_too_large");
  }

  const decoded = await decodeImage(file);
  try {
    const target = scaleDimensions(decoded.width, decoded.height, MAX_DIMENSION);
    const canvas = document.createElement("canvas");
    canvas.width = target.width;
    canvas.height = target.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("compress_failed");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    decoded.draw(ctx, target.width, target.height);

    const mayHaveAlpha = file.type === "image/png" || file.type === "image/webp";
    const preserveAlpha = mayHaveAlpha && hasAlphaChannel(ctx, target.width, target.height);
    let mime: "image/jpeg" | "image/png" = preserveAlpha ? "image/png" : "image/jpeg";
    let blob = await canvasToBlob(canvas, mime, mime === "image/jpeg" ? JPEG_QUALITY : undefined);

    // If an alpha-PNG is still large (> 1.4 MiB), scale down once more to 1200px.
    if (
      mime === "image/png" &&
      blob.size > 1_400_000 &&
      Math.max(target.width, target.height) > 1200
    ) {
      const smaller = scaleDimensions(target.width, target.height, 1200);
      canvas.width = smaller.width;
      canvas.height = smaller.height;
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      decoded.draw(ctx, smaller.width, smaller.height);
      blob = await canvasToBlob(canvas, "image/png");
      target.width = smaller.width;
      target.height = smaller.height;
    }

    // Keep original file if it was already small JPEG/PNG <= 1600px and smaller than re-encoded output.
    const withinDims = Math.max(decoded.width, decoded.height) <= MAX_DIMENSION;
    if (
      withinDims &&
      (file.type === "image/jpeg" || file.type === "image/png") &&
      file.size <= blob.size &&
      file.size <= 400_000
    ) {
      mime = file.type;
      blob = file;
    }

    const base = file.name.replace(/\.[^.]+$/, "") || "slide-image";
    const ext = mime === "image/png" ? "png" : "jpg";
    return {
      blob,
      filename: `${base}.${ext}`,
      mime,
      width: target.width,
      height: target.height,
      originalBytes: file.size,
      compressedBytes: blob.size,
    };
  } finally {
    decoded.cleanup();
  }
}

export function formatBytesShort(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = Math.round(bytes / 1024);
  if (kb < 1024) return `${kb} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
