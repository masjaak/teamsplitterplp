import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync(new URL("./PublicLanding.tsx", import.meta.url), "utf8");

describe("PublicLanding content contract", () => {
  it("keeps the public landing focused on PLP onboarding and community value", () => {
    expect(source).toContain("Pak Login Pak");
    expect(source).toContain("KOMUNITAS MLBB BAPAK-BAPAK");
    expect(source).toContain("Room mabar lebih gampang");
    expect(source).toContain("TURNAMEN KOMUNITAS");
    expect(source).toContain("CARA KERJANYA");
    expect(source).toContain("Map Member");
    expect(source).toContain("Mabar rapi. Turnamen jalan.");
  });

  it("keeps public visitor CTAs on existing routes", () => {
    expect(source).toContain('to="/sign-up"');
    expect(source).toContain('to="/sign-in"');
    expect(source).toContain('to="/jadwal"');
    expect(source).toContain('to="/map"');
    expect(source).toContain('to="/turnamen"');
  });

  it("keeps the V3 editorial structure image-led and distinct from the app dashboard", () => {
    expect(source).toContain("plp-hero-editorial");
    expect(source).toContain("plp-hero-media");
    expect(source).toContain("plp-proof-strip");
    expect(source).toContain("plp-experience-section");
    expect(source).toContain("plp-feature-rows");
    expect(source).toContain("plp-tournament-feature");
    expect(source).toContain("plp-community-voice");
    expect(source).toContain("plp-faq-section");
    expect(source).toContain("plp-final-cta");
    expect(source).toContain("@pakloginpak");
    expect(source.indexOf("plp-experience-section")).toBeLessThan(
      source.indexOf("plp-feature-rows"),
    );
    expect(source.indexOf("plp-feature-rows")).toBeLessThan(
      source.indexOf("plp-tournament-feature"),
    );
    expect(source.indexOf("plp-faq-section")).toBeLessThan(source.indexOf("plp-final-cta"));
  });
});
