import type { SnapshotData } from "@/lib/distribution-snapshots";
import { canonProvince } from "./provinceGeo";

const isKnown = (p: string) => !!p && p.toLowerCase() !== "unknown";

function totals(d: SnapshotData) {
  const canonicalIds = canonicalProvinceIds(d);
  const members = d.cities.reduce((s, c) => s + c.count, 0);
  const cities = d.cities.length;
  const provinces = new Set(
    d.cities
      .filter((c) => isKnown(c.province))
      .map((c) => c.provinceId ?? canonicalIds.get(canonProvince(c.province)) ?? canonProvince(c.province)),
  ).size;
  return { members, cities, provinces };
}

function canonicalProvinceIds(d: SnapshotData): Map<string, string> {
  return new Map(
    d.cities
      .filter((city) => city.provinceId && isKnown(city.province))
      .map((city) => [canonProvince(city.province), city.provinceId!]),
  );
}

function provinceMembers(
  d: SnapshotData,
  canonicalIds: Map<string, string>,
): Map<string, { count: number; name: string }> {
  const m = new Map<string, { count: number; name: string }>();
  for (const c of d.cities) {
    if (!isKnown(c.province)) continue;
    const key = c.provinceId ?? canonicalIds.get(canonProvince(c.province)) ?? canonProvince(c.province);
    const current = m.get(key) ?? { count: 0, name: c.province };
    current.count += c.count;
    m.set(key, current);
  }
  return m;
}

export interface GrowthResult {
  hasPrevious: boolean;
  memberDelta: number;
  cityDelta: number;
  provinceDelta: number;
  /** province -> member delta vs previous (new provinces = full count). */
  perProvince: Map<string, number>;
  fastestGrowing: { province: string; delta: number } | null;
}

export function computeGrowth(current: SnapshotData, previous?: SnapshotData | null): GrowthResult {
  if (!previous) {
    return {
      hasPrevious: false,
      memberDelta: 0,
      cityDelta: 0,
      provinceDelta: 0,
      perProvince: new Map(),
      fastestGrowing: null,
    };
  }
  const c = totals(current);
  const p = totals(previous);
  const canonicalIds = canonicalProvinceIds(current);
  const curP = provinceMembers(current, canonicalIds);
  const prevP = provinceMembers(previous, canonicalIds);
  const perProvince = new Map<string, number>();
  for (const [key, currentProvince] of curP) {
    perProvince.set(currentProvince.name, currentProvince.count - (prevP.get(key)?.count ?? 0));
  }

  let fastestGrowing: { province: string; delta: number } | null = null;
  for (const [province, delta] of perProvince) {
    if (delta > 0 && (!fastestGrowing || delta > fastestGrowing.delta)) {
      fastestGrowing = { province, delta };
    }
  }

  return {
    hasPrevious: true,
    memberDelta: c.members - p.members,
    cityDelta: c.cities - p.cities,
    provinceDelta: c.provinces - p.provinces,
    perProvince,
    fastestGrowing,
  };
}
