import { rowToSnapshot, type SnapshotRow } from "@/lib/distribution-snapshots";
import type { CityData } from "@/services/locationAggregator";
import type { Distribution, DistributionPreview } from "./landingTypes";

export function buildDistributionPreview(
  row: SnapshotRow | null | undefined,
  dist: Distribution | undefined,
): DistributionPreview {
  if (row) {
    try {
      const snapshot = rowToSnapshot(row);
      const cities = [...snapshot.data.cities]
        .filter(
          (city) =>
            city.city && city.count > 0 && Number.isFinite(city.lat) && Number.isFinite(city.lng),
        )
        .sort((a, b) => b.count - a.count)
        .slice(0, 40)
        .map((city) => ({
          ...city,
          city: city.city,
          province: city.province || "Indonesia",
          count: city.count,
          members: [],
        }));
      return {
        totalMembers: snapshot.totalMembers || null,
        totalCities: snapshot.totalCities || null,
        totalProvinces: snapshot.totalProvinces || null,
        cities,
      };
    } catch {
      // Bad legacy snapshot JSON should not crash the public homepage.
    }
  }
  return {
    totalMembers: dist && dist.totalMembers > 0 ? dist.totalMembers : null,
    totalCities: dist && dist.totalCities > 0 ? dist.totalCities : null,
    totalProvinces: dist && dist.totalProvinces > 0 ? dist.totalProvinces : null,
    cities: [],
  };
}
