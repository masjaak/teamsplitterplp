import { describe, expect, it } from "vitest";
import { 
  PUBLIC_IMAGE_POLICY, 
  shouldOptimizePublicImage,
  getSlotConfig,
  THUMBNAIL_CONFIG,
  processLandingAssetFile
} from "./public-image-upload";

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

  it("returns correct slot budgets and dimensions", () => {
    const hero = getSlotConfig("hero_visual");
    expect(hero.maxWidth).toBe(1920);
    expect(hero.maxHeight).toBe(1080);
    expect(hero.quality).toBe(0.82);
    expect(hero.maxSizeBytes).toBe(800_000);

    const event = getSlotConfig("upcoming_event_1");
    expect(event.maxWidth).toBe(1600);
    expect(event.maxHeight).toBe(700);

    const community = getSlotConfig("community_visual");
    expect(community.maxWidth).toBe(1600);
    expect(community.maxHeight).toBe(1200);
  });

  it("falls back to original when browser APIs are missing (Node testing fallback)", async () => {
    const dummyFile = new File(["dummy png data"], "test.png", { type: "image/png" });
    const result = await processLandingAssetFile(dummyFile, "hero_visual");
    
    // In Node.js testing environment, the APIs are missing, so it should fall back to mock blobs or original
    expect(result.original).toBeDefined();
    expect(result.web).toBeDefined();
    expect(result.thumbnail).toBeDefined();
  });
});
