import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Activity, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import { extractErrorMessage } from "@/lib/errors";
import { getAdminToken } from "@/lib/admin-auth";
import {
  formatHermesHeartbeatAge,
  hermesRuntimeDescription,
  hermesRuntimeLabel,
  type HermesOpsFeature,
  type HermesOpsPeriod,
  type HermesOpsSnapshot,
} from "@/lib/hermes-ops";
import { formatRelativeTime } from "@/lib/relative-time";
import { HERMES_AGENT_ID } from "../../../../convex/hermesOpsModel";
import { emptyOpsObservability, emptyOpsPeriod } from "./model/empty-ops";
import {
  AssistantPerformance,
  LearningSuggestions,
  NeedsAttention,
  OnboardingOperations,
  OpsOverview,
  ResponseQuality,
  TopMemberIntents,
  WebsiteSystem,
} from "./components/HermesOpsMetrics";
import { HermesHealth } from "./components/HermesOpsHealth";
import {
  FeatureControls,
  RuntimeBadge,
  TournamentOpsSection,
} from "./components/HermesOpsControls";
import { MetaItem } from "./components/HermesOpsPrimitives";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ADMIN_TAB,
  ADMIN_TAB_LIST,
  ADMIN_TAB_PANEL,
  AdminNote,
  AdminPageHeader,
  AdminRecordTable,
} from "../shared/AdminPage";

export function HermesOpsContent() {
  const adminToken = typeof window === "undefined" ? null : getAdminToken();
  const [refreshKey, setRefreshKey] = useState(0);
  const [pendingFeature, setPendingFeature] = useState<string | null>(null);
  const [pendingPattern, setPendingPattern] = useState<string | null>(null);
  const [periodKey, setPeriodKey] = useState<"today" | "days7" | "days30">("today");

  useEffect(() => {
    const timer = window.setInterval(() => setRefreshKey((key) => key + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const snapshot = useQuery(
    anyApi.hermesOps.getOps,
    adminToken ? { adminToken, refreshKey } : "skip",
  ) as HermesOpsSnapshot | undefined;
  const setFeatureEnabled = useAdminMutation(anyApi.hermesOps.setFeatureEnabled);
  const approveLearningPattern = useAdminMutation(anyApi.hermesOps.approveLearningPattern);
  const rejectLearningPattern = useAdminMutation(anyApi.hermesOps.rejectLearningPattern);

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

  async function updatePattern(patternId: string, action: "approve" | "reject") {
    if (pendingPattern) return;
    setPendingPattern(patternId);
    try {
      if (action === "approve") await approveLearningPattern({ patternId });
      else await rejectLearningPattern({ patternId });
      toast.success(action === "approve" ? "Pattern diaktifkan." : "Pattern ditolak.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal mengubah pattern."));
    } finally {
      setPendingPattern(null);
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
  const observability = snapshot.observability ?? emptyOpsObservability();
  const period = observability.periods[periodKey] ?? emptyOpsPeriod();

  return (
    <Tabs defaultValue="features" className="space-y-4 sm:space-y-5">
      <AdminPageHeader
        title="Hermes Ops"
        description="Status runtime berasal dari heartbeat server, bukan dari toggle. Admin Bridge baru bisa diaktifkan setelah worker melaporkan capability-nya."
        actions={<RuntimeBadge status={runtime} />}
      />
      <section className="space-y-4">
        {snapshot.agent ? (
          <AdminRecordTable
            label="Sinyal Hermes"
            loadingText="Memuat status Hermes…"
            emptyText="Belum ada sinyal."
            rows={[
              ["Runtime", "Heartbeat server", hermesRuntimeLabel(runtime)],
              ["Heartbeat", "Heartbeat server", formatHermesHeartbeatAge(snapshot.heartbeatAgeMs)],
              [
                "WhatsApp",
                "Agent telemetry",
                whatsapp === true ? "Connected" : whatsapp === false ? "Disconnected" : "Unknown",
              ],
              [
                "Queue",
                "Agent telemetry",
                snapshot.agent.queueDepth === null ? "Unknown" : String(snapshot.agent.queueDepth),
              ],
            ]}
            rowKey={(row) => row[0]}
            columns={[
              { header: "Sinyal", kind: "title", cell: (row) => row[0] },
              { header: "Sumber", cell: (row) => row[1] },
              { header: "Keadaan", cell: (row) => row[2] },
            ]}
          />
        ) : (
          <div className="mt-5 rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface-frame)] p-3">
            <p className="font-semibold text-[var(--ink)]">
              Hermes belum terhubung ke control plane.
            </p>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              Hubungkan heartbeat Hermes untuk menampilkan status runtime.
            </p>
          </div>
        )}

        <div className="mt-4 grid gap-3 border-t border-[var(--line)] pt-4 text-sm sm:grid-cols-2 lg:grid-cols-4">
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

      <TabsList className={ADMIN_TAB_LIST} aria-label="Bagian Hermes Ops">
        <TabsTrigger value="features" className={ADMIN_TAB}>
          Fitur
        </TabsTrigger>
        <TabsTrigger value="health" className={ADMIN_TAB}>
          Kesehatan
        </TabsTrigger>
        <TabsTrigger value="activity" className={ADMIN_TAB}>
          Aktivitas
        </TabsTrigger>
      </TabsList>

      <TabsContent value="features" forceMount className={ADMIN_TAB_PANEL}>
        <FeatureControls
          features={snapshot.features}
          runtime={runtime}
          pendingFeature={pendingFeature}
          onChange={(feature, enabled) => void updateFeature(feature, enabled)}
        />
      </TabsContent>
      <TabsContent value="health" forceMount className={`space-y-4 ${ADMIN_TAB_PANEL}`}>
        <HermesHealth snapshot={snapshot} />
        <NeedsAttention items={observability.needsAttention} />
        <OpsOverview period={period} />
        <WebsiteSystem period={period} snapshot={snapshot} />
        <TournamentOpsSection snapshot={snapshot} />
      </TabsContent>
      <TabsContent value="activity" forceMount className={`space-y-4 ${ADMIN_TAB_PANEL}`}>
        <AssistantPerformance
          periods={observability.periods}
          periodKey={periodKey}
          onPeriodChange={setPeriodKey}
        />
        <TopMemberIntents intents={observability.topIntents} />
        <OnboardingOperations period={period} />
        <LearningSuggestions
          suggestions={observability.learningSuggestions}
          pendingPattern={pendingPattern}
          onUpdate={updatePattern}
        />
        <ResponseQuality quality={observability.responseQuality} />

        <section className="soft-card p-4 sm:p-5">
          <div className="flex items-center gap-2">
            <Activity className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden />
            <div>
              <p className="eyebrow">Recent Activity</p>
              <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Operational events</h2>
            </div>
          </div>
          {snapshot.events.length > 0 ? (
            <div className="mt-3 divide-y divide-[var(--line)]">
              <div className="hidden grid-cols-[1.4fr_0.8fr_1.2fr_auto] gap-2 border-b border-[var(--line)] pb-2 text-[11px] font-bold tracking-wide text-[var(--ink-muted)] uppercase sm:grid">
                <span>Event</span>
                <span>Status</span>
                <span>Source</span>
                <span>Time</span>
              </div>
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
            <p className="mt-3 rounded-lg border border-dashed border-[var(--line)] bg-[var(--surface-frame)] px-3 py-2.5 text-sm text-[var(--ink-muted)]">
              Belum ada operational event.
            </p>
          )}
        </section>
      </TabsContent>
      <AdminNote title="Runtime dan konfigurasi">
        Online, Degraded, Offline, Unknown tidak sama dengan Aktif, Nonaktif, Menyimpan, Tidak
        tersedia.
      </AdminNote>
    </Tabs>
  );
}
