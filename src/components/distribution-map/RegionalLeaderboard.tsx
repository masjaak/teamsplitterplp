import { Trophy, ArrowUp, ArrowDown, Minus } from "lucide-react";
import type { ProvinceStat } from "@/services/provinceIntelligence";

interface RegionalLeaderboardProps {
  stats: ProvinceStat[];
  growthByProvince: Map<string, number>;
  hasPrevious: boolean;
  onSelectProvince?: (province: string) => void;
}

function GrowthBadge({ delta, hasPrevious }: { delta: number | undefined; hasPrevious: boolean }) {
  if (!hasPrevious || delta === undefined) {
    return <span className="text-xs text-[var(--ink-muted)]">—</span>;
  }
  if (delta > 0)
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-medium text-emerald-600">
        <ArrowUp className="h-3 w-3" />+{delta}
      </span>
    );
  if (delta < 0)
    return (
      <span className="inline-flex items-center gap-0.5 text-xs font-medium text-red-600">
        <ArrowDown className="h-3 w-3" />
        {delta}
      </span>
    );
  return (
    <span className="inline-flex items-center gap-0.5 text-xs text-[var(--ink-muted)]">
      <Minus className="h-3 w-3" />0
    </span>
  );
}

export function RegionalLeaderboard({
  stats,
  growthByProvince,
  hasPrevious,
  onSelectProvince,
}: RegionalLeaderboardProps) {
  const top = stats.slice(0, 5);
  return (
    <div className="soft-card">
      <div className="mb-3 flex items-center gap-2 text-[var(--ink-muted)]">
        <Trophy className="h-4 w-4" />
        <span className="text-xs font-semibold tracking-wider uppercase">Regional Leaderboard</span>
      </div>
      <div className="overflow-hidden">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-[var(--line)] text-xs text-[var(--ink-muted)]">
              <th className="py-2 font-medium">#</th>
              <th className="py-2 font-medium">Province</th>
              <th className="py-2 text-right font-medium">Members</th>
              <th className="py-2 text-right font-medium">Cities</th>
              <th className="py-2 text-right font-medium">Growth</th>
            </tr>
          </thead>
          <tbody>
            {top.map((p, i) => (
              <tr
                key={p.province}
                onClick={() => onSelectProvince?.(p.province)}
                className="cursor-pointer border-b border-[var(--line)] transition-colors hover:bg-[var(--surface-frame)]"
              >
                <td className="py-2.5 font-semibold text-[var(--ink-muted)]">{i + 1}</td>
                <td className="py-2.5 font-medium text-[var(--ink)]">{p.province}</td>
                <td className="py-2.5 text-right font-semibold text-[var(--ink)]">{p.members}</td>
                <td className="py-2.5 text-right text-[var(--ink-secondary)]">{p.cityCount}</td>
                <td className="py-2.5 text-right">
                  <GrowthBadge delta={growthByProvince.get(p.province)} hasPrevious={hasPrevious} />
                </td>
              </tr>
            ))}
            {top.length === 0 && (
              <tr>
                <td colSpan={5} className="py-6 text-center text-sm text-[var(--ink-muted)]">
                  No region data.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
