import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const landing = [
  read("src/features/landing/LandingPage.tsx"),
  read("src/features/landing/LandingPageContent.tsx"),
  read("src/features/landing/LandingSections.tsx"),
  read("src/features/landing/EditorialReviews.tsx"),
  read("src/features/landing/LandingMerchShowcase.tsx"),
].join("\n");
const about = read("src/routes/about.tsx");
const chrome = read("src/features/landing/PublicChrome.tsx");
const styles = read("src/features/landing/publicLanding.css");
const editorialStyles = read("src/features/landing/landingEditorial.css");

describe("PLP V3 compositional redesign contract", () => {
  it("removes the prior V2 public silhouette", () => {
    expect(landing).not.toContain("landing-v2");
    expect(landing).not.toContain("landing-hero-grid");
    expect(landing).not.toContain("SectionMarker");
    expect(landing).not.toContain("landing-review-marquee");
    expect(landing).not.toContain("A / Hero");
  });

  it("shares public chrome without redesigning Admin", () => {
    expect(chrome).toContain("PublicNav");
    expect(chrome).toContain("PublicFooter");
    expect(chrome).toContain("/sign-up");
    expect(chrome).not.toContain("/sign-in");
    // Login lives in the shared nav "Apps" entry; the duplicate closing link was removed (2026-11-29).
    expect(read("src/features/landing/publicNav.ts")).toContain(
      '{ label: "Apps", to: "/sign-in" }',
    );
    expect(chrome).toContain("aria-current");
  });

  it("rebuilds About as an editorial narrative with real data and assets", () => {
    for (const marker of [
      "plp-about-opening",
      "plp-about-essay",
      "plp-about-journey",
      "plp-about-facts",
      "plp-about-principles",
    ]) {
      expect(about).toContain(marker);
    }
    expect(about).toContain('usePublicRpc<LandingStats>("plp_public_landing_summary_v1")');
    expect(about).toContain("buildLandingAssetMap(PUBLIC_LANDING_ASSETS)");
    expect(about).not.toContain("convex/");
    expect(about).toContain("PublicNav");
    expect(about).toContain("PublicFooter");
    expect(about).not.toContain("soft-card");
    expect(about).not.toMatch(/Mission|Vision|Values/);
  });

  it("defines the shared visual language with scoped public tokens", () => {
    for (const token of [
      "--plp-public-canvas",
      "--plp-public-surface",
      "--plp-public-ink",
      "--plp-public-muted",
      "--plp-public-navy",
      "--plp-public-accent",
      "--plp-public-container",
      "--plp-public-section-space",
    ]) {
      expect(styles).toContain(token);
    }
    expect(editorialStyles).toContain(".plp-photo-stage");
    expect(editorialStyles).toContain('.portal-track[data-reserved="true"]');
    expect(editorialStyles).toContain('[data-portal-progress="1.0000"]');
    expect(styles).toContain(".plp-hero-team-loop");
    expect(styles).toContain("@media (max-width: 767px)");
    expect(styles).toContain("@media (prefers-reduced-motion: reduce)");
  });
});
