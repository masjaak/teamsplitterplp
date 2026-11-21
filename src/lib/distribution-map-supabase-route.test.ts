import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const route = readFileSync("src/routes/distribution-map.tsx", "utf8");
const drawer = readFileSync("src/components/distribution-map/RegionDrawer.tsx", "utf8");
const mapData = readFileSync("src/lib/plp-supabase-public-distribution.ts", "utf8");

describe("Supabase staging distribution map route wiring", () => {
  it("keeps the Supabase live map behind its explicit staging flag", () => {
    expect(route).toContain("useSupabaseDevPublicDistributionMapData()");
    expect(mapData).toContain("isSupabaseDevPublicDistributionMapEnabled(env)");
    expect(mapData).toContain('enabled ? "skip" : {}');
    expect(mapData).toContain("fetchSupabaseDevPublicDistributionMap(env)");
    expect(mapData).toContain("subscribeToSupabaseDevPublicDistributionMap(env");
  });

  it("uses the live city endpoint for detail and preserves the Convex fallback", () => {
    expect(drawer).toContain("fetchSupabaseDevPublicDistributionCity(supabaseEnv");
    expect(drawer).toContain("supabaseMapEnabled && !!cityKey");
    expect(drawer).toContain("api.distributionSnapshots.getCityMembers");
  });

  it("does not use a saved active distribution snapshot as the live map", () => {
    expect(mapData).toContain("anyApi.memberDirectory.getLiveMemberDistribution");
    expect(mapData).not.toContain("anyApi.distributionSnapshots.getActive");
    expect(mapData).toContain('row.status !== "active"');
  });
});
