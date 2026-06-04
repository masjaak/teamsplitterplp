import type { MemberRow } from "./excelParser";
import type { CityData } from "./locationAggregator";

export interface QualityReport {
  total: number;
  resolvedProvinces: number;
  unknownProvinces: number;
  coverage: number; // %
  duplicateMembers: number;
  duplicateCities: number;
  invalidRecords: number;
}

const known = (p: string) => !!p && p.toLowerCase() !== "unknown";

/**
 * Computes a data-quality report from resolved member rows and their
 * aggregated (and geocoded) cities.
 * - resolved/unknown/coverage: by member count, based on province resolution.
 * - duplicateMembers: extra rows with identical name+city+province.
 * - duplicateCities: city names that appear under more than one province.
 * - invalidRecords: members in cities that could not be placed on the map.
 */
export function computeQuality(members: MemberRow[], cities: CityData[]): QualityReport {
  const total = members.length;
  const resolvedProvinces = cities
    .filter((c) => known(c.province))
    .reduce((s, c) => s + c.count, 0);
  const unknownProvinces = total - resolvedProvinces;
  const coverage = total ? (resolvedProvinces / total) * 100 : 0;

  const seen = new Set<string>();
  let duplicateMembers = 0;
  const cityProvinces = new Map<string, Set<string>>();
  for (const m of members) {
    const key = `${m.name}|${m.city}|${m.province}`.toLowerCase();
    if (seen.has(key)) duplicateMembers++;
    else seen.add(key);
    const ck = m.city.toLowerCase().trim();
    if (!cityProvinces.has(ck)) cityProvinces.set(ck, new Set());
    cityProvinces.get(ck)!.add(m.province);
  }
  let duplicateCities = 0;
  for (const provs of cityProvinces.values()) if (provs.size > 1) duplicateCities++;

  const invalidRecords = cities.filter((c) => !c.resolved).reduce((s, c) => s + c.count, 0);

  return {
    total,
    resolvedProvinces,
    unknownProvinces,
    coverage,
    duplicateMembers,
    duplicateCities,
    invalidRecords,
  };
}
