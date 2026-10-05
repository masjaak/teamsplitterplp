import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { groupLandingAssets, readUploadedStorageId, type LandingAssetRow } from "./model";

const source = [
  "./LandingContentAdminSection.tsx",
  "./model.ts",
  "./components/LandingAssetsPanel.tsx",
  "./components/LandingAssetEditor.tsx",
  "./components/UpcomingEventAdminSection.tsx",
  "./components/UpcomingEventSlideEditor.tsx",
].map((path) => readFileSync(new URL(path, import.meta.url), "utf8")).join("\n");

describe("LandingContentAdminSection", () => {
  it("keeps Upcoming Event grouped between Hero and Community", () => {
    const assets = ["Community", "Upcoming Event", "Hero"].map((section) => ({ section })) as LandingAssetRow[];
    const groups = groupLandingAssets(assets);
    expect(groups.map(({ section }) => section)).toEqual(["Hero", "Upcoming Event", "Community"]);
    expect(groups[1].assets).toEqual([]);
    expect(groupLandingAssets(undefined)).toEqual([]);
  });

  it("requires a nonempty storage ID from an upload response", () => {
    expect(readUploadedStorageId({ storageId: "uploaded-image" })).toBe("uploaded-image");
    for (const payload of [null, {}, { storageId: "" }, { storageId: 42 }]) {
      expect(() => readUploadedStorageId(payload)).toThrow("Storage ID upload tidak tersedia.");
    }
  });

  it("renders Upcoming Event as a dynamic collection with complete card actions", () => {
    expect(source).toContain(
      '"Upcoming Event": "Banner event untuk carousel Upcoming Event di homepage."',
    );
    expect(source).toContain("api.landingAssets.listAdmin");
    expect(source).toContain("Tambah Slide Baru");
    expect(source).toContain("Upload Desktop Banner");
    expect(source).toContain("Replace Desktop Banner");
    expect(source).toContain("Upload Mobile Banner");
    expect(source).toContain("Replace Mobile Banner");
    expect(source).toContain("Activate");
    expect(source).toContain("Deactivate");
    expect(source).toContain("Delete Slide");
    expect(source).toContain("Move Left");
    expect(source).toContain("Move Right");
    expect(source).toContain("Belum ada slide Upcoming Event");
    expect(source).not.toContain("REQUIRED_UPCOMING_EVENT_SLOT_KEYS");
  });

  it("initializes legacy slides once and maps safely over an empty fallback", () => {
    expect(source).toContain("getUpcomingEventInitializationStatus");
    expect(source).toContain("initializeUpcomingEventSlides");
    expect(source).toContain("const safeSlides = slides ?? []");
    expect(source).toContain("safeSlides.map((slide, index)");
  });

  it("wraps UpcomingEventAdminSection in a RouteErrorBoundary so one section crash cannot take down the whole page", () => {
    expect(source).toContain("RouteErrorBoundary");
    expect(source).toContain("Data Upcoming Event belum berhasil dimuat.");
    expect(source).toContain("</RouteErrorBoundary>");
  });

  it("falls back to empty array when upcomingEventSlides is undefined from production backend", () => {
    expect(source).toContain("upcomingEventSlides ?? []");
  });

  it("does not assume sortOrder or isActive exist on legacy slides", () => {
    expect(source).toContain("(slide?.sortOrder ?? 0) + 1");
    expect(source).toContain("slide.isActive");
  });

  it("renders a loading state for slides when data has not loaded yet", () => {
    expect(source).toContain("slides === undefined");
    expect(source).toContain("Memuat slide Upcoming Event");
  });
});
