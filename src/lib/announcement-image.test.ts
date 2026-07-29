import { describe, expect, it } from "vitest";
import { isTrustedAnnouncementImageUrl, validateAnnouncementImageFile } from "./announcement-image";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0]);
const webp = new Uint8Array([
  0x52, 0x49, 0x46, 0x46, 0x04, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
]);

describe("announcement rich image trust boundary", () => {
  it.each([
    ["image/png", png],
    ["image/jpeg", jpeg],
    ["image/webp", webp],
  ])("accepts valid %s bytes", (contentType, bytes) => {
    expect(validateAnnouncementImageFile({ contentType, size: bytes.length, bytes })).toBe(true);
  });

  it("rejects oversized, unsupported, and MIME-disguised files", () => {
    expect(
      validateAnnouncementImageFile({
        contentType: "image/png",
        size: 2 * 1024 * 1024 + 1,
        bytes: png,
      }),
    ).toBe(false);
    expect(
      validateAnnouncementImageFile({
        contentType: "image/svg+xml",
        size: png.length,
        bytes: png,
      }),
    ).toBe(false);
    expect(
      validateAnnouncementImageFile({
        contentType: "image/png",
        size: jpeg.length,
        bytes: jpeg,
      }),
    ).toBe(false);
  });

  it("allows only bounded HTTPS Convex storage URLs", () => {
    expect(
      isTrustedAnnouncementImageUrl(
        "https://mellow-ermine-742.convex.cloud/api/storage/announcement-season-3",
      ),
    ).toBe(true);
    expect(
      isTrustedAnnouncementImageUrl("http://mellow-ermine-742.convex.cloud/api/storage/x"),
    ).toBe(false);
    expect(isTrustedAnnouncementImageUrl("https://evil.example/image.png")).toBe(false);
    expect(isTrustedAnnouncementImageUrl("data:image/png;base64,AAAA")).toBe(false);
  });
});
