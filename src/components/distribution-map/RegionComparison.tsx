import { useMemo, useState } from "react";
import { GitCompare } from "lucide-react";
import type { ProvinceStat } from "@/services/provinceIntelligence";

interface RegionComparisonProps {
  stats: ProvinceStat[];
  growthByProvince: Map<string, number>;
  hasPrevious: boolean;
}

export function RegionComparison({ stats, growthByProvince, hasPrevious }: RegionComparisonProps) {
  const names = useMemo(() => stats.map((s) => s.province), [stats]);
  const [a, setA] = useState(names[0] ?? "");
  const [b, setB] = useState(names[1] ?? "");

  const statA = stats.find((s) => s.province === a) ?? null;
  const statB = stats.find((s) => s.province === b) ?? null;

  const rows: { label: string; a: string; b: string }[] = [
    { label: "Members", a: `${statA?.members ?? 0}`, b: `${statB?.members ?? 0}` },
    { label: "Cities", a: `${statA?.cityCount ?? 0}`, b: `${statB?.cityCount ?? 0}` },
    {
      label: "Coverage",
      a: `${(statA?.coverage ?? 0).toFixed(0)}%`,
      b: `${(statB?.coverage ?? 0).toFixed(0)}%`,
    },
    {
      label: "Growth",
      a: hasPrevious ? fmtDelta(growthByProvince.get(a)) : "—",
      b: hasPrevious ? fmtDelta(growthByProvince.get(b)) : "—",
    },
  ];

  const sel =
    "soft-select rounded-[10px] border border-[var(--line-strong)] bg-[var(--surface)] px-2 py-1.5 text-sm text-[var(--ink)] focus:border-[var(--action)] focus:outline-none";

  return (
    <div className="soft-card">
      <div className="mb-3 flex items-center gap-2 text-[var(--ink-muted)]">
        <GitCompare className="h-4 w-4" />
        <span className="text-xs font-semibold tracking-wider uppercase">Region Comparison</span>
      </div>

      <div className="flex items-center gap-2">
        <select value={a} onChange={(e) => setA(e.target.value)} className={`${sel} flex-1`}>
          {names.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
        <span className="text-xs text-[var(--ink-muted)]">vs</span>
        <select value={b} onChange={(e) => setB(e.target.value)} className={`${sel} flex-1`}>
          {names.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </div>

      <table className="mt-4 w-full text-sm">
        <tbody>
          {rows.map((r) => (
            <tr key={r.label} className="border-b border-[var(--line)] last:border-0">
              <td className="py-2 text-right font-semibold text-[var(--ink)]">{r.a}</td>
              <td className="py-2 text-center text-xs text-[var(--ink-muted)]">{r.label}</td>
              <td className="py-2 text-left font-semibold text-[var(--ink)]">{r.b}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function fmtDelta(d: number | undefined): string {
  if (d === undefined) return "—";
  return d > 0 ? `+${d}` : `${d}`;
}
