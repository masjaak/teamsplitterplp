import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/routes/about.tsx", "utf8");

describe("public About route contract", () => {
  it("uses the shared public shell and editorial section primitives", () => {
    for (const marker of [
      "plp-about-opening",
      "plp-about-essay",
      "plp-about-journey",
      "plp-about-facts",
      "plp-about-principles",
      "PublicNav",
      "PublicFooter",
    ]) {
      expect(source).toContain(marker);
    }
    expect(source).not.toContain("soft-card");
  });

  it("reads public Admin-owned settings and landing assets", () => {
    expect(source).toContain("community.getCommunitySettings");
    expect(source).toContain("landingStats.getLandingStats");
    expect(source).toContain("landingAssets.listPublic");
    expect(source).toContain("community_visual");
  });
});
