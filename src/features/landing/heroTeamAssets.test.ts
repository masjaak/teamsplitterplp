import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { HERO_TEAM_ASSETS, buildHeroTeamPool } from "./heroTeamAssets";

describe("hero team asset pool", () => {
  it("contains the complete local PLP logo inventory", () => {
    expect(HERO_TEAM_ASSETS).toHaveLength(40);
    expect(new Set(HERO_TEAM_ASSETS.map((asset) => asset.image)).size).toBe(40);
    expect(new Set(HERO_TEAM_ASSETS.map((asset) => asset.name.toLowerCase())).size).toBe(40);

    for (const asset of HERO_TEAM_ASSETS) {
      expect(asset.image).toMatch(/^\/team-logos\/optimized\/.*\.webp$/);
      expect(existsSync(resolve("public", asset.image.slice(1)))).toBe(true);
      expect(`${asset.name} ${asset.image}`).not.toMatch(/placeholder|generic|dummy/i);
    }
  });

  it("filters unavailable, blank, duplicate, and placeholder entries", () => {
    const pool = buildHeroTeamPool(
      [
        ...HERO_TEAM_ASSETS,
        { name: "", image: "/team-logos/missing.png" },
        { name: "Duplicate identity", image: HERO_TEAM_ASSETS[0].image },
        { name: "Placeholder team", image: "/team-logos/placeholder.png" },
      ],
      (asset) => existsSync(resolve("public", asset.image.slice(1))),
    );

    expect(pool).toHaveLength(40);
    expect(pool.every((asset) => asset.name && asset.image)).toBe(true);
  });
});
