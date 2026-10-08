import { AlertTriangle, Clock3, RadioTower, Trophy } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import {
  getHermesFeatureControlText,
  hermesRuntimeLabel,
  type HermesOpsFeature,
  type HermesOpsSnapshot,
} from "@/lib/hermes-ops";
import { OverviewItem } from "./HermesOpsPrimitives";

export function FeatureControls({
  features,
  runtime,
  pendingFeature,
  onChange,
}: {
  features: HermesOpsFeature[];
  runtime: HermesOpsSnapshot["runtimeHealth"];
  pendingFeature: string | null;
  onChange: (feature: HermesOpsFeature, enabled: boolean) => void;
}) {
  return (
    <section
      id="hermes-feature-controls"
      className="space-y-3"
      aria-labelledby="hermes-feature-controls-title"
    >
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="eyebrow">Feature Controls</p>
          <h2
            id="hermes-feature-controls-title"
            className="mt-1 text-xl font-bold text-[var(--ink)]"
          >
            Hermes capabilities
          </h2>
        </div>
        <p className="text-xs text-[var(--ink-muted)]">Perubahan tersimpan ke control plane.</p>
      </div>
      <div className="soft-card overflow-hidden p-3 sm:p-4">
        {(["Community", "Operations", "Tournament"] as const).map((category, index) => {
          const categoryFeatures = features.filter((feature) => feature.category === category);
          if (categoryFeatures.length === 0) return null;
          return (
            <div key={category} className={index > 0 ? "border-t border-[var(--line)] pt-3" : ""}>
              <div className="flex items-center justify-between gap-3 px-1 pb-1">
                <h3 className="text-xs font-bold tracking-wide text-[var(--ink-muted)] uppercase">
                  {category}
                </h3>
                <span className="text-xs text-[var(--ink-muted)]">
                  {categoryFeatures.length} controls
                </span>
              </div>
              <div className="divide-y divide-[var(--line)]">
                {categoryFeatures.map((feature) => (
                  <FeatureRow
                    key={feature.featureKey}
                    feature={feature}
                    runtime={runtime}
                    pending={pendingFeature !== null}
                    saving={pendingFeature === feature.featureKey}
                    onChange={(enabled) => onChange(feature, enabled)}
                  />
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function TournamentOpsSection({ snapshot }: { snapshot: HermesOpsSnapshot }) {
  const feature = snapshot.features.find((item) => item.featureKey === "tournament_reminder");
  const summary = snapshot.agent?.tournamentOps;
  const status = !feature?.available ? "Tidak tersedia" : feature.enabled ? "Aktif" : "Nonaktif";
  return (
    <section className="soft-card p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <Trophy className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden />
        <div>
          <p className="eyebrow">Tournament Ops</p>
          <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Match Reminder</h2>
        </div>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <OverviewItem icon={Trophy} label="Status" value={status} />
        <OverviewItem
          icon={Clock3}
          label="Hari ini"
          value={
            summary
              ? `${summary.todayScheduled} terjadwal · ${summary.todayCompleted} selesai`
              : "Menunggu poll"
          }
        />
        <OverviewItem
          icon={RadioTower}
          label="Upcoming"
          value={summary ? String(summary.upcoming) : "—"}
        />
        <OverviewItem
          icon={AlertTriangle}
          label="Needs Attention"
          value={summary ? String(summary.needsAttention) : "—"}
        />
      </div>
      <p className="mt-4 text-sm text-[var(--ink-muted)]">
        Next Reminder:{" "}
        {summary?.nextReminderAt
          ? `${formatWib(summary.nextReminderAt)} · ${summary.nextReminderLabel ?? "Match"}`
          : "—"}
      </p>
    </section>
  );
}

function formatWib(timestamp: number) {
  return (
    new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .format(timestamp)
      .replace(":", ".") + " WIB"
  );
}

export function RuntimeBadge({ status }: { status: HermesOpsSnapshot["runtimeHealth"] }) {
  const classes = {
    online: "bg-emerald-500/15 text-emerald-700",
    degraded: "bg-amber-500/15 text-amber-700",
    offline: "bg-red-500/10 text-red-700",
    unknown: "bg-[var(--ink)]/8 text-[var(--ink-muted)]",
  }[status];
  return (
    <span className={`rounded-full px-3 py-1.5 text-xs font-bold ${classes}`}>
      {hermesRuntimeLabel(status)}
    </span>
  );
}

function FeatureRow({
  feature,
  runtime,
  pending,
  saving,
  onChange,
}: {
  feature: HermesOpsFeature;
  runtime: HermesOpsSnapshot["runtimeHealth"];
  pending: boolean;
  saving: boolean;
  onChange: (enabled: boolean) => void;
}) {
  const status = getHermesFeatureControlText(feature, saving);
  const descriptionId = `hermes-feature-description-${feature.featureKey}`;
  const stateTone = saving
    ? "text-[var(--ink-muted)]"
    : !feature.available
      ? "text-amber-700"
      : feature.enabled
        ? "text-emerald-700"
        : "text-[var(--ink-secondary)]";
  const context =
    status.reason ?? (status.interactive ? `Hermes ${hermesRuntimeLabel(runtime)}` : null);

  return (
    <div className="flex min-h-[72px] flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-5 sm:py-3.5">
      <div className="min-w-0 flex-1">
        <p className="font-semibold text-[var(--ink)]">{feature.label}</p>
        <p id={descriptionId} className="mt-1 text-sm leading-snug text-[var(--ink-muted)]">
          {feature.description}
        </p>
        <p
          className={`mt-1 text-xs font-semibold ${stateTone}`}
          aria-live={saving ? "polite" : undefined}
        >
          {status.label}
          {context ? ` · ${context}` : ""}
        </p>
      </div>
      <div className="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
        <span className={`text-xs font-bold ${stateTone}`}>{status.label}</span>
        <Switch
          checked={feature.enabled}
          disabled={!status.interactive || pending}
          onCheckedChange={onChange}
          aria-label={`${feature.label}: ${status.label}`}
          aria-describedby={descriptionId}
          className="h-6 w-11 data-[state=checked]:bg-emerald-600 data-[state=unchecked]:bg-[var(--line-strong)] disabled:cursor-not-allowed disabled:opacity-60"
        />
      </div>
    </div>
  );
}
