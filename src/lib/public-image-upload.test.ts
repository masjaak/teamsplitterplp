import { describe, expect, it } from "vitest";
import { PUBLIC_IMAGE_POLICY, shouldOptimizePublicImage } from "./public-image-upload";

describe("public image upload policy", () => {
  it("optimizes oversized PNG and JPEG uploads", () => {
    expect(shouldOptimizePublicImage({ type: "image/png", size: 2_500_000 })).toBe(true);
    expect(shouldOptimizePublicImage({ type: "image/jpeg", size: 2_500_000 })).toBe(true);
  });

  it("preserves small WebP uploads and unsupported formats", () => {
    expect(shouldOptimizePublicImage({ type: "image/webp", size: 200_000 })).toBe(false);
    expect(shouldOptimizePublicImage({ type: "image/svg+xml", size: 2_500_000 })).toBe(false);
  });

  it("documents bounded public delivery dimensions", () => {
    expect(PUBLIC_IMAGE_POLICY.maxWidth).toBeLessThanOrEqual(1920);
    expect(PUBLIC_IMAGE_POLICY.maxHeight).toBeLessThanOrEqual(1080);
    expect(PUBLIC_IMAGE_POLICY.quality).toBeGreaterThanOrEqual(0.8);
  });
});
