import { describe, expect, it } from "vitest";
import { buildLiveDistributionPreview } from "./landingContentData";

describe("live Supabase landing distribution preview", () => {
  it("keeps aggregate counts and renders only the top 40 safe city rows", () => {
    const cities = Array.from({ length: 41 }, (_, index) => ({
      city: `City ${index}`,
      province: "Province",
      cityId: `city-${index}`,
      count: 41 - index,
      lat: -6,
      lng: 106,
      resolved: true,
      members: [],
    }));
    const live = {
      sourceVersion: "census-v2",
      sourceFingerprint: "census-v2:fixture",
      generatedAt: 20,
      latestSourceUpdatedAt: 19,
      totalMembers: 41,
      totalCities: 41,
      totalProvinces: 1,
      verifiedMemberCount: 41,
      missingLocationCount: 0,
      rawOnlyLocationCount: 0,
      unresolvedLocationCount: 0,
      cities,
      provinces: [{ province: "Province", count: 41 }],
    };

    const preview = buildLiveDistributionPreview(live);
    expect(preview).toMatchObject({ totalMembers: 41, totalCities: 41, totalProvinces: 1 });
    expect(preview.cities).toHaveLength(40);
    expect(preview.cities[0]).toMatchObject({ city: "City 0", count: 41, members: [] });
    expect(preview.cities.at(-1)).toMatchObject({ city: "City 39", count: 2 });
    expect(cities).toHaveLength(41);
  });
});
