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
    expect(source).toContain("listUpcomingEventAdmin");
    expect(source).toContain("Tambah Slide Baru");
    expect(source).toContain("Upload Banner");
    expect(source).toContain("Replace Banner");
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
});
