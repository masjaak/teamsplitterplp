import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./LandingContentAdminSection.tsx", import.meta.url), "utf8");

describe("LandingContentAdminSection", () => {
  it("keeps Upcoming Event grouped between Hero and Community", () => {
    const orderStart = source.indexOf("const LANDING_SECTION_ORDER");
    expect(orderStart).toBeGreaterThan(-1);

    const heroIndex = source.indexOf('"Hero"', orderStart);
    const upcomingIndex = source.indexOf('"Upcoming Event"', orderStart);
    const communityIndex = source.indexOf('"Community"', orderStart);

    expect(heroIndex).toBeGreaterThan(orderStart);
    expect(upcomingIndex).toBeGreaterThan(heroIndex);
    expect(communityIndex).toBeGreaterThan(upcomingIndex);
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
