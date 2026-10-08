import { formatRelativeTime } from "@/lib/relative-time";
import type { HermesOpsSnapshot } from "@/lib/hermes-ops";
import { emptyOpsObservability } from "../model/empty-ops";
import { HealthGroup, HealthRow, MetaItem } from "./HermesOpsPrimitives";

function formatHealthValue(value: number | string | null | undefined) {
  if (typeof value === "number") return value > 0 ? formatRelativeTime(value) : "Unknown";
  return value ?? "Unknown";
}

export function HermesHealth({ snapshot }: { snapshot: HermesOpsSnapshot }) {
  const health = snapshot.agent?.opsHealth;
  const observability = snapshot.observability ?? emptyOpsObservability();
  const pendingHumanHandoff =
    (health?.pendingHumanHandoff ?? 0) +
    observability.needsAttention.filter((item) => item.eventType === "human_handoff").length;
  const connections = [
    ["WhatsApp connected", snapshot.agent?.whatsappConnected],
    ["Main group reachable", health?.mainGroupReachable],
    ["Guardian group reachable", health?.guardianGroupReachable],
    ["Convex reachable", health?.convexReachable],
  ] as const;
  const identity = [
    ["Connected WhatsApp account", health?.connectedWhatsAppAccount ?? "Unknown"],
    ["Main group admin", health?.mainGroupAdmin],
    ["WhatsApp identity match", health?.whatsappIdentityMatch],
  ] as const;
  const workers = [
    ["Welcome Guard", health?.welcomeGuard?.status ?? "Unknown"],
    ["Welcome listener", health?.welcomeGuard?.listenerRegistered],
    ["Community Summary Worker", health?.communitySummary?.status ?? "Unknown"],
    ["Private DM pipeline", health?.dmPipelineStatus ?? "Unknown"],
  ] as const;
  const timestamps = [
    ["Community summary", health?.lastCommunitySummaryAt],
    ["Onboarding cron", health?.lastOnboardingCronAt],
    ["Ops digest", health?.lastOpsDigestAt],
    ["Daily Ops closing", health?.lastDailyOpsAt],
    ["Join request", health?.lastJoinRequestAt],
    ["Website sync", health?.lastWebsiteSyncAt],
  ] as const;
  const dmTelemetry = [
    ["Inbound", health?.lastInboundDmAt],
    ["Routed", health?.lastRoutedDmAt],
    ["Classified", health?.lastClassifiedDmAt],
    ["Telemetry", health?.lastTelemetryWriteAt],
    ["Bot response", health?.lastBotResponseAt],
    ["Human handoff", health?.lastHumanHandoffAt],
    ["Processed", health?.lastProcessedDmAt],
    ["Failed", health?.failedDmCount === undefined ? null : `${health.failedDmCount} failed`],
  ] as const;
  return (
    <section className="soft-card p-4 sm:p-5">
      <p className="eyebrow">Hermes Ops Health</p>
      <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Runtime dan dependensi</h2>
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <HealthGroup title="Connections">
          {connections.map(([label, value]) => (
            <HealthRow key={label} label={label} value={value} />
          ))}
        </HealthGroup>
        <HealthGroup title="Identity & Permissions">
          {identity.map(([label, value]) => (
            <HealthRow key={label} label={label} value={value} />
          ))}
        </HealthGroup>
        <HealthGroup title="Workers">
          {workers.map(([label, value]) => (
            <HealthRow key={label} label={label} value={value} />
          ))}
        </HealthGroup>
        <HealthGroup title="DM Pipeline">
          <div className="grid gap-2 sm:grid-cols-2">
            {dmTelemetry.map(([label, value]) => (
              <MetaItem key={label} label={label} value={formatHealthValue(value)} />
            ))}
          </div>
        </HealthGroup>
      </div>
      <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3">
        <p className="mb-2 text-xs font-bold tracking-wide text-[var(--ink-muted)] uppercase">
          Recent Jobs
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {timestamps.map(([label, value]) => (
            <MetaItem
              key={label}
              label={label}
              value={value ? formatRelativeTime(value) : "Unknown"}
            />
          ))}
        </div>
      </div>
      <p className="mt-4 text-xs text-[var(--ink-muted)]">
        Pending human handoff: {pendingHumanHandoff}
      </p>
    </section>
  );
}
