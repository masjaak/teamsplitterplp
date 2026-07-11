import { describe, expect, it } from "vitest";
import { getLandingAssetImages, type LandingImageAsset } from "./landingAssetUtils";

describe("landing asset utility helpers", () => {
  it("returns empty when asset is undefined", () => {
    expect(getLandingAssetImages(undefined)).toEqual([]);
  });

  it("extracts images array when present and filters inactive/duplicates", () => {
    const asset: LandingImageAsset = {
      slotKey: "tournament_visual",
      label: "Tournament",
      altText: "Tournament Alt",
      caption: null,
      imageUrl: "https://example.com/legacy.png",
      storageId: "storage-1",
      images: [
        {
          storageId: "storage-2",
          imageUrl: "https://example.com/img2.png",
          altText: "Img 2",
          caption: null,
          sortOrder: 1,
          isActive: true,
        },
        {
          storageId: "storage-2", // duplicate storage ID
          imageUrl: "https://example.com/img2.png",
          altText: "Img 2 copy",
          caption: null,
          sortOrder: 2,
          isActive: true,
        },
        {
          storageId: "storage-3",
          imageUrl: "https://example.com/img3.png",
          altText: "Img 3",
          caption: null,
          sortOrder: 3,
          isActive: false, // inactive
        },
      ],
    };

    const images = getLandingAssetImages(asset);
    expect(images).toHaveLength(1);
    expect(images[0].storageId).toBe("storage-2");
  });

  it("does not render top-level legacy image when active array items are present", () => {
    const asset: LandingImageAsset = {
      slotKey: "hero_visual",
      label: "Hero",
      altText: "Hero Alt",
      caption: null,
      imageUrl: "https://example.com/legacy.png",
      storageId: "storage-legacy",
      images: [
        {
          storageId: "storage-new",
          imageUrl: "https://example.com/new.png",
          altText: "Hero New",
          caption: null,
          sortOrder: 1,
          isActive: true,
        },
      ],
    };

    const images = getLandingAssetImages(asset);
    expect(images).toHaveLength(1);
    expect(images[0].storageId).toBe("storage-new");
  });

  it("falls back to top-level legacy fields when images array is empty or missing", () => {
    const asset: LandingImageAsset = {
      slotKey: "hero_visual",
      label: "Hero",
      altText: "Hero Alt",
      caption: "A Caption",
      imageUrl: "https://example.com/legacy.png",
      storageId: "storage-legacy",
      images: [],
    };

    const images = getLandingAssetImages(asset);
    expect(images).toHaveLength(1);
    expect(images[0].imageUrl).toBe("https://example.com/legacy.png");
    expect(images[0].storageId).toBe("storage-legacy");
    expect(images[0].altText).toBe("Hero Alt");
    expect(images[0].caption).toBe("A Caption");
  });
});
