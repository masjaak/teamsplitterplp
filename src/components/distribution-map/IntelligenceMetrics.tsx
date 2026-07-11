import { Crown, MapPin, Activity, Layers, Network } from "lucide-react";
import type { CommunityMetrics } from "@/services/provinceIntelligence";

export function IntelligenceMetrics({ metrics }: { metrics: CommunityMetrics }) {
  const items = [
    {
      icon: <Crown className="h-4 w-4" />,
      label: "Most Active Province",
      value: metrics.mostActiveProvince?.province ?? "—",
      sub: metrics.mostActiveProvince ? `${metrics.mostActiveProvince.members} members` : "",
    },
    {
      icon: <MapPin className="h-4 w-4" />,
      label: "Largest City",
      value: metrics.largestCity?.city ?? "—",
      sub: metrics.largestCity ? `${metrics.largestCity.count} members` : "",
      cap: true,
    },
    {
      icon: <Activity className="h-4 w-4" />,
      label: "Total Coverage",
      value: `${metrics.totalCoverage.toFixed(0)}%`,
      sub: "members geolocated",
    },
    {
      icon: <Layers className="h-4 w-4" />,
      label: "Avg Members / City",
      value: metrics.avgMembersPerCity.toFixed(1),
      sub: "across all cities",
    },
    {
      icon: <Network className="h-4 w-4" />,
      label: "Most Distributed Region",
      value: metrics.mostDistributedRegion?.province ?? "—",
      sub: metrics.mostDistributedRegion ? `${metrics.mostDistributedRegion.cityCount} cities` : "",
    },
  ];

  return (
    <section>
      <h2 className="hero-display-md">Community Insights</h2>
      <div className="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 md:gap-5">
        {items.map((it) => (
          <div key={it.label} className="soft-card">
            <div className="flex items-center gap-2 text-[var(--ink-muted)]">
              {it.icon}
              <span className="text-xs font-semibold tracking-wider uppercase">{it.label}</span>
            </div>
            <p
              className={
                "mt-2 truncate text-xl font-semibold text-[var(--ink)] " +
                (it.cap ? "capitalize" : "")
              }
            >
              {it.value}
            </p>
            {it.sub && <p className="text-sm text-[var(--ink-secondary)]">{it.sub}</p>}
          </div>
        ))}
      </div>
    </section>
  );
}
