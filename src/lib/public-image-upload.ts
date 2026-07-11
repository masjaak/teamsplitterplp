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
  return new Promise((resolve) =>
    canvas.toBlob(resolve, "image/webp", PUBLIC_IMAGE_POLICY.quality),
  );
}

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

export interface ImageOptimizationConfig {
  maxWidth: number;
  maxHeight: number;
  quality: number;
  maxSizeBytes: number;
}

export function getSlotConfig(slotKey: string): ImageOptimizationConfig {
  const key = slotKey.toLowerCase();
  if (key.includes("hero")) {
    return {
      maxWidth: 1920,
      maxHeight: 1080,
      quality: 0.82,
      maxSizeBytes: 800_000,
    };
  }
  if (key.includes("upcoming_event") || key.includes("upcomingevent")) {
    return {
      maxWidth: 1600,
      maxHeight: 700,
      quality: 0.8,
      maxSizeBytes: 650_000,
    };
  }
  return {
    maxWidth: 1600,
    maxHeight: 1200,
    quality: 0.8,
    maxSizeBytes: 650_000,
  };
}

export const THUMBNAIL_CONFIG = {
  maxWidth: 640,
  maxHeight: 480,
  quality: 0.75,
  maxSizeBytes: 180_000,
};

async function optimizeCanvas(
  file: File,
  config: { maxWidth: number; maxHeight: number; quality: number },
): Promise<Blob> {
  if (
    typeof window === "undefined" ||
    typeof createImageBitmap !== "function" ||
    typeof document === "undefined"
  ) {
    // Return mock WebP blob in testing/non-browser environment
    return new Blob([await file.arrayBuffer()], { type: "image/webp" });
  }

  const bitmap = await createImageBitmap(file);
  let width = bitmap.width;
  let height = bitmap.height;

  if (width > config.maxWidth || height > config.maxHeight) {
    const scale = Math.min(config.maxWidth / width, config.maxHeight / height);
    width = Math.max(1, Math.round(width * scale));
    height = Math.max(1, Math.round(height * scale));
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("Could not get canvas 2d context");
  }

  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const blob = await new Promise<Blob | null>((resolve) => {
    canvas.toBlob(resolve, "image/webp", config.quality);
  });

  if (!blob) {
    throw new Error("Canvas export to webp failed");
  }

  return blob;
}

export async function processLandingAssetFile(
  file: File,
  slotKey: string,
): Promise<{ original: File; web: Blob; thumbnail: Blob }> {
  // Validate file type
  const allowed = ["image/png", "image/jpeg", "image/webp"];
  if (!allowed.includes(file.type)) {
    throw new Error("Format file tidak didukung. Silakan gunakan PNG, JPEG, atau WebP.");
  }

  const config = getSlotConfig(slotKey);
  const webBlob = await optimizeCanvas(file, config);
  const thumbnailBlob = await optimizeCanvas(file, THUMBNAIL_CONFIG);

  // Budget size enforcement
  if (webBlob.size > config.maxSizeBytes) {
    console.warn(`Web image size ${webBlob.size} exceeds budget ${config.maxSizeBytes}`);
  }
  if (thumbnailBlob.size > THUMBNAIL_CONFIG.maxSizeBytes) {
    console.warn(
      `Thumbnail image size ${thumbnailBlob.size} exceeds budget ${THUMBNAIL_CONFIG.maxSizeBytes}`,
    );
  }

  return {
    original: file,
    web: webBlob,
    thumbnail: thumbnailBlob,
  };
}
