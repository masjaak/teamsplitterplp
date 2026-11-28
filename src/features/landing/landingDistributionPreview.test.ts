import { describe, expect, it } from "vitest";
import { buildDistributionPreview } from "./landingContentData";

const city = (name: string, count: number) => ({
  city: name,
  province: "Jawa Barat",
  count,
  lat: -6.9,
  lng: 107.6,
  members: [],
  resolved: true,
});

describe("landing map preview from the canonical live distribution", () => {
  it("renders live city pins sorted by count when no snapshot is active", () => {
    const preview = buildDistributionPreview(null, {
      totalMembers: 5,
      totalClaimed: 0,
      totalCities: 2,
      totalProvinces: 1,
      cities: [city("Bogor", 1), city("Bandung", 4), city("", 3)],
    });
    expect(preview.totalMembers).toBe(5);
    expect(preview.cities.map((c) => c.city)).toEqual(["Bandung", "Bogor"]);
  });

  it("shows no fake counts for an empty distribution", () => {
    const preview = buildDistributionPreview(null, {
      totalMembers: 0,
      totalClaimed: 0,
      totalCities: 0,
      totalProvinces: 0,
      cities: [],
    });
    expect(preview).toEqual({
      totalMembers: null,
      totalCities: null,
      totalProvinces: null,
      cities: [],
    });
  });
});
