export const PUBLIC_IMAGE_POLICY = {
  maxWidth: 1920,
  maxHeight: 1080,
  quality: 0.82,
  optimizeAboveBytes: 500_000,
} as const;

type ImageFileLike = { type: string; size: number };

export function shouldOptimizePublicImage(file: ImageFileLike): boolean {
  return (
    (file.type === "image/png" || file.type === "image/jpeg") &&
    file.size > PUBLIC_IMAGE_POLICY.optimizeAboveBytes
  );
}

function canvasBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, "image/webp", PUBLIC_IMAGE_POLICY.quality));
}

/** Browser-only best-effort conversion. The original is preserved whenever
 * WebP conversion is unsupported, fails, or produces a larger payload. */
export async function optimizePublicImageUpload(file: File): Promise<Blob> {
  if (!shouldOptimizePublicImage(file) || typeof createImageBitmap !== "function") return file;
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(
      1,
      PUBLIC_IMAGE_POLICY.maxWidth / bitmap.width,
      PUBLIC_IMAGE_POLICY.maxHeight / bitmap.height,
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d");
    if (!context) return file;
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const optimized = await canvasBlob(canvas);
    return optimized && optimized.size < file.size ? optimized : file;
  } catch {
    return file;
  }
}
