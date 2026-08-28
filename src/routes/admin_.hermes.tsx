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
  type HermesOpsPeriod,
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

function emptyOpsPeriod(): HermesOpsPeriod {
  return {
    assistant: {
      totalConversations: 0,
      uniqueMembers: 0,
      automaticallyResolved: 0,
      botHandled: 0,
      humanHandled: 0,
      adminDeflectionRate: 0,
      resolutionRate: 0,
      humanHandoffs: 0,
      unresolved: 0,
      unresolvedHumanHandoffs: 0,
      humanHandoffRate: 0,
      unknownIntents: 0,
      repeatedQuestions: 0,
      repeatedQuestionRate: 0,
      confusedFollowups: 0,
      zeroAiConversations: 0,
      aiFallbackCalls: 0,
      aiFallbackRate: 0,
      learnedPatternMatches: 0,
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
    { icon: MessageCircle, label: "Conversations Today", value: String(period.assistant.totalConversations) },
    { icon: CheckCircle2, label: "Auto Resolved", value: String(period.assistant.automaticallyResolved) },
    { icon: CheckCircle2, label: "Bot Handled", value: String(period.assistant.botHandled) },
    { icon: UserRound, label: "Human Handled", value: String(period.assistant.humanHandled) },
    { icon: UserRound, label: "Human Handoff", value: String(period.assistant.humanHandoffs) },
    { icon: AlertTriangle, label: "Unresolved", value: String(period.assistant.unresolved) },
    { icon: Send, label: "Invitations Sent", value: String(period.operations.onboarding.invitationsSent) },
    { icon: UserRound, label: "Join Requests", value: String(period.operations.joinRequests.received) },
    { icon: ShieldAlert, label: "Auto Approved", value: String(period.operations.joinRequests.autoApproved) },
    { icon: Clock3, label: "Pending Review", value: String(period.operations.joinRequests.held + period.operations.onboarding.manualReview) },
  ];
  return (
    <section>
      <p className="eyebrow">Operational Overview</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {cards.map((card) => <OverviewItem key={card.label} {...card} />)}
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
    <section className="soft-card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">Assistant Performance</p>
          <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Jawaban yang membantu member</h2>
        </div>
        <div className="flex rounded-lg border border-[var(--line)] p-1" role="group" aria-label="Periode analytics">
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
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <MetricTile label="Conversations" value={metrics.totalConversations} />
        <MetricTile label="Bot Handled" value={metrics.botHandled} />
        <MetricTile label="Human Handled" value={metrics.humanHandled} />
        <MetricTile label="Unresolved" value={metrics.unresolved} />
        <MetricTile label="Admin Deflection Rate" value={`${metrics.adminDeflectionRate}%`} />
        <MetricTile label="Resolution Rate" value={`${metrics.resolutionRate}%`} />
        <MetricTile label="Human Handoff Rate" value={`${metrics.humanHandoffRate}%`} />
        <MetricTile label="Repeated Questions" value={metrics.repeatedQuestions} />
        <MetricTile label="Unknown Intent" value={metrics.unknownIntents} />
        <MetricTile label="Zero-AI Conversations" value={metrics.zeroAiConversations} />
        <MetricTile label="AI Fallback Calls" value={metrics.aiFallbackCalls} />
        <MetricTile label="AI Fallback Rate" value={`${metrics.aiFallbackRate}%`} />
        <MetricTile label="Learned Pattern Matches" value={metrics.learnedPatternMatches} />
      </div>
    </section>
  );
}

function MetricTile({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3">
      <p className="text-xs text-[var(--ink-muted)]">{label}</p>
      <p className="mt-2 text-lg font-bold text-[var(--ink)]">{value}</p>
    </div>
  );
}

function TopMemberIntents({ intents }: { intents: HermesOpsSnapshot["observability"]["topIntents"] }) {
  return (
    <section className="soft-card p-5">
      <p className="eyebrow">Top Member Intents</p>
      <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Pertanyaan yang paling sering masuk</h2>
      {intents.length ? (
        <div className="mt-4 divide-y divide-[var(--line)]">
          {intents.slice(0, 8).map((intent) => (
            <div key={intent.intent} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span className="font-semibold text-[var(--ink)]">{intent.intent}</span>
              <span className="text-sm text-[var(--ink-muted)]">
                {intent.count} conversations · {intent.share}% · {intent.resolutionRate}% resolved
              </span>
            </div>
          ))}
        </div>
      ) : <EmptyOps text="Belum ada telemetry percakapan." />}
    </section>
  );
}

function OnboardingOperations({ period }: { period: HermesOpsPeriod }) {
  const onboarding = period.operations.onboarding;
  const values = [
    ["Candidate", onboarding.candidatesFound],
    ["Invitation sent", onboarding.invitationsSent],
    ["Waiting eligibility", onboarding.waitingEligibility],
    ["Waiting to join", onboarding.waitingToJoin],
    ["Skipped cooldown", onboarding.skippedCooldown],
    ["Pending sync", period.operations.joinRequests.pendingSynchronization],
    ["Joined", onboarding.joined],
    ["Failed", onboarding.failed],
    ["Manual review", onboarding.manualReview],
  ] as const;
  return (
    <section className="soft-card p-5">
      <p className="eyebrow">Onboarding Operations</p>
      <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Alur member</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {values.map(([label, value]) => <MetricTile key={label} label={label} value={value} />)}
      </div>
    </section>
  );
}

function WebSystemStatus({ snapshot }: { snapshot: HermesOpsSnapshot }) {
  const web = snapshot.webSystem;
  if (!web) return null;
  const job = web.invitationJob;
  const schedule = (value: number | null, empty: string) =>
    value
      ? new Date(value).toLocaleString("id-ID", {
          timeZone: "Asia/Jakarta",
          day: "2-digit",
          month: "short",
          hour: "2-digit",
          minute: "2-digit",
        })
      : empty;
  return (
    <section className="soft-card p-5">
      <p className="eyebrow">Website System</p>
      <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Convex tetap operasional</h2>
      <p className="mt-1 text-sm text-[var(--ink-muted)]">
        Registration, reconciliation queue, Inbox invitation, dan audit berjalan terpisah dari transport WhatsApp.
      </p>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile label="Needs Review" value={web.needsReviewCount} />
        <MetricTile label="Eligible Web Invitation" value={web.eligibleForWebInvitation} />
        <MetricTile label="Invited Today" value={web.invitedToday} />
        <MetricTile label="Waiting WhatsApp Verification" value={web.waitingForWhatsAppVerification} />
        <MetricTile label="Join Claims" value={web.joinClaims} />
        <MetricTile label="Batch Limit" value={job.batchLimit} />
        <MetaItem label="Invitation Job Last Run" value={schedule(job.lastRunAt, "Belum pernah")} />
        <MetaItem label="Invitation Job Next Run" value={schedule(job.nextRunAt, "Unknown")} />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <MetaItem label="Invitation Job Result" value={job.lastResult ?? "Belum ada hasil"} />
        <MetaItem label="Campaign State" value={job.campaignStatus ?? "Belum ada campaign"} />
      </div>
    </section>
  );
}

function NeedsAttention({ items }: { items: HermesOpsSnapshot["observability"]["needsAttention"] }) {
  return (
    <section className="soft-card p-5">
      <div className="flex items-center gap-2">
        <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden />
        <div>
          <p className="eyebrow">Needs Attention</p>
          <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Kasus yang perlu admin</h2>
        </div>
      </div>
      {items.length ? (
        <div className="mt-4 divide-y divide-[var(--line)]">
          {items.slice(0, 12).map((item, index) => (
            <div key={`${item.timestamp}-${item.eventType}-${index}`} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-[var(--ink)]">{item.identity || "Member tidak teridentifikasi"}</p>
                <p className="text-xs text-[var(--ink-muted)]">{item.reason}</p>
              </div>
              <div className="flex items-center gap-3 text-xs text-[var(--ink-muted)]">
                <span>{formatRelativeTime(item.timestamp)}</span>
                <a href="/admin/member-verification" className="font-semibold text-[var(--ink-secondary)]">Tinjau →</a>
              </div>
            </div>
          ))}
        </div>
      ) : <EmptyOps text="Tidak ada kasus actionable." />}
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
    <section className="soft-card p-5">
      <div className="flex items-center gap-2">
        <Lightbulb className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden />
        <div>
          <p className="eyebrow">Learning Suggestions</p>
          <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Pattern bahasa kandidat</h2>
        </div>
      </div>
      {suggestions.length ? (
        <div className="mt-4 space-y-3">
          {suggestions.map((suggestion) => (
            <div key={suggestion.patternId} className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
              {/** UNKNOWN suggestions can be rejected, never activated. */}
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-[var(--ink)]">{suggestion.suggestedIntent}</p>
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">
                    {suggestion.occurrenceCount} occurrences · {Math.round(suggestion.confidence * 100)}% confidence · {suggestion.state}
                  </p>
                </div>
                <div className="flex gap-2">
                  <button type="button" className="soft-button-secondary !px-3 !py-1.5 text-xs" disabled={pendingPattern === suggestion.patternId} onClick={() => onUpdate(suggestion.patternId, "reject")}>
                    Reject
                  </button>
                  <button type="button" className="soft-button-primary !px-3 !py-1.5 text-xs" disabled={pendingPattern === suggestion.patternId || suggestion.suggestedIntent === "UNKNOWN"} onClick={() => onUpdate(suggestion.patternId, "approve")}>
                    Approve
                  </button>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                {suggestion.representativeExamples.map((example) => <span key={example} className="rounded-md bg-[var(--ink)]/6 px-2 py-1 text-xs text-[var(--ink-secondary)]">“{example}”</span>)}
              </div>
            </div>
          ))}
        </div>
      ) : <EmptyOps text="Belum ada pattern baru untuk direview." />}
    </section>
  );
}

function ResponseQuality({ quality }: { quality: HermesOpsSnapshot["observability"]["responseQuality"] }) {
  return (
    <section className="soft-card p-5">
      <p className="eyebrow">Response Quality</p>
      <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Sinyal kualitas jawaban</h2>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile label="Overall resolution" value={`${quality.resolutionRate}%`} />
        <MetricTile label="Repeated questions" value={quality.repeatedQuestions} />
        <MetricTile label="Confused follow-ups" value={quality.confusedFollowups} />
        <MetricTile label="Human handoff rate" value={`${quality.humanHandoffRate}%`} />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <QualityIntent label="Highest resolution" value={quality.highestResolutionIntent} />
        <QualityIntent label="Lowest resolution" value={quality.lowestResolutionIntent} weak />
      </div>
    </section>
  );
}

function QualityIntent({ label, value, weak = false }: { label: string; value: { intent: string; resolutionRate: number } | null; weak?: boolean }) {
  return (
    <div className={`rounded-xl border p-3 ${weak && value ? "border-amber-300 bg-amber-500/5" : "border-[var(--line)] bg-[var(--surface-frame)]"}`}>
      <p className="text-xs text-[var(--ink-muted)]">{label}</p>
      <p className="mt-1 font-semibold text-[var(--ink)]">{value ? `${value.intent} · ${value.resolutionRate}% resolved` : "—"}</p>
    </div>
  );
}

function HermesHealth({ snapshot }: { snapshot: HermesOpsSnapshot }) {
  const health = snapshot.agent?.opsHealth;
  const observability = snapshot.observability ?? emptyOpsObservability();
  const reconciliation = health?.reconciliation;
  const welcomeGuard = health?.welcomeGuard;
  const communitySummary = health?.communitySummary;
  const reconciliationNeedsAttention = reconciliation
    ? (reconciliation.unknownJoinRequest ?? 0)
      + (reconciliation.phoneMismatch ?? 0)
      + (reconciliation.duplicateBlock ?? 0)
      + (reconciliation.invalidAccount ?? 0)
      + (reconciliation.manualReview ?? 0)
      + (reconciliation.errors ?? 0)
    : 0;
  const pendingHumanHandoff = (health?.pendingHumanHandoff ?? 0)
    + observability.needsAttention.filter((item) => item.eventType === "human_handoff").length;
  const checks = [
    ["WhatsApp connected", snapshot.agent?.whatsappConnected],
    ["Main group reachable", health?.mainGroupReachable],
    ["Guardian group reachable", health?.guardianGroupReachable],
    ["Convex reachable", health?.convexReachable],
  ] as const;
  const timestamps = [
    ["Community summary", health?.lastCommunitySummaryAt],
    ["Onboarding cron", health?.lastOnboardingCronAt],
    ["Ops digest", health?.lastOpsDigestAt],
    ["Daily Ops closing", health?.lastDailyOpsAt],
    ["Join request", health?.lastJoinRequestAt],
    ["Website sync", health?.lastWebsiteSyncAt],
  ] as const;
  const dmTimestamps = [
    ["Last inbound DM", health?.lastInboundDmAt],
    ["Last routed DM", health?.lastRoutedDmAt],
    ["Last classified DM", health?.lastClassifiedDmAt],
    ["Last telemetry write", health?.lastTelemetryWriteAt],
    ["Last bot response", health?.lastBotResponseAt],
    ["Last human-handled DM", health?.lastHumanHandledDmAt],
    ["Last human handoff", health?.lastHumanHandoffAt],
    ["Last processed DM", health?.lastProcessedDmAt],
  ] as const;
  return (
    <section className="soft-card p-5">
      <p className="eyebrow">Hermes Ops Health</p>
      <h2 className="mt-1 text-xl font-bold text-[var(--ink)]">Runtime dan dependensi</h2>
      <div className="mt-4 grid gap-2 sm:grid-cols-2">
        {checks.map(([label, value]) => (
          <HealthRow
            key={label}
            label={label}
            value={value}
            falseText={label === "WhatsApp connected" ? "Paused / Disconnected" : "Unavailable"}
          />
        ))}
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <MetaItem label="Connected WhatsApp Account" value={health?.connectedWhatsAppAccount ?? "Unknown"} />
        <HealthRow label="Main group admin" value={health?.mainGroupAdmin} trueText="Yes" falseText="No" />
        <HealthRow label="WhatsApp identity match" value={health?.whatsappIdentityMatch} trueText="Yes" falseText="No" />
        <MetaItem label="Private DM pipeline" value={health?.dmPipelineStatus ?? "Unknown"} />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetaItem label="Welcome Guard" value={welcomeGuard?.status ?? "Unknown"} />
        <HealthRow label="Welcome listener" value={welcomeGuard?.listenerRegistered} trueText="Registered" falseText="Disabled" />
        <MetaItem label="Last welcome event" value={welcomeGuard?.lastEventAt ? formatRelativeTime(welcomeGuard.lastEventAt) : "Never"} />
        <MetaItem label="Last welcome sent" value={welcomeGuard?.lastWelcomeSentAt ? formatRelativeTime(welcomeGuard.lastWelcomeSentAt) : "Never"} />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetaItem label="Community Summary Worker" value={communitySummary?.status ?? "Unknown"} />
        <MetaItem label="Summary timezone" value={communitySummary?.timezone ?? "Unknown"} />
        <MetaItem label="Last summary generated" value={communitySummary?.lastGeneratedAt ? formatRelativeTime(communitySummary.lastGeneratedAt) : "Never"} />
        <MetaItem label="Last summary delivered" value={communitySummary?.lastDeliveredAt ? formatRelativeTime(communitySummary.lastDeliveredAt) : "Never"} />
        <MetaItem label="Next summary run" value={communitySummary?.nextRunAt ? formatRelativeTime(communitySummary.nextRunAt) : "Unknown"} />
        <MetaItem label="Summary delivery error" value={communitySummary?.lastDeliveryError ?? "None"} />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {timestamps.map(([label, value]) => <MetaItem key={label} label={label} value={value ? formatRelativeTime(value) : "Never"} />)}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {dmTimestamps.map(([label, value]) => <MetaItem key={label} label={label} value={value ? formatRelativeTime(value) : "Never"} />)}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricTile label="Pending DM" value={health?.pendingDmCount ?? 0} />
        <MetricTile label="Processing DM" value={health?.processingDmCount ?? 0} />
        <MetricTile label="Failed DM" value={health?.failedDmCount ?? 0} />
        <MetricTile label="Last processed DM" value={health?.lastProcessedDmAt ? formatRelativeTime(health.lastProcessedDmAt) : "Never"} />
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <MetaItem label="Chatbot Reply" value={health?.replyEnabled ? "Enabled" : "Disabled"} />
        <MetaItem label="AI Fallback" value={health?.aiFallbackEnabled ? "Enabled" : "Disabled"} />
        <MetaItem label="Invitation Automation" value={health?.invitationAutomationEnabled ? "Enabled" : "Disabled"} />
        <MetaItem label="Join Approval" value={health?.autoJoinApprovalEnabled ? "Enabled" : "Disabled"} />
        <MetaItem label="Reconciliation Write" value={health?.reconciliationWriteEnabled ? "Enabled" : "Disabled"} />
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetaItem label="Classification Cache Hits" value={String(health?.classificationCacheHits ?? 0)} />
        <MetaItem label="Learned Pattern Matches" value={String(health?.learnedPatternMatches ?? 0)} />
      </div>
      <p className="mt-4 text-xs text-[var(--ink-muted)]">
        Private DM pipeline: {health?.dmPipelineStatus ?? "Unknown"}
      </p>
      <div className="mt-5 border-t border-[var(--line)] pt-5">
        <p className="eyebrow">Reconciliation</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetricTile label="Website Pending" value={reconciliation?.websitePending ?? 0} />
          <MetricTile label="WhatsApp Pending Requests" value={reconciliation?.whatsappPendingRequests ?? 0} />
          <MetricTile label="Safe Matches" value={reconciliation?.safeJoinMatch ?? 0} />
          <MetricTile label="Waiting For Member" value={reconciliation?.waitingForMember ?? 0} />
          <MetricTile label="Waiting Eligibility" value={reconciliation?.waitingEligibility ?? 0} />
          <MetricTile label="Web Sync Candidates" value={reconciliation?.alreadyJoinedWebStale ?? 0} />
          <MetricTile label="Needs Attention" value={reconciliationNeedsAttention} />
          <MetricTile label="Eligible Backlog" value={reconciliation?.eligibleBacklog ?? 0} />
          <MetricTile label="Processed This Run" value={reconciliation?.processedThisRun ?? 0} />
          <MetricTile label="Remaining" value={reconciliation?.remaining ?? 0} />
          <MetricTile label="Would Update" value={reconciliation?.wouldUpdate ?? 0} />
          <MetricTile label="Updated" value={reconciliation?.updated ?? 0} />
          <MetricTile label="Unauthorized Removed" value={reconciliation?.removed ?? 0} />
          <MetricTile label="Privileged Excluded" value={reconciliation?.privilegedExcluded ?? 0} />
          <MetricTile label="Held" value={reconciliation?.held ?? 0} />
          <MetricTile label="Errors" value={reconciliation?.errors ?? 0} />
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <MetaItem label="Last Scan" value={reconciliation?.lastScanAt ? formatRelativeTime(reconciliation.lastScanAt) : "Never"} />
          <MetaItem label="Mode" value={reconciliation?.dryRun === false ? "Live" : "Dry Run"} />
          <MetaItem label="Evaluated" value={String(reconciliation?.evaluated ?? 0)} />
          <MetaItem label="Batch Limit" value={String(health?.batchLimit ?? 10)} />
        </div>
        <a className="mt-3 inline-block text-sm font-semibold text-[var(--accent)] underline" href="/admin/member-verification">
          Buka Member Verification untuk kasus yang perlu admin
        </a>
      </div>
      <p className="mt-4 text-xs text-[var(--ink-muted)]">Pending human handoff: {pendingHumanHandoff}</p>
    </section>
  );
}

function HealthRow({
  label,
  value,
  trueText = "Connected",
  falseText = "Unavailable",
}: {
  label: string;
  value: boolean | null | undefined;
  trueText?: string;
  falseText?: string;
}) {
  const text = value === true ? trueText : value === false ? falseText : "Unknown";
  const Icon = value === true ? CheckCircle2 : value === false ? XCircle : Clock3;
  return <div className="flex items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3 text-sm"><span className="text-[var(--ink-muted)]">{label}</span><span className="flex items-center gap-1.5 font-semibold text-[var(--ink-secondary)]"><Icon className="h-3.5 w-3.5" aria-hidden />{text}</span></div>;
}

function EmptyOps({ text }: { text: string }) {
  return <p className="mt-4 rounded-xl border border-dashed border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm text-[var(--ink-muted)]">{text}</p>;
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

      <OpsOverview period={period} />
      <WebSystemStatus snapshot={snapshot} />
      <AssistantPerformance
        periods={observability.periods}
        periodKey={periodKey}
        onPeriodChange={setPeriodKey}
      />
      <TopMemberIntents intents={observability.topIntents} />
      <OnboardingOperations period={period} />
      <NeedsAttention items={observability.needsAttention} />
      <LearningSuggestions
        suggestions={observability.learningSuggestions}
        pendingPattern={pendingPattern}
        onUpdate={updatePattern}
      />
      <ResponseQuality quality={observability.responseQuality} />
      <HermesHealth snapshot={snapshot} />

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
