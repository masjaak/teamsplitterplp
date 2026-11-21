import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const source = readFileSync("src/routes/about.tsx", "utf8");
const dataSource = readFileSync("src/features/landing/useAboutPublicData.ts", "utf8");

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
    expect(source).toContain("useAboutPublicData");
    expect(dataSource).toContain("community.getCommunitySettings");
    expect(dataSource).toContain("landingStats.getLandingStats");
    expect(dataSource).toContain("landingAssets.listPublic");
    expect(dataSource).toContain("getSupabaseDevPublicLandingAssets");
    expect(source).toContain("community_visual");
  });

  it("uses public Supabase staging stats without calling failed Convex reads", () => {
    expect(dataSource).toContain("useSupabaseDevPublicLandingStats");
    expect(dataSource).toContain("getSupabaseDevPublicLandingStats");
    expect(dataSource).toContain("subscribeToSupabaseDevPublicLandingStats");
    expect(dataSource).toContain('stagingSupabase ? "skip" : {}');
    expect(dataSource).toMatch(
      /api\.landingAssets\.listPublic,\s*skipConvexAssets \? "skip" : \{\}/,
    );
    expect(dataSource).toContain(
      "const skipConvexAssets = stagingSupabase || landingAssetsFromSupabase",
    );
    expect(dataSource).toMatch(
      /const assets = landingAssetsFromSupabase\s*\? supabaseAssets\?\.assets\s*:\s*stagingSupabase\s*\? undefined\s*:\s*convexAssets/,
    );
    expect(dataSource).toContain(
      "loading: assets === undefined && !stagingSupabase && !landingAssetsFromSupabase",
    );
    expect(source).toContain("metric(stats?.signedInMembersCount)");
  });
});
