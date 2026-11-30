import { Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { RadioTower } from "lucide-react";
import { useEffect, useState } from "react";
import { getAdminToken } from "@/lib/admin-auth";
import {
  formatHermesHeartbeatAge,
  hermesFeatureStatus,
  hermesRuntimeLabel,
  type HermesOpsSnapshot,
} from "@/lib/hermes-ops";

const STATUS_STYLES = {
  online: "bg-emerald-500/15 text-emerald-700",
  degraded: "bg-amber-500/15 text-amber-700",
  offline: "bg-red-500/10 text-red-700",
  unknown: "bg-[var(--ink)]/8 text-[var(--ink-muted)]",
} as const;

export function HermesOpsCard() {
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    setAdminToken(getAdminToken());
    const timer = window.setInterval(() => setRefreshKey((key) => key + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const snapshot = useQuery(
    anyApi.hermesOps.getOps,
    adminToken ? { adminToken, refreshKey, summaryOnly: true } : "skip",
  ) as HermesOpsSnapshot | undefined;

  if (!adminToken) return null;

  const runtimeHealth = snapshot?.runtimeHealth ?? "unknown";
  const runtimeClass = STATUS_STYLES[runtimeHealth];
  const collector = snapshot?.features.find(
    (feature) => feature.featureKey === "community_collector",
  );
  const welcomer = snapshot?.features.find((feature) => feature.featureKey === "welcomer");
  const adminBridge = snapshot?.features.find((feature) => feature.featureKey === "admin_bridge");
  const whatsapp = snapshot?.agent?.whatsappConnected;

  return (
    <Link
      to="/admin/hermes"
      className="soft-card block p-4 transition-colors hover:border-[var(--line-strong)]"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <div className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--ink)]/8 text-[var(--ink)]">
            <RadioTower className="h-3.5 w-3.5" aria-hidden />
          </div>
          <p className="text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
            Hermes Ops
          </p>
        </div>
        <span className={`rounded-full px-2 py-1 text-[10px] font-bold ${runtimeClass}`}>
          {hermesRuntimeLabel(runtimeHealth)}
        </span>
      </div>

      {!snapshot?.agent ? (
        <div className="mt-4 rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface-frame)] p-3">
          <p className="text-sm font-semibold text-[var(--ink)]">
            Hermes belum terhubung ke control plane.
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Hubungkan heartbeat Hermes untuk menampilkan status runtime.
          </p>
        </div>
      ) : (
        <div className="mt-4 space-y-2 text-xs">
          <HermesStatusRow
            label="WhatsApp"
            value={
              whatsapp === true ? "Connected" : whatsapp === false ? "Disconnected" : "Unknown"
            }
          />
          <HermesStatusRow label="Collector" value={hermesFeatureStatus(collector)} />
          <HermesStatusRow label="Welcomer" value={hermesFeatureStatus(welcomer)} />
          <HermesStatusRow label="Admin Bridge" value={hermesFeatureStatus(adminBridge)} />
        </div>
      )}

      <div className="mt-4 flex items-center justify-between gap-3 border-t border-[var(--line)] pt-3 text-[11px] text-[var(--ink-muted)]">
        <span>Heartbeat {formatHermesHeartbeatAge(snapshot?.heartbeatAgeMs ?? null)}</span>
        <span className="font-semibold text-[var(--ink-secondary)]">Kelola Hermes →</span>
      </div>
    </Link>
  );
}

function HermesStatusRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-[var(--ink-muted)]">{label}</span>
      <span className="font-semibold text-[var(--ink-secondary)]">{value}</span>
    </div>
  );
}
