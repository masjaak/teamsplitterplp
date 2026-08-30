import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(path, "utf8");
const source = read("src/features/landing/LandingPage.tsx");
const navSource = read("src/features/landing/publicNav.ts");
const styles = read("src/styles.css");
const homeRoute = read("src/routes/index.tsx");
const memberHomeSource = read("src/components/HomeTab.tsx");
const publicUpcomingSource = read("src/features/upcoming-events/UpcomingEventCarousel.tsx");

describe("PublicLanding V3 product contract", () => {
  it("uses one composed hero environment with real PLP team objects", () => {
    expect(source).toContain('data-landing-v3-structure="true"');
    expect(source).toContain("plp-hero-environment");
    expect(source).toContain("plp-floating-team");
    expect(source).toContain("/team-logos/Rapat Dadakan.png");
    expect(source).toContain("/team-logos/Nonton Bola GAnk.png");
    expect(source).toContain("/team-logos/KPR Maniac.png");
    expect(source).toContain("/team-logos/Bangun Pagi Winstreak.png");
    expect(source).not.toContain("landing-v2");
    expect(source).not.toContain("landing-hero-grid");
    expect(source).not.toContain("landing-stat-strip");
  });

  it("keeps PLP content voice and real public visitor routes", () => {
    for (const copy of [
      "Pak Login Pak",
      "komunitas MLBB bapak-bapak",
      "Mabar",
      "Turnamen",
      "SIAP LOGIN BARENG PLP?",
    ]) {
      expect(source).toContain(copy);
    }

    for (const route of [
      'to="/sign-in"',
      'to="/sign-up"',
      'to="/jadwal"',
      'to="/distribution-map"',
      'to="/turnamen"',
      'to="/merch"',
    ]) {
      expect(source).toContain(route);
    }
    expect(navSource).toContain('to: "/"');
    expect(navSource).toContain('to: "/about"');
    expect(navSource).toContain('to: "/history"');
    expect(navSource).not.toContain('to: "/upcoming-event"');
    expect(source).not.toContain('to="/admin"');
  });

  it("keeps Admin-owned public data connected to the redesigned sections", () => {
    for (const query of [
      "community.getCommunitySettings",
      "distributionSnapshots.getActive",
      "memberDirectory.getMemberDistributionFromDatabase",
      "publicContent.publicTournamentList",
      "publicReviews.listApproved",
      "landingAssets.listPublic",
      "landingAssets.listUpcomingEventPublic",
      "landingStats.getLandingStats",
      "useFeaturedMerchProduct",
      "useLandingShowcase",
    ]) {
      expect(source).toContain(query);
    }
    expect(source).toContain("slides={safeUpcomingEventSlides}");
    expect(source).toContain("<LandingDistributionMap");
    expect(source).toContain("<MerchQuickViewModal");
    expect(memberHomeSource).toContain("landingAssets.listUpcomingEventPublic");
    expect(memberHomeSource).toContain('data-home-upcoming-card="memberHome"');
    expect(publicUpcomingSource).toContain("upcoming-carousel-overlay");
    expect(source).not.toContain("UPCOMING_EVENT_ITEMS");
    expect(source).not.toContain("fallbackReviews");
  });

  it("gives each major public section its own compositional role", () => {
    for (const marker of [
      "plp-community-collage",
      "plp-services-stage",
      "plp-map-stage",
      "plp-apps-matrix",
      "plp-event-stage",
      "plp-merch-stage",
      "plp-reviews-stage",
      "plp-public-faq",
      "plp-public-cta",
    ]) {
      expect(source).toContain(marker);
    }
    expect(source).not.toContain("LANDING_SECTION_ORDER");
    expect(source).not.toContain("SectionMarker");
    expect(source).not.toContain("landing-v2-module-index");
    expect(source).not.toContain("landing-review-marquee");
    expect(source.toLowerCase()).not.toContain("pricing");
  });

  it("keeps the live map truthful and avoids fake pin data", () => {
    expect(source).toContain("rowToSnapshot");
    expect(source).toContain("members: []");
    expect(source).toContain("Provinsi Terpantau");
    expect(source).toContain("Kota Terpantau");
    expect(source).toContain("Member Terdata");
    expect(source).not.toContain("pin-one");
    expect(source).not.toContain("pin-two");
    expect(source).not.toContain("pin-three");
    expect(source).not.toContain("pin-four");
  });

  it("keeps stable PLP social metadata", () => {
    expect(homeRoute).toContain("Pak Login Pak — Komunitas Mobile Legends Bapak-Bapak Indonesia");
    expect(homeRoute).toContain("https://pakloginpak.web.id/og-image.png");
    expect(homeRoute).toContain("summary_large_image");
  });

  it("scopes the new public type and motion system", () => {
    expect(styles).toContain("--plp-public-canvas");
    expect(styles).toContain("--plp-public-navy");
    expect(styles).toContain("--plp-public-accent");
    expect(styles).toContain("font-weight: 400;");
    expect(styles).toContain("@media (prefers-reduced-motion: reduce)");
    expect(styles).toContain(".plp-public");
  });
});
