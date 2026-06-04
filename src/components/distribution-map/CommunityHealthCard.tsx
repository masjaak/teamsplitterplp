import { HeartPulse } from "lucide-react";
import type { HealthScore } from "@/services/communityHealth";

export function CommunityHealthCard({ health }: { health: HealthScore }) {
  const factors = [
    { label: "Coverage", value: health.factors.coverage },
    { label: "Province Diversity", value: health.factors.provinceDiversity },
    { label: "City Diversity", value: health.factors.cityDiversity },
    { label: "Member Distribution", value: health.factors.distribution },
  ];

  return (
    <div className="soft-card">
      <div className="mb-3 flex items-center gap-2 text-[var(--ink-muted)]">
        <HeartPulse className="h-4 w-4" />
        <span className="text-xs font-semibold tracking-wider uppercase">Community Health</span>
      </div>

      <div className="flex items-baseline gap-2">
        <span className="text-4xl font-semibold tracking-tight text-[var(--ink)]">
          {health.score}
        </span>
        <span className="text-sm text-[var(--ink-muted)]">/ 100</span>
      </div>
      <p className="mt-1 text-sm font-medium text-emerald-700">{health.label}</p>

      <div className="mt-4 space-y-2.5">
        {factors.map((f) => (
          <div key={f.label}>
            <div className="mb-1 flex items-center justify-between text-xs">
              <span className="text-[var(--ink-secondary)]">{f.label}</span>
              <span className="text-[var(--ink-muted)]">{f.value}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-black/[0.06]">
              <div
                className="h-full rounded-full bg-[var(--ink)]/80"
                style={{ width: `${Math.min(100, f.value)}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
