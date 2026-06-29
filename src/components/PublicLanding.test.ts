import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(
  new URL("../features/landing/LandingPage.tsx", import.meta.url),
  "utf8",
);

describe("PublicLanding content contract", () => {
  it("keeps the public landing focused on PLP editorial sports community value", () => {
    expect(source).toContain("Pak Login Pak");
    expect(source).toContain("Mabar rapi, turnamen jalan.");
    expect(source).toContain("Bapak-bapak tetap solid.");
    expect(source).toContain("komunitas MLBB bapak-bapak");
    expect(source).toContain("Mabar Terjadwal");
    expect(source).toContain("Turnamen Internal");
    expect(source).toContain("Komunitas Anti Toxic");
    expect(source).toContain("SIAP LOGIN BARENG BAPAK-BAPAK?");
  });

  it("keeps public visitor CTAs on existing routes", () => {
    expect(source).toContain('to="/sign-in"');
    expect(source).toContain('to="/jadwal"');
    expect(source).toContain('to="/distribution-map"');
    expect(source).toContain('to: "/turnamen"');
    expect(source).toContain('to: "/history"');
    expect(source).not.toContain('to="/admin"');
  });

  it("renders the required A through H editorial sections in order", () => {
    const sections = [
      "A / Hero",
      "B / Community",
      "C / Mabar & Turnamen",
      "D / Fitur Apps",
      "E / Sebaran Member",
      "F / Community Voice",
      "G / FAQ",
      "H / Contact / CTA",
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
});
