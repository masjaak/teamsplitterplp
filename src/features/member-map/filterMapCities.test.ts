import { describe, expect, it } from "vitest";
import type { CityData } from "@/services/locationAggregator";
import { filterMapCities } from "./filterMapCities";

const city = (name: string, province: string, count: number) =>
  ({ city: name, province, count, lat: 0, lng: 0, members: [] }) as unknown as CityData;
const cities = [
  city("Depok", "Jawa Barat", 28),
  city("Bekasi", "Jawa Barat", 59),
  city("Tangerang", "Banten", 25),
];

describe("filterMapCities", () => {
  it("sorts by member count, largest first", () => {
    expect(filterMapCities(cities, "", null).map((c) => c.city)).toEqual([
      "Bekasi",
      "Depok",
      "Tangerang",
    ]);
  });
  it("filters by province and case-insensitive city search", () => {
    expect(filterMapCities(cities, "", "Banten").map((c) => c.city)).toEqual(["Tangerang"]);
    expect(filterMapCities(cities, "  dep ", null).map((c) => c.city)).toEqual(["Depok"]);
    expect(filterMapCities(cities, "dep", "Banten")).toEqual([]);
  });
});
