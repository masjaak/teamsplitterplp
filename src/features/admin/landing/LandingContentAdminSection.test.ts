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

  it("documents the Upcoming Event admin helper copy and slot checks", () => {
    expect(source).toContain(
      '"Upcoming Event": "Banner event untuk carousel Upcoming Event di homepage."',
    );
    expect(source).toContain('"upcoming_event_charity_match"');
    expect(source).toContain('"upcoming_event_perang_bintang"');
    expect(source).toContain("grouped assets missing Upcoming Event section");
  });
});
