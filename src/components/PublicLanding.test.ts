import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  new URL("../features/landing/LandingPage.tsx", import.meta.url),
  "utf8",
);
const navSource = readFileSync(
  new URL("../features/landing/publicNav.ts", import.meta.url),
  "utf8",
);
const styles = readFileSync(new URL("../styles.css", import.meta.url), "utf8");
const homeRoute = readFileSync(new URL("../routes/index.tsx", import.meta.url), "utf8");
const memberHomeSource = readFileSync(new URL("./HomeTab.tsx", import.meta.url), "utf8");
const publicUpcomingSource = readFileSync(
  new URL("../features/upcoming-events/UpcomingEventCarousel.tsx", import.meta.url),
  "utf8",
);

describe("PublicLanding content contract", () => {
  it("keeps the public landing focused on PLP editorial sports community value", () => {
    expect(source).toContain("Pak Login Pak");
    expect(source).toContain("MABAR RAPI,");
    expect(source).toContain("TURNAMEN JALAN.");
    expect(source).toContain("BAPAK-BAPAK");
    expect(source).toContain("TETAP SOLID.");
    expect(source).toContain("komunitas MLBB bapak-bapak");
    expect(source).toContain("Mabar Terjadwal");
    expect(source).toContain("Turnamen Internal");
    expect(source).toContain("Komunitas Anti Toxic");
    expect(source).toContain("SIAP LOGIN BARENG PLP?");
  });

  it("keeps public visitor CTAs on existing routes", () => {
    expect(source).toContain('to="/sign-in"');
    expect(source).toContain('to="/jadwal"');
    expect(source).toContain('to="/distribution-map"');
    expect(source).toContain('to: "/turnamen"');
    expect(navSource).toContain('to: "/history"');
    expect(navSource).not.toContain('to: "/upcoming-event"');
    expect(navSource).not.toContain('label: "Upcoming Event"');
    expect(source).not.toContain('to="/admin"');
  });

  it("reads the public Upcoming Event carousel from the dynamic slide query", () => {
    expect(source).toContain("landingAssets.listUpcomingEventPublic");
    expect(memberHomeSource).toContain("landingAssets.listUpcomingEventPublic");
    expect(memberHomeSource).not.toContain("settings?.upcomingEvents");
    expect(source).toContain("safeUpcomingEventSlides.length > 0");
    expect(source).toContain("slides={safeUpcomingEventSlides}");
    expect(source).not.toContain("UPCOMING_EVENT_ITEMS");
  });

  it("keeps the approved public overlay separate from the member-home card presentation", () => {
    expect(publicUpcomingSource).toContain("upcoming-carousel-overlay");
    expect(publicUpcomingSource).toContain("upcoming-carousel-copy");
    expect(publicUpcomingSource).toContain("upcoming-liquid-pill");
    expect(publicUpcomingSource).not.toContain("data-home-event-title-row");
    expect(memberHomeSource).toContain('data-home-upcoming-card="memberHome"');
    expect(memberHomeSource).toContain("data-home-event-title-row");
    expect(memberHomeSource).not.toContain('data-home-slide-copy="event"');
    expect(memberHomeSource).not.toContain("upcoming-liquid-pill");
  });

  it("renders the required A through J editorial sections in order", () => {
    const sections = [
      "A / Hero",
      "B / Upcoming Event",
      "C / Merch",
      "D / Community",
      "E / Mabar & Turnamen",
      "F / Fitur Apps",
      "G / Sebaran Member",
      "H / Community Voice",
      "I / FAQ",
      "J / Contact / CTA",
    ];

    const orderStart = source.indexOf("LANDING_SECTION_ORDER");
    expect(orderStart).toBeGreaterThan(-1);

    let cursor = orderStart;
    for (const section of sections) {
      const nextIndex = source.indexOf(section, cursor);
      expect(nextIndex).toBeGreaterThanOrEqual(cursor);
      cursor = nextIndex + section.length;
    }
  });

  it("keeps the landing image-led, section-marked, and socially connected", () => {
    expect(source).toContain("landing-shell");
    expect(source).toContain("landing-hero");
    expect(source).toContain("/images/plp-hero-app.png");
    expect(source).toContain("landing-hero-bg");
    expect(source).toContain("landing-hero-panel");
    expect(source).toContain("landing-editorial-poster");
    expect(source).toContain("landing-image-slot");
    expect(source).toContain("landing-dotted");
    expect(source).toContain("landing-faq-row");
    expect(source).toContain("PAKLOGINPAK");
    expect(source).toContain("@pakloginpak");
    expect(source).toContain("Instagram");
    expect(source).toContain("TikTok");
    expect(source).toContain("YouTube");
    expect(source).toContain("Threads");
    expect(source).toContain("Discord");
  });

  it("keeps only one primary app CTA inside the hero area", () => {
    const heroStart = source.indexOf("function Hero");
    const heroEnd = source.indexOf("function SectionShell", heroStart);
    const heroSource = source.slice(heroStart, heroEnd);

    expect(heroSource).toContain("Masuk PLP Apps");
    expect(heroSource.match(/Masuk PLP Apps/g)).toHaveLength(1);
    expect(heroSource).not.toContain("landing-nav-cta");
  });

  it("previews the real public distribution snapshot instead of fake map pins", () => {
    expect(source).toContain("distributionSnapshots.getActive");
    expect(source).toContain("rowToSnapshot");
    expect(source).toContain("@/components/distribution-map/DistributionMap");
    expect(source).toContain("<LandingDistributionMap");
    expect(source).toContain("landing-map-visual-frame");
    expect(source).toContain("Provinsi Terpantau");
    expect(source).toContain("Kota Terpantau");
    expect(source).toContain("Member Terdata");
    expect(source).not.toContain("landing-map-route");
    expect(source).not.toContain("landing-map-city-list");
    expect(source).not.toContain("pin-one");
    expect(source).not.toContain("pin-two");
    expect(source).not.toContain("pin-three");
    expect(source).not.toContain("pin-four");
  });

  it("uses shorter readable landing headlines instead of poster-length section copy", () => {
    const polishedHeadlines = [
      "TEMPAT MABAR YANG SANTAI, RAPI, DAN SOLID.",
      "MABAR, SPARRING, DAN TURNAMEN TERTATA.",
      "SISTEM KOMUNITAS YANG TERASA RAPI.",
      "SEBARAN MEMBER, TANPA BUKA DATA PRIBADI.",
      "SERIUS SAAT MATCH, HANGAT SETELAH GAME.",
      "YANG SERING DITANYA SEBELUM LOGIN.",
      "SIAP LOGIN BARENG PLP?",
    ];

    for (const headline of polishedHeadlines) {
      expect(source).toContain(headline);
    }

    expect(source).not.toContain("Sistem komunitas yang terasa seperti clubhouse digital.");
    expect(source).not.toContain("SIAP LOGIN BARENG BAPAK-BAPAK?");
  });

  it("keeps landing typography and cards in a controlled web scale", () => {
    expect(styles).toContain("--landing-hero-title: clamp(4rem, 5vw, 4.5rem);");
    expect(styles).toContain("--landing-section-title: clamp(2.5rem, 3.45vw, 3.25rem);");
    expect(styles).toContain("letter-spacing: -0.035em;");
    expect(styles).toContain("overflow-wrap: anywhere;");
    expect(styles).toContain("border-radius: 22px;");
    expect(styles).not.toContain("font-size: clamp(1.85rem, 3.3vw, 3.1rem);");
  });

  it("uses production-safe PLP community social preview metadata", () => {
    expect(homeRoute).toContain("Pak Login Pak — Komunitas Mobile Legends Bapak-Bapak Indonesia");
    expect(homeRoute).toContain(
      "Pak Login Pak adalah komunitas Mobile Legends untuk bapak-bapak yang ingin mabar rapi, ikut turnamen komunitas, cari teman push rank malam, dan menikmati esports dengan suasana dewasa, santai, tapi tetap kompetitif.",
    );
    expect(homeRoute).toContain("https://pakloginpak.web.id/og-image.png");
    expect(homeRoute).toContain("summary_large_image");
  });

  it("uses the real public distribution map visual instead of aggregate city rows", () => {
    expect(source).toContain("@/components/distribution-map/DistributionMap");
    expect(source).toContain("<LandingDistributionMap");
    expect(source).toContain('className="landing-map-visual-frame"');
    expect(source).toContain("members: []");
    expect(source).not.toContain('className="landing-map-city-row"');
  });

  it("keeps comfortable CTA and map frame spacing", () => {
    expect(styles).toContain(".landing-button {\n  display: inline-flex;");
    expect(styles).toContain("max-width: 100%;");
    expect(styles).toContain(".landing-map-actions {\n  margin-top: 32px;");
    expect(styles).toContain("margin-top: 56px;");
    expect(styles).toContain("padding: 32px;");
    expect(styles).toContain("height: clamp(420px, 34vw, 480px);");
    expect(styles).toContain(".landing-map-stats");
  });
});
