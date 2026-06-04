import type { CityData } from "./locationAggregator";
import type { ProvinceStat } from "./provinceIntelligence";

export interface HealthScore {
  score: number; // 0-100
  label: string;
  factors: {
    coverage: number; // 0-100
    provinceDiversity: number;
    cityDiversity: number;
    distribution: number;
  };
}

// Indonesia has 38 provinces; treat ~20 reached as "fully diverse".
const PROVINCE_TARGET = 20;
const CITY_TARGET = 40;

/**
 * Community Health = weighted blend of:
 *  - coverage: % members successfully geocoded
 *  - province diversity: provinces reached vs target
 *  - city diversity: cities reached vs target
 *  - distribution: how evenly members spread across provinces (1 - HHI)
 */
export function computeHealth(cities: CityData[], stats: ProvinceStat[]): HealthScore {
  const total = cities.reduce((s, c) => s + c.count, 0) || 1;
  const resolved = cities.filter((c) => c.resolved).reduce((s, c) => s + c.count, 0);
  const coverage = (resolved / total) * 100;

  const provinceDiversity = Math.min(1, stats.length / PROVINCE_TARGET) * 100;
  const cityDiversity = Math.min(1, cities.length / CITY_TARGET) * 100;

  // Herfindahl index over province shares; lower concentration = healthier.
  const provinceTotal = stats.reduce((s, p) => s + p.members, 0) || 1;
  const hhi = stats.reduce((s, p) => {
    const share = p.members / provinceTotal;
    return s + share * share;
  }, 0);
  const distribution = (1 - hhi) * 100;

  const score = Math.round(
    coverage * 0.3 + provinceDiversity * 0.25 + cityDiversity * 0.2 + distribution * 0.25,
  );

  const label =
    score >= 80
      ? "Healthy distribution"
      : score >= 60
        ? "Growing distribution"
        : score >= 40
          ? "Concentrated distribution"
          : "Early distribution";

  return {
    score,
    label,
    factors: {
      coverage: Math.round(coverage),
      provinceDiversity: Math.round(provinceDiversity),
      cityDiversity: Math.round(cityDiversity),
      distribution: Math.round(distribution),
    },
  };
}
