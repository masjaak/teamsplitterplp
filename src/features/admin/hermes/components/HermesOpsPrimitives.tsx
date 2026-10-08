import { AlertTriangle, CheckCircle2, Clock3, RadioTower, XCircle } from "lucide-react";
import type { ReactNode } from "react";

export function MetricTile({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-3 py-2.5">
      <p className="text-xs text-[var(--ink-muted)]">{label}</p>
      <p className="mt-1 text-lg font-bold text-[var(--ink)]">{value}</p>
    </div>
  );
}

export function HealthGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3">
      <p className="mb-2 text-xs font-bold tracking-wide text-[var(--ink-muted)] uppercase">
        {title}
      </p>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

export function HealthRow({
  label,
  value,
}: {
  label: string;
  value: boolean | string | null | undefined;
}) {
  const text =
    value === true
      ? "Connected"
      : value === false
        ? "Unavailable"
        : typeof value === "string"
          ? value
          : "Unknown";
  const healthy = value === true || ["Active", "Connected", "Registered", "Healthy"].includes(text);
  const warning =
    value === false || ["Disabled", "Degraded", "Error", "Unavailable"].includes(text);
  const Icon = healthy
    ? CheckCircle2
    : warning
      ? text === "Error" || text === "Unavailable"
        ? XCircle
        : AlertTriangle
      : Clock3;
  const tone = healthy
    ? "text-emerald-700"
    : warning
      ? "text-amber-700"
      : "text-[var(--ink-secondary)]";
  return (
    <div className="flex items-center justify-between gap-3 text-sm">
      <span className="min-w-0 text-[var(--ink-muted)]">{label}</span>
      <span className={`flex shrink-0 items-center gap-1.5 font-semibold ${tone}`}>
        <Icon className="h-3.5 w-3.5" aria-hidden />
        {text}
      </span>
    </div>
  );
}

export function EmptyOps({ text }: { text: string }) {
  return (
    <p className="mt-3 rounded-lg border border-dashed border-[var(--line)] bg-[var(--surface-frame)] px-3 py-2.5 text-sm text-[var(--ink-muted)]">
      {text}
    </p>
  );
}

export function OverviewItem({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof RadioTower;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3">
      <div className="flex items-center gap-2 text-xs text-[var(--ink-muted)]">
        <Icon className="h-3.5 w-3.5" aria-hidden />
        {label}
      </div>
      <p className="mt-2 text-sm font-bold text-[var(--ink)]">{value}</p>
    </div>
  );
}

export function MetaItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-[var(--ink-muted)]">{label}</p>
      <p className="mt-1 truncate font-semibold text-[var(--ink-secondary)]">{value}</p>
    </div>
  );
}
