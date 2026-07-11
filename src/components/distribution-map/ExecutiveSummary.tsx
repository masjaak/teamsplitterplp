import { TrendingUp, Crown, Activity } from "lucide-react";
import { CountUp } from "./CountUp";
import type { CommunityMetrics } from "@/services/provinceIntelligence";
import type { GrowthResult } from "@/services/growth";

interface ExecutiveSummaryProps {
  metrics: CommunityMetrics;
  growth: GrowthResult;
  healthScore: number;
}

export function ExecutiveSummary({ metrics, growth, healthScore }: ExecutiveSummaryProps) {
  const strongest = metrics.mostActiveProvince?.province ?? "—";
  const fastest =
    growth.fastestGrowing?.province ?? (growth.hasPrevious ? "—" : "Awaiting history");

  return (
    <section className="soft-card-lg">
      <p className="eyebrow">Community Snapshot</p>
      <p className="mt-4 max-w-3xl text-2xl leading-snug font-semibold tracking-tight text-[var(--ink)] md:text-3xl">
        Community reaches{" "}
        <span className="text-[var(--ink)]">
          <CountUp value={metrics.provinceCount} /> provinces
        </span>{" "}
        and{" "}
        <span>
          <CountUp value={metrics.cityCount} /> cities
        </span>{" "}
        with{" "}
        <span>
          <CountUp value={metrics.totalMembers} /> active members
        </span>
        .
      </p>

      <div className="mt-6 flex flex-wrap gap-x-10 gap-y-4">
        <Item
          icon={<Crown className="h-4 w-4 text-amber-500" />}
          label="Strongest region"
          value={strongest}
        />
        <Item
          icon={<TrendingUp className="h-4 w-4 text-emerald-600" />}
          label="Fastest growing"
          value={fastest}
          sub={growth.fastestGrowing ? `+${growth.fastestGrowing.delta} members` : undefined}
        />
        <Item
          icon={<Activity className="h-4 w-4 text-[var(--ink-muted)]" />}
          label="Coverage"
          value={`${metrics.totalCoverage.toFixed(0)}%`}
        />
        <Item
          icon={<Activity className="h-4 w-4 text-[var(--ink-muted)]" />}
          label="Health score"
          value={`${healthScore} / 100`}
        />
      </div>
    </section>
  );
}

function Item({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div>
      <div className="flex items-center gap-1.5 text-xs text-[var(--ink-muted)]">
        {icon}
        {label}
      </div>
      <p className="mt-1 text-lg font-semibold text-[var(--ink)]">{value}</p>
      {sub && <p className="text-xs text-emerald-600">{sub}</p>}
    </div>
  );
}
