import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Database,
  Lightbulb,
  MessageCircle,
  RadioTower,
  RefreshCw,
  Send,
  ShieldAlert,
  Trophy,
  UserRound,
  Wifi,
  XCircle,
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { Switch } from "@/components/ui/switch";
import { extractErrorMessage } from "@/lib/errors";
import { getAdminToken } from "@/lib/admin-auth";
import {
  formatHermesHeartbeatAge,
  getHermesFeatureControlText,
  hermesRuntimeDescription,
  hermesRuntimeLabel,
  type HermesOpsFeature,
  type HermesOpsPeriod,
  type HermesOpsSnapshot,
} from "@/lib/hermes-ops";
import { formatRelativeTime } from "@/lib/relative-time";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import { AdminSessionCheckingState, useAdminRouteUnlockState } from "@/features/admin/shared/AdminRouteAuth";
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
function emptyOpsPeriod(): HermesOpsPeriod {
  return {
    assistant: {
      totalConversations: 0,
      uniqueMembers: 0,
      automaticallyResolved: 0,
      adminDeflectionRate: 0,
      resolutionRate: 0,
      humanHandoffs: 0,
      unresolvedHumanHandoffs: 0,
      humanHandoffRate: 0,
      unknownIntents: 0,
      repeatedQuestions: 0,
      repeatedQuestionRate: 0,
      confusedFollowups: 0,
      intentMetrics: [],
    },
    operations: {
      onboarding: {
        candidatesFound: 0,
        invitationsSent: 0,
        firstInvitations: 0,
        reminderInvitations: 0,
        waitingEligibility: 0,
        waitingToJoin: 0,
        skippedCooldown: 0,
        joined: 0,
        expired: 0,
        invitationFailures: 0,
        manualReview: 0,
        failed: 0,
      },
      joinRequests: { received: 0, autoApproved: 0, held: 0, failed: 0, pendingSynchronization: 0 },
      holdReasons: [],
      totalEvents: 0,
    },
  };
}

function emptyOpsObservability(): HermesOpsSnapshot["observability"] {
  const period = emptyOpsPeriod();
  return {
    periods: { today: period, days7: period, days30: period },
    topIntents: [],
    needsAttention: [],
    learningSuggestions: [],
    responseQuality: {
      resolutionRate: 0,
      highestResolutionIntent: null,
      lowestResolutionIntent: null,
      repeatedQuestions: 0,
      confusedFollowups: 0,
      humanHandoffRate: 0,
    },
  };
}

function OpsOverview({ period }: { period: HermesOpsPeriod }) {
  const cards = [
    {
      icon: MessageCircle,
      label: "Conversations Today",
      value: String(period.assistant.totalConversations),
    },
    {
      icon: CheckCircle2,
      label: "Auto Resolved",
      value: String(period.assistant.automaticallyResolved),
    },
    { icon: UserRound, label: "Human Handoff", value: String(period.assistant.humanHandoffs) },
    { icon: XCircle, label: "Unresolved", value: String(period.assistant.unresolvedHumanHandoffs) },
    {
      icon: Send,
      label: "Invitations Sent",
      value: String(period.operations.onboarding.invitationsSent),
    },
    {
      icon: UserRound,
      label: "Join Requests",
      value: String(period.operations.joinRequests.received),
    },
    {
      icon: ShieldAlert,
      label: "Auto Approved",
      value: String(period.operations.joinRequests.autoApproved),
    },
    {
      icon: Clock3,
      label: "Pending Review",
      value: String(
        period.operations.joinRequests.held + period.operations.onboarding.manualReview,
      ),
    },
  ];
  return (
    <section>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="eyebrow">Operational Overview</p>
          <h2 className="mt-1 text-lg font-bold text-[var(--ink)]">Aktivitas operasional</h2>
        </div>
        <span className="text-xs text-[var(--ink-muted)]">Hari ini</span>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <OverviewItem key={card.label} {...card} />
        ))}
      </div>
    </section>
  );
}

function WebsiteSystem({
  period,
  snapshot,
}: {
  period: HermesOpsPeriod;
  snapshot: HermesOpsSnapshot;
}) {
  const health = snapshot.agent?.opsHealth;
  const reconciliation = health?.reconciliation;
  const counters = [
    ["Needs Review", reconciliation?.manualReview ?? period.operations.onboarding.manualReview],
    [
      "Eligible Web Invitation",
      reconciliation?.readyForOnboarding ?? reconciliation?.eligibleBacklog,
    ],
    ["Invited Today", period.operations.onboarding.invitationsSent],
    ["Waiting WhatsApp Verification", reconciliation?.whatsappPendingRequests],
    ["Join Claims", period.operations.joinRequests.received],
    ["Batch Limit", health?.batchLimit ?? health?.reconciliationBatchLimit],
  ] as const;
  const campaignState = reconciliation ? (reconciliation.dryRun ? "Dry run" : "Live") : undefined;
  return (
    <section className="soft-card p-4 sm:p-5">
      <p className="eyebrow">Website System</p>
      <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Convex tetap operasional</h2>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {counters.map(([label, value]) => (
          <MetricTile key={label} label={label} value={value ?? "Unknown"} />
        ))}
      </div>
      <div className="mt-3 grid gap-3 lg:grid-cols-[1fr_1fr]">
        <HealthGroup title="Job / Process State">
          <HealthRow label="Invitation automation" value={health?.invitationAutomationEnabled} />
          <HealthRow label="Auto join approval" value={health?.autoJoinApprovalEnabled} />
          <HealthRow label="Reconciliation writes" value={health?.reconciliationWriteEnabled} />
          <HealthRow label="Campaign state" value={campaignState} />
        </HealthGroup>
        <HealthGroup title="Recent Sync">
          <MetaItem
            label="Invitation job last run"
            value={
              health?.lastOnboardingCronAt
                ? formatRelativeTime(health.lastOnboardingCronAt)
                : "Unknown"
            }
          />
          <MetaItem
            label="Reconciliation last scan"
            value={
              reconciliation?.lastScanAt ? formatRelativeTime(reconciliation.lastScanAt) : "Unknown"
            }
          />
          <MetaItem
            label="Website sync last run"
            value={
              health?.lastWebsiteSyncAt ? formatRelativeTime(health.lastWebsiteSyncAt) : "Unknown"
            }
          />
        </HealthGroup>
      </div>
    </section>
  );
}

function AssistantPerformance({
  periods,
  periodKey,
  onPeriodChange,
}: {
  periods: Record<"today" | "days7" | "days30", HermesOpsPeriod>;
  periodKey: "today" | "days7" | "days30";
  onPeriodChange: (key: "today" | "days7" | "days30") => void;
}) {
  const metrics = periods[periodKey].assistant;
  const labels = { today: "Today", days7: "7 Days", days30: "30 Days" } as const;
  return (
    <section className="soft-card p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Assistant Performance</p>
          <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Jawaban yang membantu member</h2>
        </div>
        <div
          className="flex rounded-lg border border-[var(--line)] p-1"
          role="group"
          aria-label="Periode analytics"
        >
          {(Object.keys(labels) as Array<keyof typeof labels>).map((key) => (
            <button
              key={key}
              type="button"
              className={`rounded-md px-2.5 py-1 text-xs font-semibold ${periodKey === key ? "bg-[var(--ink)] text-white" : "text-[var(--ink-muted)]"}`}
              onClick={() => onPeriodChange(key)}
            >
              {labels[key]}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        <MetricTile label="Conversations" value={metrics.totalConversations} />
        <MetricTile label="Admin Deflection Rate" value={`${metrics.adminDeflectionRate}%`} />
        <MetricTile label="Resolution Rate" value={`${metrics.resolutionRate}%`} />
        <MetricTile label="Human Handoff Rate" value={`${metrics.humanHandoffRate}%`} />
        <MetricTile label="Repeated Questions" value={metrics.repeatedQuestions} />
        <MetricTile label="Unknown Intent" value={metrics.unknownIntents} />
      </div>
    </section>
  );
}

function MetricTile({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-3 py-2.5">
      <p className="text-xs text-[var(--ink-muted)]">{label}</p>
      <p className="mt-1 text-lg font-bold text-[var(--ink)]">{value}</p>
    </div>
  );
}

function TopMemberIntents({
  intents,
}: {
  intents: HermesOpsSnapshot["observability"]["topIntents"];
}) {
  return (
    <section className="soft-card p-4 sm:p-5">
      <p className="eyebrow">Top Member Intents</p>
      <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">
        Pertanyaan yang paling sering masuk
      </h2>
      {intents.length ? (
        <div className="mt-3 divide-y divide-[var(--line)]">
          {intents.slice(0, 8).map((intent) => (
            <div
              key={intent.intent}
              className="flex flex-wrap items-center justify-between gap-2 py-3"
            >
              <span className="font-semibold text-[var(--ink)]">{intent.intent}</span>
              <span className="text-sm text-[var(--ink-muted)]">
                {intent.count} conversations · {intent.share}% · {intent.resolutionRate}% resolved
              </span>
            </div>
          ))}
        </div>
      ) : (
        <EmptyOps text="Belum ada telemetry percakapan." />
      )}
    </section>
  );
}

function OnboardingOperations({ period }: { period: HermesOpsPeriod }) {
  const onboarding = period.operations.onboarding;
  const pipeline = [
    ["Candidate", onboarding.candidatesFound],
    ["Invitation sent", onboarding.invitationsSent],
    ["Waiting eligibility", onboarding.waitingEligibility],
    ["Waiting to join", onboarding.waitingToJoin],
    ["Joined", onboarding.joined],
  ] as const;
  const exceptions = [
    ["Skipped cooldown", onboarding.skippedCooldown],
    ["Pending sync", period.operations.joinRequests.pendingSynchronization],
    ["Failed", onboarding.failed],
    ["Manual review", onboarding.manualReview],
  ] as const;
  return (
    <section className="soft-card p-4 sm:p-5">
      <p className="eyebrow">Onboarding Operations</p>
      <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Alur member</h2>
      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        <div>
          <p className="mb-2 text-xs font-bold tracking-wide text-[var(--ink-muted)] uppercase">
            Pipeline
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {pipeline.map(([label, value]) => (
              <MetricTile key={label} label={label} value={value} />
            ))}
          </div>
        </div>
        <div>
          <p className="mb-2 text-xs font-bold tracking-wide text-[var(--ink-muted)] uppercase">
            Exceptions
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            {exceptions.map(([label, value]) => (
              <MetricTile key={label} label={label} value={value} />
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function NeedsAttention({
  items,
}: {
  items: HermesOpsSnapshot["observability"]["needsAttention"];
}) {
  return (
    <section className="soft-card p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden />
        <div>
          <p className="eyebrow">Needs Attention</p>
          <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Kasus yang perlu admin</h2>
        </div>
      </div>
      {items.length ? (
        <div className="mt-3 divide-y divide-[var(--line)]">
          {items.slice(0, 12).map((item, index) => (
            <div
              key={`${item.timestamp}-${item.eventType}-${index}`}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[var(--ink)]">
                  {item.identity || "Member tidak teridentifikasi"}
                </p>
                <p className="text-xs text-[var(--ink-muted)]">{item.reason}</p>
              </div>
              <div className="flex items-center gap-3 text-xs text-[var(--ink-muted)]">
                <span>{formatRelativeTime(item.timestamp)}</span>
                <a
                  href="/admin/member-verification"
                  className="font-semibold text-[var(--ink-secondary)]"
                >
                  Tinjau →
                </a>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyOps text="Tidak ada kasus actionable." />
      )}
    </section>
  );
}

function LearningSuggestions({
  suggestions,
  pendingPattern,
  onUpdate,
}: {
  suggestions: HermesOpsSnapshot["observability"]["learningSuggestions"];
  pendingPattern: string | null;
  onUpdate: (patternId: string, action: "approve" | "reject") => void;
}) {
  return (
    <section className="soft-card p-4 sm:p-5">
      <div className="flex items-center gap-2">
        <Lightbulb className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden />
        <div>
          <p className="eyebrow">Learning Suggestions</p>
          <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Pattern bahasa kandidat</h2>
        </div>
      </div>
      {suggestions.length ? (
        <div className="mt-3 space-y-2">
          {suggestions.map((suggestion) => (
            <div
              key={suggestion.patternId}
              className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3"
            >
              {/** UNKNOWN suggestions can be rejected, never activated. */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-[var(--ink)]">{suggestion.suggestedIntent}</p>
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">
                    {suggestion.occurrenceCount} occurrences ·{" "}
                    {Math.round(suggestion.confidence * 100)}% confidence · {suggestion.state}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    className="soft-button-secondary !px-3 !py-1.5 text-xs"
                    disabled={pendingPattern === suggestion.patternId}
                    onClick={() => onUpdate(suggestion.patternId, "reject")}
                  >
                    Reject
                  </button>
                  <button
                    type="button"
                    className="soft-button-primary !px-3 !py-1.5 text-xs"
                    disabled={
                      pendingPattern === suggestion.patternId ||
                      suggestion.suggestedIntent === "UNKNOWN"
                    }
                    onClick={() => onUpdate(suggestion.patternId, "approve")}
                  >
                    Approve
                  </button>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {suggestion.representativeExamples.map((example) => (
                  <span
                    key={example}
                    className="rounded-md bg-[var(--ink)]/6 px-2 py-1 text-xs text-[var(--ink-secondary)]"
                  >
                    “{example}”
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : (
        <EmptyOps text="Belum ada pattern baru untuk direview." />
      )}
    </section>
  );
}

function ResponseQuality({
  quality,
}: {
  quality: HermesOpsSnapshot["observability"]["responseQuality"];
}) {
  return (
    <section className="soft-card p-4 sm:p-5">
      <p className="eyebrow">Response Quality</p>
      <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Sinyal kualitas jawaban</h2>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile label="Overall resolution" value={`${quality.resolutionRate}%`} />
        <MetricTile label="Repeated questions" value={quality.repeatedQuestions} />
        <MetricTile label="Confused follow-ups" value={quality.confusedFollowups} />
        <MetricTile label="Human handoff rate" value={`${quality.humanHandoffRate}%`} />
      </div>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">
        <QualityIntent label="Highest resolution" value={quality.highestResolutionIntent} />
        <QualityIntent label="Lowest resolution" value={quality.lowestResolutionIntent} weak />
      </div>
    </section>
  );
}

function QualityIntent({
  label,
  value,
  weak = false,
}: {
  label: string;
  value: { intent: string; resolutionRate: number } | null;
  weak?: boolean;
}) {
  return (
    <div
      className={`rounded-xl border p-3 ${weak && value ? "border-amber-300 bg-amber-500/5" : "border-[var(--line)] bg-[var(--surface-frame)]"}`}
    >
      <p className="text-xs text-[var(--ink-muted)]">{label}</p>
      <p className="mt-1 font-semibold text-[var(--ink)]">
        {value ? `${value.intent} · ${value.resolutionRate}% resolved` : "—"}
      </p>
    </div>
  );
}

function HermesHealth({ snapshot }: { snapshot: HermesOpsSnapshot }) {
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

function HealthGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3">
      <p className="mb-2 text-xs font-bold tracking-wide text-[var(--ink-muted)] uppercase">
        {title}
      </p>
      <div className="space-y-2">{children}</div>
    </div>
  );
}

function HealthRow({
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

function formatHealthValue(value: number | string | null | undefined) {
  if (typeof value === "number") return value > 0 ? formatRelativeTime(value) : "Unknown";
  return value ?? "Unknown";
}

function EmptyOps({ text }: { text: string }) {
  return (
    <p className="mt-3 rounded-lg border border-dashed border-[var(--line)] bg-[var(--surface-frame)] px-3 py-2.5 text-sm text-[var(--ink-muted)]">
      {text}
    </p>
  );
}

function HermesOpsContent() {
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
    <div className="space-y-4 sm:space-y-5">
      <section className="soft-card p-4 sm:p-5">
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
          <div className="mt-5 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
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

      <HermesHealth snapshot={snapshot} />
      <FeatureControls
        features={snapshot.features}
        runtime={runtime}
        pendingFeature={pendingFeature}
        onChange={(feature, enabled) => void updateFeature(feature, enabled)}
      />
      <NeedsAttention items={observability.needsAttention} />
      <OpsOverview period={period} />
      <WebsiteSystem period={period} snapshot={snapshot} />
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
      <TournamentOpsSection snapshot={snapshot} />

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
    </div>
  );
}

function FeatureControls({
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

function TournamentOpsSection({ snapshot }: { snapshot: HermesOpsSnapshot }) {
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
