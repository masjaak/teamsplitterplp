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

describe("PublicLanding content contract", () => {
  it("keeps the public landing focused on PLP editorial sports community value", () => {
    expect(source).toContain("Pak Login Pak");
    expect(source).toContain("MABAR RAPI, TURNAMEN JALAN.");
    expect(source).toContain("BAPAK-BAPAK TETAP SOLID.");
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

  it("renders the required A through I editorial sections in order", () => {
    const sections = [
      "A / Hero",
      "B / Upcoming Event",
      "C / Community",
      "D / Mabar & Turnamen",
      "E / Fitur Apps",
      "F / Sebaran Member",
      "G / Community Voice",
      "H / FAQ",
      "I / Contact / CTA",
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

  it("previews the real public distribution snapshot instead of fake map pins", () => {
    expect(source).toContain("distributionSnapshots.getActive");
    expect(source).toContain("rowToSnapshot");
    expect(source).toContain("landing-map-city-list");
    expect(source).not.toContain("landing-map-route");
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
    expect(styles).toContain("--landing-hero-title: clamp(2rem, 3.35vw, 3.1rem);");
    expect(styles).toContain("--landing-section-title: clamp(1.4rem, 2.05vw, 2rem);");
    expect(styles).toContain("--landing-card-title: clamp(0.94rem, 1vw, 1.04rem);");
    expect(styles).toContain("white-space: nowrap;");
    expect(styles).toContain("border-radius: 16px;");
    expect(styles).not.toContain("font-size: clamp(2.25rem, 5.2vw, 5rem);");
    expect(styles).not.toContain("font-size: clamp(3rem, 6.7vw, 5.85rem);");
    expect(styles).not.toContain("font-size: clamp(2.35rem, 4.9vw, 4.6rem);");
    expect(styles).not.toContain("font-size: clamp(1.85rem, 3.3vw, 3.1rem);");
  });

  it("uses production-safe PLP community social preview metadata", () => {
    expect(homeRoute).toContain("Pak Login Pak — Komunitas Mobile Legends Bapak-Bapak Indonesia");
    expect(homeRoute).toContain(
      "Pak Login Pak adalah komunitas Mobile Legends untuk bapak-bapak yang ingin mabar rapi, ikut turnamen komunitas, cari teman push rank malam, dan menikmati esports dengan suasana dewasa, santai, tapi tetap kompetitif.",
    );
    expect(homeRoute).toContain("https://www.pakloginpak.web.id/og-image.png");
    expect(homeRoute).toContain("summary_large_image");
  });
});
