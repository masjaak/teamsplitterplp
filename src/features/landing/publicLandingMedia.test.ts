import { describe, expect, it } from "vitest";
import { publicLandingAssetUrl } from "./publicLandingMedia";

describe("public landing media routing", () => {
  it("uses an inline fixture when the offline route smoke denies network access", () => {
    const url = publicLandingAssetUrl("hero_visual", "offline-fixture");
    expect(url).toMatch(/^data:image\/svg\+xml,/);
    expect(url).not.toContain("workers.dev");
  });

  it("keeps production landing media on the allowlisted Cloudflare Worker", () => {
    expect(publicLandingAssetUrl("hero_visual")).toBe(
      "https://plp-public-landing-assets.palevvi-bfg.workers.dev/hero_visual.webp",
    );
  });
});
