import type { SnapshotData } from "@/lib/distribution-snapshots";

const isKnown = (p: string) => !!p && p.toLowerCase() !== "unknown";

function totals(d: SnapshotData) {
  const members = d.cities.reduce((s, c) => s + c.count, 0);
  const cities = d.cities.length;
  const provinces = new Set(d.cities.filter((c) => isKnown(c.province)).map((c) => c.province))
    .size;
  return { members, cities, provinces };
}

function provinceMembers(d: SnapshotData): Map<string, number> {
  const m = new Map<string, number>();
  for (const c of d.cities) {
    if (!isKnown(c.province)) continue;
    m.set(c.province, (m.get(c.province) ?? 0) + c.count);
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
  const curP = provinceMembers(current);
  const prevP = provinceMembers(previous);
  const perProvince = new Map<string, number>();
  for (const [prov, n] of curP) perProvince.set(prov, n - (prevP.get(prov) ?? 0));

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
