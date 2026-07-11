import { ShieldCheck } from "lucide-react";
import type { CityData } from "@/services/locationAggregator";

const isResolved = (province: string) => !!province && province.toLowerCase() !== "unknown";

export function DataQuality({ cities }: { cities: CityData[] }) {
  const total = cities.reduce((s, c) => s + c.count, 0);
  const resolved = cities.filter((c) => isResolved(c.province)).reduce((s, c) => s + c.count, 0);
  const missing = total - resolved;
  const coverage = total ? (resolved / total) * 100 : 0;

  const rows = [
    { label: "Resolved Provinces", value: resolved },
    { label: "Missing Provinces", value: missing },
  ];

  return (
    <div className="soft-card">
      <div className="mb-3 flex items-center gap-2 text-[var(--ink-muted)]">
        <ShieldCheck className="h-4 w-4" />
        <span className="text-xs font-semibold tracking-wider uppercase">Data Quality</span>
      </div>

      <div className="space-y-2">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between text-sm">
            <span className="text-[var(--ink-secondary)]">{r.label}</span>
            <span className="font-semibold text-[var(--ink)]">{r.value.toLocaleString()}</span>
          </div>
        ))}
      </div>

      <div className="mt-4">
        <div className="mb-1 flex items-center justify-between text-sm">
          <span className="text-[var(--ink-secondary)]">Coverage</span>
          <span className="font-semibold text-[var(--ink)]">{coverage.toFixed(1)}%</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-black/[0.06]">
          <div
            className="h-full rounded-full bg-[var(--ink)]/80"
            style={{ width: `${coverage}%` }}
          />
        </div>
      </div>
    </div>
  );
}
