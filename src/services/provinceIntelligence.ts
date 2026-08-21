import type { CityData } from "./locationAggregator";

const isKnown = (p: string) => !!p && p.toLowerCase() !== "unknown";

export interface ProvinceStat {
  province: string;
  provinceId?: string;
  members: number;
  cityCount: number;
  largestCity: string;
  largestCityCount: number;
  coverage: number; // % of members in geocoded cities
}

/** Per-province intelligence, sorted by member count desc. Excludes Unknown. */
export function buildProvinceStats(cities: CityData[]): ProvinceStat[] {
  const map = new Map<string, CityData[]>();
  for (const c of cities) {
    if (!isKnown(c.province)) continue;
    const key = c.provinceId ?? c.province;
    const arr = map.get(key) ?? [];
    arr.push(c);
    map.set(key, arr);
  }
  const stats: ProvinceStat[] = [];
  for (const [key, list] of map) {
    const province = list[0]?.province ?? key;
    const members = list.reduce((s, c) => s + c.count, 0);
    const resolved = list.filter((c) => c.resolved).reduce((s, c) => s + c.count, 0);
    const top = [...list].sort((a, b) => b.count - a.count)[0];
    stats.push({
      province,
      provinceId: list[0]?.provinceId,
      members,
      cityCount: list.length,
      largestCity: top?.city ?? "—",
      largestCityCount: top?.count ?? 0,
      coverage: members ? (resolved / members) * 100 : 0,
    });
  }
  return stats.sort((a, b) => b.members - a.members);
}

export interface CommunityMetrics {
  totalMembers: number;
  provinceCount: number;
  cityCount: number;
  mostActiveProvince: ProvinceStat | null;
  largestCity: { city: string; province: string; count: number } | null;
  totalCoverage: number; // % members geocoded
  avgMembersPerCity: number;
  mostDistributedRegion: ProvinceStat | null; // province spanning most cities
}

export function communityMetrics(cities: CityData[], stats: ProvinceStat[]): CommunityMetrics {
  const totalMembers = cities.reduce((s, c) => s + c.count, 0);
  const resolved = cities.filter((c) => c.resolved).reduce((s, c) => s + c.count, 0);
  const topCity = [...cities].sort((a, b) => b.count - a.count)[0];
  const mostDistributed = [...stats].sort((a, b) => b.cityCount - a.cityCount)[0] ?? null;
  return {
    totalMembers,
    provinceCount: stats.length,
    cityCount: cities.length,
    mostActiveProvince: stats[0] ?? null,
    largestCity: topCity
      ? { city: topCity.city, province: topCity.province, count: topCity.count }
      : null,
    totalCoverage: totalMembers ? (resolved / totalMembers) * 100 : 0,
    avgMembersPerCity: cities.length ? totalMembers / cities.length : 0,
    mostDistributedRegion: mostDistributed,
  };
}
