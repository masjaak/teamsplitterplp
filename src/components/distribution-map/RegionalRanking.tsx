import { Trophy } from "lucide-react";
import type { ProvinceData } from "@/services/provinceAggregator";

interface RegionalRankingProps {
  provinces: ProvinceData[];
  onSelectRegion: (province: string) => void;
}

export function RegionalRanking({ provinces, onSelectRegion }: RegionalRankingProps) {
  const top = provinces.slice(0, 5);
  const max = top[0]?.count ?? 1;

  return (
    <div className="soft-card">
      <div className="mb-3 flex items-center gap-2 text-[var(--ink-muted)]">
        <Trophy className="h-4 w-4" />
        <span className="text-xs font-semibold tracking-wider uppercase">Top Regions</span>
      </div>
      <ol className="space-y-1">
        {top.map((p, i) => (
          <li key={p.province}>
            <button
              onClick={() => onSelectRegion(p.province)}
              className="flex w-full items-center gap-3 rounded-[12px] px-2 py-1.5 text-left transition-colors hover:bg-[var(--surface-frame)]"
            >
              <span className="w-5 text-sm font-semibold text-[var(--ink-muted)]">#{i + 1}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold text-[var(--ink)]">
                  {p.province}
                </span>
                <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-black/[0.06]">
                  <span
                    className="block h-full rounded-full bg-[var(--ink)]/80"
                    style={{ width: `${(p.count / max) * 100}%` }}
                  />
                </span>
              </span>
              <span className="text-sm font-semibold text-[var(--ink-secondary)]">{p.count}</span>
            </button>
          </li>
        ))}
        {top.length === 0 && <li className="text-sm text-[var(--ink-muted)]">No region data.</li>}
      </ol>
    </div>
  );
}
