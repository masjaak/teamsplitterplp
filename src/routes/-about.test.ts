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

  it("reads the landing's sanitized public stats and allowlisted assets without Convex", () => {
    expect(source).toContain('usePublicRpc<LandingStats>("plp_public_landing_summary_v1")');
    expect(source).toContain("PUBLIC_LANDING_ASSETS");
    expect(source).toContain("community_visual");
    expect(source).not.toContain("convex/");
  });
});
