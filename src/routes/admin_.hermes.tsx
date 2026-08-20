import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Activity, AlertTriangle, Clock3, Database, RadioTower, RefreshCw, Trophy, Wifi } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { Switch } from "@/components/ui/switch";
import { extractErrorMessage } from "@/lib/errors";
import { getAdminToken } from "@/lib/admin-auth";
import {
  formatHermesHeartbeatAge,
  hermesRuntimeDescription,
  hermesRuntimeLabel,
  type HermesOpsFeature,
  type HermesOpsSnapshot,
} from "@/lib/hermes-ops";
import { formatRelativeTime } from "@/lib/relative-time";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import { AdminSessionCheckingState, useAdminRouteUnlockState } from "./admin_.community";
import { HERMES_AGENT_ID } from "../../convex/hermesOpsModel";

export const Route = createFileRoute("/admin_/hermes")({
  head: () => ({
    meta: [
      { title: "Hermes Ops — Admin" },
      { name: "description", content: "Runtime health dan feature controls Hermes." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminHermesRoute,
});

function AdminHermesRoute() {
  const { unlocked, unlock } = useAdminRouteUnlockState();

  if (unlocked === null) return <AdminSessionCheckingState pageTitle="Hermes Ops" />;
  if (!unlocked) return <AdminLoginGate pageTitle="Hermes Ops" onUnlock={unlock} />;

  return (
    <AdminShell currentPath="/admin/hermes">
      <RouteErrorBoundary label="Hermes Ops">
        <HermesOpsContent />
      </RouteErrorBoundary>
    </AdminShell>
  );
}

function HermesOpsContent() {
  const adminToken = typeof window === "undefined" ? null : getAdminToken();
  const [refreshKey, setRefreshKey] = useState(0);
  const [pendingFeature, setPendingFeature] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setRefreshKey((key) => key + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const snapshot = useQuery(
    anyApi.hermesOps.getOps,
    adminToken ? { adminToken, refreshKey } : "skip",
  ) as HermesOpsSnapshot | undefined;
  const setFeatureEnabled = useAdminMutation(anyApi.hermesOps.setFeatureEnabled);

  async function updateFeature(feature: HermesOpsFeature, enabled: boolean) {
    if (!feature.available || pendingFeature) return;
    setPendingFeature(feature.featureKey);
    try {
      await setFeatureEnabled({
        agentId: snapshot?.agent?.agentId ?? HERMES_AGENT_ID,
        featureKey: feature.featureKey,
        enabled,
      });
      toast.success(`${feature.label} ${enabled ? "diaktifkan" : "dinonaktifkan"}.`);
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal mengubah fitur Hermes."));
    } finally {
      setPendingFeature(null);
    }
  }

  if (!snapshot) {
    return (
      <section className="soft-card flex items-center gap-3 p-5 text-sm text-[var(--ink-muted)]">
        <RefreshCw className="h-4 w-4 animate-spin" aria-hidden />
        Memuat status Hermes…
      </section>
    );
  }

  const runtime = snapshot.runtimeHealth;
  const whatsapp = snapshot.agent?.whatsappConnected;

  return (
    <div className="space-y-6">
      <section className="soft-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="eyebrow">Control Plane</p>
            <h1 className="hero-display-sm mt-1">Hermes Ops</h1>
            <p className="mt-2 max-w-2xl text-sm text-[var(--ink-secondary)]">
              Runtime health dan konfigurasi fitur Hermes. Status runtime berasal dari heartbeat
              server, bukan dari toggle.
            </p>
            <p className="mt-2 max-w-2xl text-xs text-[var(--ink-muted)]">
              Admin Bridge baru bisa diaktifkan setelah worker melaporkan capability-nya.
            </p>
          </div>
          <RuntimeBadge status={runtime} />
        </div>

        {snapshot.agent ? (
          <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <OverviewItem icon={RadioTower} label="Runtime" value={hermesRuntimeLabel(runtime)} />
            <OverviewItem
              icon={Clock3}
              label="Heartbeat"
              value={formatHermesHeartbeatAge(snapshot.heartbeatAgeMs)}
            />
            <OverviewItem
              icon={Wifi}
              label="WhatsApp"
              value={
                whatsapp === true ? "Connected" : whatsapp === false ? "Disconnected" : "Unknown"
              }
            />
            <OverviewItem
              icon={Database}
              label="Queue"
              value={
                snapshot.agent.queueDepth === null ? "Unknown" : String(snapshot.agent.queueDepth)
              }
            />
          </div>
        ) : (
          <div className="mt-6 rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface-frame)] p-4">
            <p className="font-semibold text-[var(--ink)]">
              Hermes belum terhubung ke control plane.
            </p>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              Hubungkan heartbeat Hermes untuk menampilkan status runtime.
            </p>
          </div>
        )}

        <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          <MetaItem label="Environment" value={snapshot.agent?.environment ?? "Unknown"} />
          <MetaItem label="Version" value={snapshot.agent?.version ?? "Unknown"} />
          <MetaItem
            label="Last activity"
            value={
              snapshot.agent?.lastActivityAt
                ? formatRelativeTime(snapshot.agent.lastActivityAt)
                : "Unknown"
            }
          />
          <MetaItem label="Activity type" value={snapshot.agent?.lastActivityType ?? "Unknown"} />
        </div>
        {runtime === "unknown" ? (
          <p className="mt-4 text-xs text-[var(--ink-muted)]">
            {hermesRuntimeDescription(runtime)}
          </p>
        ) : null}
      </section>

      <TournamentOpsSection snapshot={snapshot} />

      <section className="space-y-4">
        <div>
          <p className="eyebrow">Feature Controls</p>
          <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Hermes capabilities</h2>
        </div>
        {(["Community", "Operations", "Tournament"] as const).map((category) => (
          <div key={category} className="soft-card p-5">
            <h3 className="text-sm font-bold tracking-wide text-[var(--ink)]">{category}</h3>
            <div className="mt-3 divide-y divide-[var(--line)]">
              {snapshot.features
                .filter((feature) => feature.category === category)
                .map((feature) => (
                  <FeatureRow
                    key={feature.featureKey}
                    feature={feature}
                    runtime={runtime}
                    pending={pendingFeature === feature.featureKey}
                    onChange={(enabled) => void updateFeature(feature, enabled)}
                  />
                ))}
            </div>
          </div>
        ))}
      </section>

      <section className="soft-card p-5">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden />
          <div>
            <p className="eyebrow">Recent Activity</p>
            <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Operational events</h2>
          </div>
        </div>
        {snapshot.events.length > 0 ? (
          <div className="mt-4 divide-y divide-[var(--line)]">
            {snapshot.events.map((event, index) => (
              <div
                key={`${event.createdAt}-${event.eventType}-${index}`}
                className="grid gap-2 py-3 sm:grid-cols-[1.4fr_0.8fr_1.2fr_auto] sm:items-center"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[var(--ink)]">
                    {event.message ?? event.eventType}
                  </p>
                  <p className="text-xs text-[var(--ink-muted)]">{event.category}</p>
                </div>
                <span className="text-xs font-semibold capitalize text-[var(--ink-secondary)]">
                  {event.status}
                </span>
                <span className="truncate text-xs text-[var(--ink-muted)]">
                  {event.targetReference ?? event.targetType ?? "—"}
                </span>
                <span className="text-xs text-[var(--ink-muted)]">
                  {formatRelativeTime(event.createdAt)}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <p className="mt-4 rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm text-[var(--ink-muted)]">
            Belum ada operational event.
          </p>
        )}
      </section>
    </div>
  );
}

function TournamentOpsSection({ snapshot }: { snapshot: HermesOpsSnapshot }) {
  const feature = snapshot.features.find((item) => item.featureKey === "tournament_reminder");
  const summary = snapshot.agent?.tournamentOps;
  const status = !feature?.available ? "Belum terhubung" : feature.enabled ? "ON" : "OFF";
  return (
    <section className="soft-card p-5">
      <div className="flex items-center gap-2">
        <Trophy className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden />
        <div>
          <p className="eyebrow">Tournament Ops</p>
          <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Match Reminder</h2>
        </div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <OverviewItem icon={Trophy} label="Status" value={status} />
        <OverviewItem
          icon={Clock3}
          label="Hari ini"
          value={summary ? `${summary.todayScheduled} terjadwal · ${summary.todayCompleted} selesai` : "Menunggu poll"}
        />
        <OverviewItem icon={RadioTower} label="Upcoming" value={summary ? String(summary.upcoming) : "—"} />
        <OverviewItem
          icon={AlertTriangle}
          label="Needs Attention"
          value={summary ? String(summary.needsAttention) : "—"}
        />
      </div>
      <p className="mt-4 text-sm text-[var(--ink-muted)]">
        Next Reminder: {summary?.nextReminderAt ? `${formatWib(summary.nextReminderAt)} · ${summary.nextReminderLabel ?? "Match"}` : "—"}
      </p>
    </section>
  );
}

function formatWib(timestamp: number) {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(timestamp).replace(":", ".") + " WIB";
}

function RuntimeBadge({ status }: { status: HermesOpsSnapshot["runtimeHealth"] }) {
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

function OverviewItem({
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

function MetaItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xs text-[var(--ink-muted)]">{label}</p>
      <p className="mt-1 truncate font-semibold text-[var(--ink-secondary)]">{value}</p>
    </div>
  );
}

function FeatureRow({
  feature,
  runtime,
  pending,
  onChange,
}: {
  feature: HermesOpsFeature;
  runtime: HermesOpsSnapshot["runtimeHealth"];
  pending: boolean;
  onChange: (enabled: boolean) => void;
}) {
  const state = !feature.available
    ? "Belum terhubung"
    : `${feature.enabled ? "Enabled" : "Disabled"} · Hermes ${hermesRuntimeLabel(runtime)}`;

  return (
    <div className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="font-semibold text-[var(--ink)]">{feature.label}</p>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">{feature.description}</p>
        <p className="mt-1 text-xs font-semibold text-[var(--ink-secondary)]">{state}</p>
      </div>
      <Switch
        checked={feature.enabled}
        disabled={!feature.available || pending}
        onCheckedChange={onChange}
        aria-label={`Toggle ${feature.label}`}
      />
    </div>
  );
}
