import {
  AlertTriangle,
  CheckCircle2,
  Clock3,
  Lightbulb,
  MessageCircle,
  Send,
  ShieldAlert,
  UserRound,
  XCircle,
} from "lucide-react";
import { formatRelativeTime } from "@/lib/relative-time";
import type { HermesOpsPeriod, HermesOpsSnapshot } from "@/lib/hermes-ops";
import {
  EmptyOps,
  HealthGroup,
  HealthRow,
  MetaItem,
  MetricTile,
  OverviewItem,
} from "./HermesOpsPrimitives";

export function OpsOverview({ period }: { period: HermesOpsPeriod }) {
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

export function WebsiteSystem({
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

export function AssistantPerformance({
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

export function TopMemberIntents({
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

export function OnboardingOperations({ period }: { period: HermesOpsPeriod }) {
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

export function NeedsAttention({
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

export function LearningSuggestions({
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

export function ResponseQuality({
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
