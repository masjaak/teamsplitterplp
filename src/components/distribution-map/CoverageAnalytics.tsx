import { Map, Building2, Globe2 } from "lucide-react";
import { CountUp } from "./CountUp";
import type { CommunityMetrics } from "@/services/provinceIntelligence";

// Indonesia has 38 provinces today; use that as the national-reach denominator.
const NATIONAL_PROVINCES = 38;

export function CoverageAnalytics({ metrics }: { metrics: CommunityMetrics }) {
  const reachPct = Math.round((metrics.provinceCount / NATIONAL_PROVINCES) * 100);
  const cards = [
    {
      icon: <Map className="h-4 w-4" />,
      label: "Province Coverage",
      value: metrics.provinceCount,
      sub: `of ${NATIONAL_PROVINCES} provinces`,
    },
    {
      icon: <Building2 className="h-4 w-4" />,
      label: "City Coverage",
      value: metrics.cityCount,
      sub: "cities reached",
    },
    {
      icon: <Globe2 className="h-4 w-4" />,
      label: "National Reach",
      value: `${reachPct}%`,
      sub: `${metrics.provinceCount} provinces across Indonesia`,
      raw: true,
    },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 md:gap-5 sm:grid-cols-3">
      {cards.map((c) => (
        <div key={c.label} className="soft-card">
          <div className="flex items-center gap-2 text-[var(--ink-muted)]">
            {c.icon}
            <span className="text-xs font-semibold tracking-wider uppercase">{c.label}</span>
          </div>
          <p className="mt-3 text-3xl font-semibold tracking-tight text-[var(--ink)]">
            {c.raw ? c.value : <CountUp value={c.value as number} />}
          </p>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">{c.sub}</p>
        </div>
      ))}
    </div>
  );
}
