export const ANNOUNCEMENT_IMAGE_MAX_BYTES = 2 * 1024 * 1024;

const signatures = {
  "image/png": [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a],
  "image/jpeg": [0xff, 0xd8, 0xff],
} as const;

export function validateAnnouncementImageFile(input: {
  contentType: string;
  size: number;
  bytes: Uint8Array;
}) {
  if (input.size <= 0 || input.size > ANNOUNCEMENT_IMAGE_MAX_BYTES) return false;
  if (input.contentType === "image/webp") {
    return (
      input.bytes.length >= 12 &&
      String.fromCharCode(...input.bytes.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...input.bytes.slice(8, 12)) === "WEBP"
    );
  }
  const signature = signatures[input.contentType as keyof typeof signatures];
  return Boolean(
    signature &&
    input.bytes.length >= signature.length &&
    signature.every((byte, index) => input.bytes[index] === byte),
  );
}

export function isTrustedAnnouncementImageUrl(value?: string | null): value is string {
  const clean = value?.trim();
  if (!clean || clean.length > 2_048) return false;
  try {
    const url = new URL(clean);
    return (
      url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      /^[a-z0-9-]+\.convex\.cloud$/i.test(url.hostname) &&
      url.pathname.startsWith("/api/storage/")
    );
  } catch {
    return false;
  }
}
