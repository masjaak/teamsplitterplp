import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/features/landing/LandingPageContent.tsx", "utf8");

describe("approved public landing order", () => {
  it("replaces the legacy Hero with one Hero inside the Hall Portal", () => {
    expect(source).toContain("navigation={<PublicNav showJoinCta={false} />}");
    expect(source).toContain("heroContent={<LandingHeroIntro />}");
    expect(source.match(/<HallPortal\b/g)).toHaveLength(1);
    expect(source).not.toContain("<LandingHero ");
    expect(source).not.toContain("<TeamLogoStrip");
  });

  it("keeps the integrated Hero, Portal, editorial sections, CTA, and Footer in order", () => {
    const markers = [
      "<HallPortal",
      "heroContent={<LandingHeroIntro />}",
      "<CommunityEditorial",
      "<LandingActivityCards",
      "<LandingPhotoStories",
      "<CommunityMap",
      "<LandingChampions",
      "<LandingHub",
      "<MerchandiseEditorial",
      "<EditorialReviews",
      "<FinalCta",
      "<PublicFooter",
    ].map((marker) => source.indexOf(marker));

    expect(markers.every((index) => index >= 0)).toBe(true);
    expect(markers).toEqual([...markers].sort((left, right) => left - right));
    expect(source).not.toContain("<TeamLogoStrip");
  });

  it("keeps backend queries out of the presentation component", () => {
    expect(source).not.toMatch(/useQuery|convex\/|landingEditorial\.listPublic|plpRedesignEnabled/);
    expect(source).toContain("import.meta.env.DEV");
  });

  it("releases Activity directly into Gallery while retaining the schedule route", () => {
    expect(source).not.toContain("<LandingEventSection");
    expect(source.indexOf("<LandingActivityCards")).toBeLessThan(
      source.indexOf("<LandingPhotoStories"),
    );
  });

  it("retires duplicated service and app matrices from the public composition", () => {
    expect(source).not.toContain("plp-services-section");
    expect(source).not.toContain("plp-apps-section");
    expect(source).not.toContain("plp-public-faq");
  });
});
