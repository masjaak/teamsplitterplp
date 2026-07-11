import { describe, expect, it } from "vitest";
import {
  LANDING_SLOT_KEYS,
  buildLandingAssetStats,
  mergeLandingAssetRows,
} from "./landingAssetDefinitions";

describe("landing asset definitions", () => {
  it("keeps upcoming event slots in the default merged list", () => {
    const merged = mergeLandingAssetRows([]);

    expect(merged.map((asset) => asset.slotKey)).toEqual([...LANDING_SLOT_KEYS]);
    expect(merged.find((asset) => asset.slotKey === "upcoming_event_charity_match")).toMatchObject({
      section: "Upcoming Event",
      label: "Banner Charity Match",
      recommendedRatio: "16:7",
      isActive: true,
      hasImage: false,
    });
    expect(merged.find((asset) => asset.slotKey === "upcoming_event_perang_bintang")).toMatchObject(
      {
        section: "Upcoming Event",
        label: "Banner Perang Bintang",
        recommendedRatio: "16:7",
        isActive: true,
        hasImage: false,
      },
    );
  });

  it("counts merged defaults instead of only existing database rows", () => {
    expect(buildLandingAssetStats([])).toEqual({
      totalSlots: LANDING_SLOT_KEYS.length,
      activeSlots: LANDING_SLOT_KEYS.length,
      emptySlots: LANDING_SLOT_KEYS.length,
      emptyRequiredSlots: 1,
    });
  });

  it("prefers the best existing row while keeping slot identity stable", () => {
    const merged = mergeLandingAssetRows([
      {
        slotKey: "upcoming_event_charity_match",
        label: "Banner Charity Match Lama",
        isActive: true,
        createdAt: 10,
        updatedAt: 10,
      },
      {
        slotKey: "upcoming_event_charity_match",
        label: "Banner Charity Match Baru",
        altText: "Banner Charity Match Pak Login Pak",
        caption: "Fun Match Amal Bareng Tim ANOMALI",
        storageId: "storage-1",
        isActive: true,
        createdAt: 20,
        updatedAt: 20,
      },
    ]);

    expect(merged.find((asset) => asset.slotKey === "upcoming_event_charity_match")).toMatchObject({
      label: "Banner Charity Match Baru",
      section: "Upcoming Event",
      hasImage: true,
      isActive: true,
    });
  });
});
