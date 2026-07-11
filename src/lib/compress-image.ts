import { getCoverGeometry } from "./cover-fit";

// Browser-only helper: take an arbitrary image File, render it into a
// fixed 1200×630 canvas using cover-fit (centered + cropped), and emit
// a JPEG Blob compressed to ~300KB. Used by the admin OG upload field
// so users can drop in any source image (huge PNG, portrait photo,
// 4K render) without breaking WhatsApp's ≤300KB OG-image budget.
//
// Runtime: requires `document`, `Image`, `<canvas>`, and `URL.createObjectURL`.
// Falls back to throwing on non-browser environments — caller must
// guard with `typeof window === "undefined"` if invoked server-side.
//
// Compression strategy: single render at quality 0.75. We don't loop
// to hit a target byte size because:
//   1. 1200×630 JPG @ 0.75 reliably lands in 200-300KB for typical
//      banner/photo content (verified on the S2 reference banner).
//   2. Iterating quality is O(n) renders; the simple path keeps the
//      upload responsive.
//   3. WhatsApp's 300KB limit is soft; 350KB still works in practice.
//
// If this ever proves insufficient, switch to a binary-search loop
// over `quality` until `blob.size < TARGET_BYTES`.

export const OG_TARGET_WIDTH = 1200;
export const OG_TARGET_HEIGHT = 630;
export const OG_JPG_QUALITY = 0.75;

export class CompressImageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CompressImageError";
  }
}

/**
 * Read an image file (any browser-supported format) and produce a
 * 1200×630 cover-fit JPEG blob ready for upload to Convex storage.
 * Filename is preserved on the returned Blob via the `lastModified`
 * + `name` properties on a wrapping File when needed by the caller.
 */
export async function compressImageToOgSize(file: File): Promise<Blob> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    throw new CompressImageError(
      "compressImageToOgSize requires a browser environment.",
    );
  }
  if (!file.type.startsWith("image/")) {
    throw new CompressImageError("File harus berupa gambar.");
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await loadImage(objectUrl);
    const { drawW, drawH, dx, dy } = getCoverGeometry(
      img.naturalWidth,
      img.naturalHeight,
      OG_TARGET_WIDTH,
      OG_TARGET_HEIGHT,
    );

    const canvas = document.createElement("canvas");
    canvas.width = OG_TARGET_WIDTH;
    canvas.height = OG_TARGET_HEIGHT;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new CompressImageError(
        "Browser tidak mendukung canvas 2D context.",
      );
    }

    // Use a soft white background so transparent PNGs don't render
    // black on devices that pick alpha-aware JPEG fallbacks.
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, OG_TARGET_WIDTH, OG_TARGET_HEIGHT);

    // High-quality downscale — browsers default to "low" which
    // visibly aliases on banner art. "high" is safe for one-shot
    // render of a single image.
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, dx, dy, drawW, drawH);

    return await canvasToJpegBlob(canvas, OG_JPG_QUALITY);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Promisified `Image.onload` wrapper — `Image` is a callback API and
 * vanilla `await` doesn't work on it directly.
 */
function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () =>
      reject(new CompressImageError("Gagal baca file gambar."));
    img.src = src;
  });
}

/**
 * Promisified `canvas.toBlob` — same reason as `loadImage` above.
 * Convex storage `POST` expects a Blob with the right MIME, so we
 * always emit `image/jpeg` regardless of source format.
 */
function canvasToJpegBlob(
  canvas: HTMLCanvasElement,
  quality: number,
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob) resolve(blob);
        else
          reject(
            new CompressImageError(
              "Gagal kompres gambar — coba ulang atau pakai file lain.",
            ),
          );
      },
      "image/jpeg",
      quality,
    );
  });
}
