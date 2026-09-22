import { ConvexError, v } from "convex/values";
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { requireAdmin, requireAdminCapability } from "./admin_auth";
import {
  HERMES_AGENT_ID,
  getHermesFeatureDefinition,
  getHermesHeartbeatAgeMs,
  getHermesRuntimeHealth,
  resolveHermesFeatureState,
} from "./hermesOpsModel";
import { evaluateCommunityInviteRecipient } from "./communityInvites";

declare const process: { env: Record<string, string | undefined> };

const HEARTBEAT_AUTH_ERROR = "Hermes heartbeat ditolak.";
const MAX_SHORT_VALUE = 160;
const MAX_EVENT_MESSAGE = 240;
const MAX_CAPABILITIES = 20;
const OUTBOUND_LEASE_MS = 90_000;
const OUTBOUND_MAX_ATTEMPTS = 6;
const OUTBOUND_RETRY_DELAYS_MS = [30_000, 120_000, 300_000, 900_000, 1_800_000] as const;
const CONTROLLED_TEST_DEDUPE_KEY = "hermes-admin-bridge-test-v1";
const OUTBOUND_BATCH_MAX_SIZE = 20;
const OUTBOUND_BATCH_LABELS: Record<string, string> = {
  member_pending_review: "Pending Review",
  join_claim_pending: "Join Claim",
  profile_update_pending: "Profile Update",
};
const TOURNAMENT_EVENT_PREFIX = "tournament_";
const INTERACTION_REPEAT_WINDOW_MS = 30 * 60 * 1000;
const MAX_OBSERVABILITY_ROWS = 5_000;
const MAX_PATTERN_EXAMPLES = 5;
const SUPPORTED_INTENTS = [
  "JOIN_PLP",
  "HOW_TO_JOIN",
  "ALREADY_REGISTERED",
  "CHECK_REGISTRATION_STATUS",
  "DID_NOT_RECEIVE_INVITE",
  "JOIN_REQUEST_PENDING",
  "GENERAL_PLP_FAQ",
  "ACKNOWLEDGEMENT",
  "UNKNOWN",
] as const;

const opsHealthValidator = v.object({
  mainGroupReachable: v.optional(v.boolean()),
  mainGroupAdmin: v.optional(v.boolean()),
  guardianGroupReachable: v.optional(v.boolean()),
  convexReachable: v.optional(v.boolean()),
  connectedWhatsAppAccount: v.optional(v.string()),
  whatsappIdentityMatch: v.optional(v.boolean()),
  welcomeGuard: v.optional(v.object({
    status: v.union(v.literal("Active"), v.literal("Disabled"), v.literal("Error")),
    listenerRegistered: v.boolean(),
    groupId: v.optional(v.string()),
    pendingParticipants: v.optional(v.number()),
    lastEventAt: v.optional(v.number()),
    lastWelcomeSentAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
  })),
  communitySummary: v.optional(v.object({
    registered: v.boolean(),
    enabled: v.boolean(),
    status: v.union(v.literal("Active"), v.literal("Disabled"), v.literal("Error")),
    schedule: v.optional(v.string()),
    timezone: v.optional(v.string()),
    sourceGroupId: v.optional(v.string()),
    deliveryTarget: v.optional(v.string()),
    lastScheduledRunAt: v.optional(v.number()),
    lastGeneratedAt: v.optional(v.number()),
    lastDeliveredAt: v.optional(v.number()),
    lastDeliveryError: v.optional(v.string()),
    nextRunAt: v.optional(v.number()),
    error: v.optional(v.string()),
  })),
  cleanup: v.optional(v.any()),
  healthObservedAt: v.optional(v.number()),
  lastCommunitySummaryAt: v.optional(v.number()),
  lastOnboardingCronAt: v.optional(v.number()),
  lastOpsDigestAt: v.optional(v.number()),
  lastDailyOpsAt: v.optional(v.number()),
  lastJoinRequestAt: v.optional(v.number()),
  lastWebsiteSyncAt: v.optional(v.number()),
  lastWebsiteCheckAt: v.optional(v.number()),
  lastMemberReminderAt: v.optional(v.number()),
  lastMemberReminderPeriod: v.optional(v.string()),
  pendingHumanHandoff: v.optional(v.number()),
  lastInboundDmAt: v.optional(v.number()),
  lastRoutedDmAt: v.optional(v.number()),
  lastClassifiedDmAt: v.optional(v.number()),
  lastTelemetryWriteAt: v.optional(v.number()),
  lastBotResponseAt: v.optional(v.number()),
  lastHumanHandledDmAt: v.optional(v.number()),
  lastHumanHandoffAt: v.optional(v.number()),
  lastProcessedDmAt: v.optional(v.number()),
  pendingDmCount: v.optional(v.number()),
  processingDmCount: v.optional(v.number()),
  failedDmCount: v.optional(v.number()),
  replyEnabled: v.optional(v.boolean()),
  aiFallbackEnabled: v.optional(v.boolean()),
  invitationAutomationEnabled: v.optional(v.boolean()),
  autoJoinApprovalEnabled: v.optional(v.boolean()),
  reconciliationWriteEnabled: v.optional(v.boolean()),
  batchLimit: v.optional(v.number()),
  reconciliationBatchLimit: v.optional(v.number()),
  invitationIntervalMs: v.optional(v.number()),
  classificationCacheHits: v.optional(v.number()),
  learnedPatternMatches: v.optional(v.number()),
  memberReminderSentCount: v.optional(v.number()),
  memberReminderSequence: v.optional(v.any()),
  membershipHygiene: v.optional(v.any()),
  runtimeVersion: v.optional(v.string()),
  reconciliation: v.optional(v.object({
    lastScanAt: v.optional(v.number()),
    dryRun: v.optional(v.boolean()),
    websitePending: v.optional(v.number()),
    whatsappPendingRequests: v.optional(v.number()),
    readyForOnboarding: v.optional(v.number()),
    waitingForMember: v.optional(v.number()),
    waitingEligibility: v.optional(v.number()),
    safeJoinMatch: v.optional(v.number()),
    alreadyJoinedWebStale: v.optional(v.number()),
    alreadyJoinedWebSyncRequired: v.optional(v.number()),
    unknownJoinRequest: v.optional(v.number()),
    phoneMismatch: v.optional(v.number()),
    duplicateBlock: v.optional(v.number()),
    invalidAccount: v.optional(v.number()),
    manualReview: v.optional(v.number()),
    evaluated: v.optional(v.number()),
    wouldUpdate: v.optional(v.number()),
    updated: v.optional(v.number()),
    held: v.optional(v.number()),
    errors: v.optional(v.number()),
    eligibleBacklog: v.optional(v.number()),
    processedThisRun: v.optional(v.number()),
    remaining: v.optional(v.number()),
    ordinaryParticipantsChecked: v.optional(v.number()),
    websiteMatched: v.optional(v.number()),
    unauthorizedOrdinaryParticipants: v.optional(v.number()),
    wouldRemove: v.optional(v.number()),
    removed: v.optional(v.number()),
    privilegedExcluded: v.optional(v.number()),
    ambiguousHeld: v.optional(v.number()),
    ambiguousTag: v.optional(v.number()),
    cleanupManualReview: v.optional(v.number()),
    noWebIdentity: v.optional(v.number()),
    phoneMismatchTagMatch: v.optional(v.number()),
    tagUpdateRequired: v.optional(v.number()),
  })),
  dmPipelineStatus: v.optional(v.union(
    v.literal("Healthy"),
    v.literal("Idle"),
    v.literal("Degraded"),
    v.literal("Error"),
  )),
  whatsappBridge: v.optional(v.any()),
});

const reportTypeValidator = v.union(
  v.literal("midday"),
  v.literal("daily"),
  v.literal("weekly"),
);

export type HermesOperationalEventType =
  | "member_pending_review"
  | "join_claim_pending"
  | "profile_update_pending";

type HermesOperationalEventInput = {
  eventType: HermesOperationalEventType;
  dedupeKey: string;
  displayName: string;
  deepLink: string;
};

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

function shortValue(value: string | undefined, field: string): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_SHORT_VALUE) {
    throw new ConvexError(`${field} Hermes tidak valid.`);
  }
  return trimmed;
}

function requiredShortValue(value: string, field: string): string {
  const normalized = shortValue(value, field);
  if (normalized) return normalized;
  throw new ConvexError(`${field} Hermes wajib diisi.`);
}

function normalizedCapabilities(value: string[] | undefined): string[] | undefined {
  if (value === undefined) return undefined;
  if (value.length > MAX_CAPABILITIES) {
    throw new ConvexError("Capabilities Hermes terlalu banyak.");
  }
  return [...new Set(value.map((capability) => requiredShortValue(capability, "capability")))];
}

async function writeEvent(
  ctx: MutationCtx,
  event: {
    agentId: string;
    eventType: string;
    category: string;
    status: string;
    targetType?: string;
    targetReference?: string;
    message?: string;
    createdAt: number;
    processedAt?: number;
  },
) {
  await ctx.db.insert("hermesEventLog", {
    ...event,
    message: event.message?.slice(0, MAX_EVENT_MESSAGE),
  });
}

function newestByUpdatedAt<T extends { updatedAt?: number }>(rows: T[]): T | undefined {
  return rows.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0];
}

function percentage(value: number, total: number): number {
  return total > 0 ? Math.round((value / total) * 1000) / 10 : 0;
}

function startOfJakartaDay(timestamp: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(timestamp);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(get("year"), get("month") - 1, get("day")) - 7 * 60 * 60 * 1000;
}

function reportPeriod(now: number, reportType: "midday" | "daily" | "weekly") {
  const today = startOfJakartaDay(now);
  if (reportType === "midday") return { start: today, end: today + 12 * 60 * 60 * 1000 };
  if (reportType === "daily") return { start: today - 24 * 60 * 60 * 1000, end: today };
  return { start: today - 7 * 24 * 60 * 60 * 1000, end: today };
}

function emptyIntentMetric(intent: string) {
  return {
    intent,
    count: 0,
    share: 0,
    resolutionRate: 0,
    humanHandoffCount: 0,
    repeatedQuestionCount: 0,
    botHandledCount: 0,
    humanHandledCount: 0,
    unresolvedCount: 0,
  };
}

function interactionDisposition(row: {
  handledBy?: string;
  botReplySuppressed?: boolean;
  humanHandoff: boolean;
  resolved?: boolean;
}): "BOT" | "HUMAN" | "HANDOFF" | "UNRESOLVED" {
  if (row.handledBy === "HUMAN" || row.botReplySuppressed) return "HUMAN";
  if (row.handledBy === "HANDOFF" || row.humanHandoff) return "HANDOFF";
  return row.resolved === true ? "BOT" : "UNRESOLVED";
}

function interactionMetrics(rows: Array<{
  createdAt: number;
  contactKey: string;
  intent: string;
  resolved?: boolean;
  humanHandoff: boolean;
  repeatedQuestion: boolean;
  confusedFollowup: boolean;
  handledBy?: string;
  botReplySuppressed?: boolean;
  aiFallbackUsed?: boolean;
  learnedPatternMatch?: boolean;
}>) {
  const intents = new Map(SUPPORTED_INTENTS.map((intent) => [intent, emptyIntentMetric(intent)]));
  for (const row of rows) {
    const intent = intents.get(row.intent as (typeof SUPPORTED_INTENTS)[number]) ?? intents.get("UNKNOWN")!;
    const disposition = interactionDisposition(row);
    intent.count += 1;
    if (disposition === "BOT") {
      intent.resolutionRate += 1;
      intent.botHandledCount += 1;
    } else if (disposition === "HUMAN") {
      intent.humanHandledCount += 1;
    } else if (disposition === "HANDOFF") {
      intent.humanHandoffCount += 1;
    } else {
      intent.unresolvedCount += 1;
    }
    if (row.repeatedQuestion) intent.repeatedQuestionCount += 1;
  }
  const total = rows.length;
  const dispositions = rows.map(interactionDisposition);
  const botHandled = dispositions.filter((value) => value === "BOT").length;
  const humanHandled = dispositions.filter((value) => value === "HUMAN").length;
  const humanHandoffs = dispositions.filter((value) => value === "HANDOFF").length;
  const unresolved = dispositions.filter((value) => value === "UNRESOLVED").length;
  const repeatedQuestions = rows.filter((row) => row.repeatedQuestion).length;
  const confusedFollowups = rows.filter((row) => row.confusedFollowup).length;
  const aiFallbackCalls = rows.filter((row) => row.aiFallbackUsed === true).length;
  const learnedPatternMatches = rows.filter((row) => row.learnedPatternMatch === true).length;
  const intentMetrics = [...intents.values()].map((metric) => ({
    ...metric,
    share: percentage(metric.count, total),
    resolutionRate: percentage(metric.resolutionRate, metric.botHandledCount + metric.unresolvedCount),
  }));
  return {
    totalConversations: total,
    uniqueMembers: new Set(rows.map((row) => row.contactKey)).size,
    automaticallyResolved: botHandled,
    botHandled,
    humanHandled,
    humanHandoffs,
    unresolved,
    unresolvedHumanHandoffs: rows.filter((row) => interactionDisposition(row) === "HANDOFF" && row.resolved !== true).length,
    humanHandoffRate: percentage(humanHandoffs, total),
    adminDeflectionRate: percentage(botHandled, total),
    resolutionRate: percentage(botHandled, total),
    unknownIntents: intentMetrics.find((metric) => metric.intent === "UNKNOWN")?.count ?? 0,
    repeatedQuestions,
    repeatedQuestionRate: percentage(repeatedQuestions, total),
    confusedFollowups,
    zeroAiConversations: total - aiFallbackCalls,
    aiFallbackCalls,
    aiFallbackRate: percentage(aiFallbackCalls, total),
    learnedPatternMatches,
    intentMetrics,
  };
}

function eventMetrics(rows: Array<{
  eventType: string;
  status: string;
  message?: string;
  metadata?: string;
  targetReference?: string;
  createdAt: number;
}>) {
  const count = (predicate: (row: (typeof rows)[number]) => boolean) => rows.filter(predicate).length;
  const inviteEvents = rows.filter((row) => row.eventType.startsWith("member.invite_"));
  const holdEvents = rows.filter((row) =>
    row.eventType === "member.join_held" ||
    row.eventType === "member.eligibility_manual_review" ||
    row.eventType === "member.invite_manual_review",
  );
  const holdReasonEvents = rows.filter((row) =>
    holdEvents.includes(row) ||
    row.eventType === "member.join_failed" ||
    row.eventType === "member.invite_failed",
  );
  const parseMetadata = (row: (typeof rows)[number]) => {
    try {
      const value = JSON.parse(row.metadata || "{}");
      return value && typeof value === "object" ? value as Record<string, unknown> : {};
    } catch {
      return {};
    }
  };
  const metadataDetails = (row: (typeof rows)[number]) => {
    const value = parseMetadata(row);
    if (typeof value.details !== "string") return value;
    try {
      const details = JSON.parse(value.details);
      return details && typeof details === "object"
        ? { ...value, ...(details as Record<string, unknown>) }
        : value;
    } catch {
      return value;
    }
  };
  const holdReason = (row: (typeof rows)[number]) => {
    const metadata = metadataDetails(row);
    const decision = String(metadata.decision || "").toLowerCase();
    const text = `${decision} ${row.message || ""}`.toLowerCase();
    if (text.includes("unknown") || text.includes("tidak ditemukan") || text.includes("dinormalisasi")) return "unknown number";
    if (text.includes("mismatch") || text.includes("berbeda") || text.includes("tidak cocok")) return "phone mismatch";
    if (text.includes("duplicate") || text.includes("lebih dari satu")) return "duplicate";
    if (text.includes("eligibility") || text.includes("berkeluarga") || text.includes("ambigu")) return "ambiguous eligibility";
    if (text.includes("rejected") || text.includes("banned") || text.includes("suspended")) return "rejected/banned";
    if (text.includes("sync")) return "synchronization issue";
    if (text.includes("website") || text.includes("verification")) return "website unavailable";
    return "other";
  };
  const holdReasons = new Map<string, number>();
  for (const row of holdReasonEvents) holdReasons.set(holdReason(row), (holdReasons.get(holdReason(row)) ?? 0) + 1);
  const firstInvites = inviteEvents.filter((row) => String(metadataDetails(row).kind || "") === "initial").length;
  const reminderInvites = inviteEvents.filter((row) => String(metadataDetails(row).kind || "").includes("reminder")).length;
  const candidateEvents = rows.filter((row) => row.eventType === "member.candidate_found");
  const candidateCount = candidateEvents.reduce((total, row) => {
    const value = Number(metadataDetails(row).count);
    return total + (Number.isFinite(value) && value >= 0 ? value : 1);
  }, 0);
  const onboarding = {
    candidatesFound: candidateCount,
    invitationsSent: count((row) => row.eventType === "member.invite_sent"),
    firstInvitations: firstInvites,
    reminderInvitations: reminderInvites,
    waitingEligibility: count((row) => row.eventType === "member.eligibility_manual_review"),
    // ponytail: event log has no per-member snapshot; subtract confirmed joins until a state projection exists.
    waitingToJoin: Math.max(
      0,
      count((row) => row.eventType === "member.invite_sent") -
        count((row) => row.eventType === "member.join_confirmed"),
    ),
    skippedCooldown: count(
      (row) =>
        row.eventType === "member.invite_skipped" &&
        String(metadataDetails(row).reason || "") === "cooldown",
    ),
    joined: count((row) => row.eventType === "member.join_confirmed"),
    expired: count((row) => row.eventType === "member.invite_expired"),
    invitationFailures: count((row) => row.eventType === "member.invite_failed"),
    manualReview: holdEvents.length,
    failed: count((row) => row.eventType === "member.invite_failed" || row.eventType === "member.join_failed"),
  };
  return {
    onboarding,
    joinRequests: {
      received: count((row) => row.eventType === "member.join_request_received"),
      autoApproved: count((row) => row.eventType === "member.join_auto_approved"),
      held: count((row) => row.eventType === "member.join_held"),
      failed: count((row) => row.eventType === "member.join_failed"),
      pendingSynchronization: count(
        (row) =>
          row.eventType === "member.join_failed" &&
          /sync|synchron|website/i.test(`${metadataDetails(row).decision || ""} ${row.message || ""}`),
      ),
    },
    holdReasons: [...holdReasons.entries()].map(([reason, count]) => ({ reason, count })),
    totalEvents: rows.length,
  };
}

function inWindow<T extends { createdAt: number }>(rows: T[], start: number, end: number): T[] {
  return rows.filter((row) => row.createdAt >= start && row.createdAt < end);
}

async function readOpsAnalytics(ctx: any, agentId: string, now: number) {
  const todayStart = startOfJakartaDay(now);
  const thirtyDayStart = todayStart - 30 * 24 * 60 * 60 * 1000;
  const [interactions, events, candidates] = await Promise.all([
    ctx.db
      .query("hermesChatInteractions")
      .withIndex("by_agentId_createdAt", (q: any) =>
        q.eq("agentId", agentId).gte("createdAt", thirtyDayStart),
      )
      .order("asc")
      .take(MAX_OBSERVABILITY_ROWS),
    ctx.db
      .query("hermesEventLog")
      .withIndex("by_agentId_createdAt", (q: any) =>
        q.eq("agentId", agentId).gte("createdAt", thirtyDayStart),
      )
      .order("asc")
      .take(MAX_OBSERVABILITY_ROWS),
    ctx.db
      .query("hermesLearningPatterns")
      .withIndex("by_agentId_state_updatedAt", (q: any) =>
        q.eq("agentId", agentId).eq("state", "CANDIDATE"),
      )
      .order("desc")
      .take(100),
  ]);
  const windows = {
    today: { start: todayStart, end: now },
    days7: { start: todayStart - 7 * 24 * 60 * 60 * 1000, end: now },
    days30: { start: thirtyDayStart, end: now },
  };
  const period = (window: { start: number; end: number }) => ({
    assistant: interactionMetrics(inWindow(interactions as Parameters<typeof interactionMetrics>[0], window.start, window.end)),
    operations: eventMetrics(inWindow(events as Parameters<typeof eventMetrics>[0], window.start, window.end)),
  });
  const periods = {
    today: period(windows.today),
    days7: period(windows.days7),
    days30: period(windows.days30),
  };
  const attentionEvents = events
    .filter((event: any) =>
      event.status === "warning" &&
      /invite_failed|join_held|join_failed|eligibility_manual_review|sync|handoff/i.test(event.eventType),
    )
    .slice(-30)
    .reverse()
    .map((event: any) => ({
      identity: event.targetReference ?? null,
      reason: event.message ?? event.eventType,
      timestamp: event.createdAt,
      status: event.status,
      eventType: event.eventType,
    }));
  const openHandoffs = interactions
    .filter((row: any) => interactionDisposition(row) === "HANDOFF" && row.resolved !== true)
    .slice(-30)
    .reverse()
    .map((row: any) => ({
      identity: row.memberId ?? row.phoneMasked ?? null,
      reason: row.responseStrategy || "Human handoff",
      timestamp: row.createdAt,
      status: "open",
      eventType: "human_handoff",
    }));
  const needsAttention = [...openHandoffs, ...attentionEvents].slice(0, 30);
  const topIntents = periods.days7.assistant.intentMetrics
    .filter((metric) => metric.count > 0)
    .sort((a, b) => b.count - a.count);
  const populated = periods.days30.assistant.intentMetrics.filter((metric) => metric.count > 0);
  const highestResolutionIntent = [...populated].sort((a, b) => b.resolutionRate - a.resolutionRate)[0] ?? null;
  const lowestResolutionIntent = [...populated].sort((a, b) => a.resolutionRate - b.resolutionRate)[0] ?? null;
  return {
    periods,
    topIntents,
    needsAttention,
    learningSuggestions: candidates.map((candidate: any) => ({
      patternId: candidate._id,
      suggestedIntent: candidate.suggestedIntent,
      occurrenceCount: candidate.occurrenceCount,
      representativeExamples: candidate.representativeExamples,
      confidence: candidate.confidence,
      state: candidate.state,
      updatedAt: candidate.updatedAt,
    })),
    responseQuality: {
      resolutionRate: periods.days30.assistant.resolutionRate,
      highestResolutionIntent: highestResolutionIntent
        ? { intent: highestResolutionIntent.intent, resolutionRate: highestResolutionIntent.resolutionRate }
        : null,
      lowestResolutionIntent: lowestResolutionIntent
        ? { intent: lowestResolutionIntent.intent, resolutionRate: lowestResolutionIntent.resolutionRate }
        : null,
      repeatedQuestions: periods.days30.assistant.repeatedQuestions,
      confusedFollowups: periods.days30.assistant.confusedFollowups,
      humanHandoffRate: periods.days30.assistant.humanHandoffRate,
    },
    reportWindow: (start: number, end: number) => ({
      assistant: interactionMetrics(inWindow(interactions as Parameters<typeof interactionMetrics>[0], start, end)),
      operations: eventMetrics(inWindow(events as Parameters<typeof eventMetrics>[0], start, end)),
    }),
  };
}

function reportPeriodLabel(reportType: "midday" | "daily" | "weekly") {
  return reportType === "midday" ? "12:10 WIB" : reportType === "daily" ? "00:10 WIB" : "Weekly";
}

function formatOpsReport(
  reportType: "midday" | "daily" | "weekly",
  period: { start: number; end: number },
  report: { assistant: ReturnType<typeof interactionMetrics>; operations: ReturnType<typeof eventMetrics> },
) {
  const assistant = report.assistant;
  const operations = report.operations;
  const onboarding = operations.onboarding;
  const joins = operations.joinRequests;
  const lines = [
    `📋 PAKLOGINPAKINTERN OPS • ${reportPeriodLabel(reportType)}`,
    `_Periode: ${new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium" }).format(period.start)}–${new Intl.DateTimeFormat("id-ID", { timeZone: "Asia/Jakarta", dateStyle: "medium" }).format(period.end - 1)}_`,
    "",
    "Member Onboarding",
    `- Candidates found: ${onboarding.candidatesFound}`,
    `- Invitations sent: ${onboarding.invitationsSent}`,
    `- Waiting eligibility: ${onboarding.waitingEligibility}`,
    `- Skipped by cooldown: ${onboarding.skippedCooldown}`,
    `- Invitation failures: ${onboarding.invitationFailures}`,
    "",
    "WhatsApp Assistant",
    `- Conversations handled: ${assistant.totalConversations}`,
    `- Join inquiries: ${assistant.intentMetrics.find((item) => item.intent === "JOIN_PLP")?.count ?? 0}`,
    `- Registration-status checks: ${assistant.intentMetrics.find((item) => item.intent === "CHECK_REGISTRATION_STATUS")?.count ?? 0}`,
    `- Missing-invite inquiries: ${assistant.intentMetrics.find((item) => item.intent === "DID_NOT_RECEIVE_INVITE")?.count ?? 0}`,
    `- Join-request-status inquiries: ${assistant.intentMetrics.find((item) => item.intent === "JOIN_REQUEST_PENDING")?.count ?? 0}`,
    `- FAQ handled: ${assistant.intentMetrics.find((item) => item.intent === "GENERAL_PLP_FAQ")?.count ?? 0}`,
    `- Unknown intent: ${assistant.unknownIntents}`,
    `- Bot handled: ${assistant.botHandled}`,
    `- Human handled: ${assistant.humanHandled}`,
    `- Human handoff: ${assistant.humanHandoffs}`,
    `- Unresolved: ${assistant.unresolved}`,
    `- Zero-AI conversations: ${assistant.zeroAiConversations}`,
    `- AI fallback calls: ${assistant.aiFallbackCalls}`,
    `- AI fallback rate: ${assistant.aiFallbackRate}%`,
    `- Learned pattern matches: ${assistant.learnedPatternMatches}`,
    "",
    "Join Requests",
    `- Requests received: ${joins.received}`,
    `- Auto-approved: ${joins.autoApproved}`,
    `- Held: ${joins.held}`,
    `- Failed: ${joins.failed}`,
    "",
    `Human Handoff: ${assistant.humanHandoffs}`,
    "",
    "Pending",
    `- Waiting to join: ${onboarding.waitingToJoin}`,
    `- Manual review: ${onboarding.manualReview}`,
    `- Failed invitation: ${onboarding.invitationFailures}`,
      `- Pending synchronization: ${joins.pendingSynchronization}`,
  ];
  if (reportType !== "midday") {
    lines.push(
      "",
      "Response Quality",
      `- Resolved automatically: ${assistant.automaticallyResolved}`,
      `- Admin Deflection Rate: ${assistant.adminDeflectionRate}%`,
      `- Resolution rate: ${assistant.resolutionRate}%`,
      `- Repeated question: ${assistant.repeatedQuestions}`,
      `- Confused follow-up: ${assistant.confusedFollowups}`,
      "",
      "Hold Reasons",
      ...operations.holdReasons.map((item: { reason: string; count: number }) => `- ${item.reason}: ${item.count}`),
      "",
      "Admin Action Required",
      `- Unresolved actionable cases: ${assistant.unresolvedHumanHandoffs + operations.joinRequests.held + operations.joinRequests.failed + operations.onboarding.invitationFailures}`,
    );
  }
  return lines.join("\n");
}

export async function enqueueHermesOperationalEvent(
  ctx: MutationCtx,
  input: HermesOperationalEventInput,
) {
  const dedupeKey = requiredShortValue(input.dedupeKey, "dedupeKey");
  const displayName = requiredShortValue(input.displayName, "displayName");
  const deepLink = requiredShortValue(input.deepLink, "deepLink");
  if (!deepLink.startsWith("/admin/")) {
    throw new ConvexError("Deep-link Hermes tidak valid.");
  }

  const existing = await ctx.db
    .query("hermesOutboundEvents")
    .withIndex("by_agentId_dedupeKey", (q) =>
      q.eq("agentId", HERMES_AGENT_ID).eq("dedupeKey", dedupeKey),
    )
    .first();
  if (existing) return { created: false as const, eventId: existing._id, status: existing.status };

  const flag = await ctx.db
    .query("hermesFeatureFlags")
    .withIndex("by_agentId_featureKey", (q) =>
      q.eq("agentId", HERMES_AGENT_ID).eq("featureKey", "admin_bridge"),
    )
    .order("desc")
    .first();
  const enabled = flag?.enabled === true;
  const status = enabled ? ("pending" as const) : ("suppressed" as const);
  const now = Date.now();
  const eventId = await ctx.db.insert("hermesOutboundEvents", {
    agentId: HERMES_AGENT_ID,
    eventType: input.eventType,
    category: "operations",
    dedupeKey,
    target: "admin_group",
    status,
    payload: { displayName, deepLink },
    payloadVersion: 1,
    createdAt: now,
    availableAt: now,
    leasedAt: 0,
    leaseExpiresAt: 0,
    leaseToken: "",
    attemptCount: 0,
  });
  await writeEvent(ctx, {
    agentId: HERMES_AGENT_ID,
    eventType: "admin_bridge_outbound",
    category: "delivery",
    status,
    targetType: "admin_group",
    targetReference: dedupeKey,
    message: enabled ? "Admin Bridge event queued" : "Admin Bridge disabled; event suppressed",
    createdAt: now,
  });
  return { created: true as const, eventId, status };
}

export const _recordHeartbeat = internalMutation({
  args: {
    agentId: v.string(),
    version: v.optional(v.string()),
    environment: v.optional(v.string()),
    capabilities: v.optional(v.array(v.string())),
    whatsappConnected: v.boolean(),
    queueDepth: v.optional(v.number()),
    activityType: v.optional(v.string()),
    runtimeStartedAt: v.optional(v.number()),
    opsHealth: v.optional(opsHealthValidator),
    tournamentOps: v.optional(
      v.object({
        enabled: v.boolean(),
        todayScheduled: v.number(),
        todayCompleted: v.number(),
        upcoming: v.number(),
        needsAttention: v.number(),
        nextReminderAt: v.optional(v.union(v.number(), v.null())),
        nextReminderLabel: v.optional(v.union(v.string(), v.null())),
        updatedAt: v.number(),
      }),
    ),
  },
  handler: async (ctx, args): Promise<{ ok: true; lastHeartbeatAt: number }> => {
    const agentId = requiredShortValue(args.agentId, "agentId");
    const version = shortValue(args.version, "version");
    const environment = shortValue(args.environment, "environment");
    const capabilities = normalizedCapabilities(args.capabilities);
    const activityType = shortValue(args.activityType, "activityType");
    if (
      args.queueDepth !== undefined &&
      (!Number.isInteger(args.queueDepth) || args.queueDepth < 0)
    ) {
      throw new ConvexError("queueDepth Hermes tidak valid.");
    }

    const now = Date.now();
    const rows = await ctx.db
      .query("hermesAgents")
      .withIndex("by_agentId", (q) => q.eq("agentId", agentId))
      .take(20);
    const current = newestByUpdatedAt(rows);
    for (const duplicate of rows) {
      if (duplicate._id !== current?._id) await ctx.db.delete(duplicate._id);
    }

    const next = {
      agentId,
      name: current?.name ?? (agentId === HERMES_AGENT_ID ? "Hermes Pak Login Pak" : agentId),
      environment: environment ?? current?.environment,
      version: version ?? current?.version,
      capabilities: capabilities ?? current?.capabilities,
      lastHeartbeatAt: now,
      whatsappConnected: args.whatsappConnected,
      queueDepth: args.queueDepth ?? current?.queueDepth,
      lastActivityAt: activityType ? now : current?.lastActivityAt,
      lastActivityType: activityType ?? current?.lastActivityType,
      runtimeStartedAt:
        args.runtimeStartedAt !== undefined && Number.isFinite(args.runtimeStartedAt)
          ? Math.min(Math.max(args.runtimeStartedAt, 0), now)
          : current?.runtimeStartedAt,
      opsHealth: args.opsHealth
        ? { ...(current?.opsHealth ?? {}), ...args.opsHealth }
        : current?.opsHealth,
      tournamentOps: args.tournamentOps ?? current?.tournamentOps,
      createdAt: current?.createdAt ?? now,
      updatedAt: now,
    };

    if (current) await ctx.db.patch(current._id, next);
    else await ctx.db.insert("hermesAgents", next);

    if (!current || current.whatsappConnected !== args.whatsappConnected) {
      await writeEvent(ctx, {
        agentId,
        eventType: args.whatsappConnected ? "whatsapp_connected" : "whatsapp_disconnected",
        category: "runtime",
        status: args.whatsappConnected ? "success" : "warning",
        targetType: "whatsapp",
        message: args.whatsappConnected ? "WhatsApp connected" : "WhatsApp disconnected",
        createdAt: now,
      });
    }
    if (activityType && activityType !== current?.lastActivityType) {
      await writeEvent(ctx, {
        agentId,
        eventType: activityType,
        category: "runtime",
        status: "success",
        targetType: "agent",
        message: "Hermes activity updated",
        createdAt: now,
      });
    }

    return { ok: true, lastHeartbeatAt: now };
  },
});

export const heartbeat = action({
  args: {
    secret: v.string(),
    agentId: v.string(),
    version: v.optional(v.string()),
    environment: v.optional(v.string()),
    capabilities: v.optional(v.array(v.string())),
    whatsappConnected: v.boolean(),
    queueDepth: v.optional(v.number()),
    activityType: v.optional(v.string()),
    runtimeStartedAt: v.optional(v.number()),
    opsHealth: v.optional(opsHealthValidator),
    tournamentOps: v.optional(
      v.object({
        enabled: v.boolean(),
        todayScheduled: v.number(),
        todayCompleted: v.number(),
        upcoming: v.number(),
        needsAttention: v.number(),
        nextReminderAt: v.optional(v.union(v.number(), v.null())),
        nextReminderLabel: v.optional(v.union(v.string(), v.null())),
        updatedAt: v.number(),
      }),
    ),
  },
  // Integration boundary: the external Hermes bridge should call this action
  // from its connection.update/health path after HERMES_HEARTBEAT_SECRET is
  // provisioned. The current worker lives outside this repository.
  handler: async (ctx, args): Promise<{ ok: true; lastHeartbeatAt: number }> => {
    const configuredSecret = process.env.HERMES_HEARTBEAT_SECRET;
    if (!configuredSecret || !constantTimeEqual(args.secret, configuredSecret)) {
      throw new ConvexError(HEARTBEAT_AUTH_ERROR);
    }

    return await ctx.runMutation(internal.hermesOps._recordHeartbeat, {
      agentId: args.agentId,
      version: args.version,
      environment: args.environment,
      capabilities: args.capabilities,
      whatsappConnected: args.whatsappConnected,
      queueDepth: args.queueDepth,
      activityType: args.activityType,
      runtimeStartedAt: args.runtimeStartedAt,
      opsHealth: args.opsHealth,
      tournamentOps: args.tournamentOps,
    });
  },
});

export const _enqueueTournamentEvent = internalMutation({
  args: {
    dedupeKey: v.string(),
    eventType: v.string(),
    message: v.string(),
    deepLink: v.string(),
    matchId: v.optional(v.string()),
    scheduleFingerprint: v.optional(v.string()),
    matchIds: v.optional(v.array(v.string())),
    scheduleFingerprints: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args): Promise<{
    created: boolean;
    eventId: Id<"hermesOutboundEvents">;
    status: string;
  }> => {
    const dedupeKey = requiredShortValue(args.dedupeKey, "dedupeKey");
    const eventType = requiredShortValue(args.eventType, "eventType");
    const message = args.message
      .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
      .trim();
    const deepLink = requiredShortValue(args.deepLink, "deepLink");
    const matchId = shortValue(args.matchId, "matchId");
    const scheduleFingerprint = shortValue(args.scheduleFingerprint, "scheduleFingerprint");
    const matchIds = args.matchIds?.map((value) => requiredShortValue(value, "matchId"));
    const scheduleFingerprints = args.scheduleFingerprints?.map((value) =>
      requiredShortValue(value, "scheduleFingerprint"),
    );
    if (!eventType.startsWith(TOURNAMENT_EVENT_PREFIX)) {
      throw new ConvexError("Event tournament Hermes tidak valid.");
    }
    if (!message || message.length > 4_096) throw new ConvexError("Pesan tournament Hermes tidak valid.");
    if (!deepLink.startsWith("/admin/")) throw new ConvexError("Deep-link Hermes tidak valid.");

    const existing = await ctx.db
      .query("hermesOutboundEvents")
      .withIndex("by_agentId_dedupeKey", (q) =>
        q.eq("agentId", HERMES_AGENT_ID).eq("dedupeKey", dedupeKey),
      )
      .first();
    if (existing) return { created: false as const, eventId: existing._id, status: existing.status };

    const observedMatchIds = matchIds?.length ? matchIds : matchId ? [matchId] : [];
    const observedFingerprints = scheduleFingerprints?.length
      ? scheduleFingerprints
      : scheduleFingerprint
        ? [scheduleFingerprint]
        : [];
    if (observedMatchIds.length > 0 && observedFingerprints.length > 0) {
      const candidates = await Promise.all(
        (["pending", "retry", "processing"] as const).map((status) =>
          ctx.db
            .query("hermesOutboundEvents")
            .withIndex("by_agentId_status_availableAt", (q) =>
              q.eq("agentId", HERMES_AGENT_ID).eq("status", status),
            )
            .take(100),
        ),
      );
      for (const row of candidates.flat()) {
        if (
          row.eventType.startsWith(TOURNAMENT_EVENT_PREFIX) &&
          (() => {
            const oldMatchIds = row.payload.matchIds ?? (row.payload.matchId ? [row.payload.matchId] : []);
            const oldFingerprints = row.payload.scheduleFingerprints ??
              (row.payload.scheduleFingerprint ? [row.payload.scheduleFingerprint] : []);
            return oldMatchIds.some((oldMatchId: string, index: number) => {
              const currentIndex = observedMatchIds.indexOf(oldMatchId);
              return currentIndex >= 0 && oldFingerprints[index] !== observedFingerprints[currentIndex];
            });
          })()
        ) {
          await ctx.db.patch(row._id, {
            status: "suppressed",
            availableAt: Date.now(),
            leaseExpiresAt: 0,
            leaseToken: "",
          });
        }
      }
    }

    const flag = await ctx.db
      .query("hermesFeatureFlags")
      .withIndex("by_agentId_featureKey", (q) =>
        q.eq("agentId", HERMES_AGENT_ID).eq("featureKey", "tournament_reminder"),
      )
      .order("desc")
      .first();
    const enabled = flag?.enabled === true;
    const status = enabled ? ("pending" as const) : ("suppressed" as const);
    const now = Date.now();
    const eventId = await ctx.db.insert("hermesOutboundEvents", {
      agentId: HERMES_AGENT_ID,
      eventType,
      category: "tournament",
      dedupeKey,
      target: "admin_group",
      status,
      payload: {
        displayName: "Tournament Ops",
        deepLink,
        message,
        matchId,
        scheduleFingerprint,
        matchIds: observedMatchIds.length ? observedMatchIds : undefined,
        scheduleFingerprints: observedFingerprints.length ? observedFingerprints : undefined,
      },
      payloadVersion: 2,
      createdAt: now,
      availableAt: now,
      leasedAt: 0,
      leaseExpiresAt: 0,
      leaseToken: "",
      attemptCount: 0,
    });
    await writeEvent(ctx, {
      agentId: HERMES_AGENT_ID,
      eventType: "tournament_outbound",
      category: "delivery",
      status,
      targetType: "admin_group",
      targetReference: dedupeKey,
      message: enabled ? "Tournament Ops event queued" : "Tournament Reminder disabled; event suppressed",
      createdAt: now,
    });
    return { created: true as const, eventId, status };
  },
});

export const enqueueTournamentEvent = action({
  args: {
    secret: v.string(),
    dedupeKey: v.string(),
    eventType: v.string(),
    message: v.string(),
    deepLink: v.string(),
    matchId: v.optional(v.string()),
    scheduleFingerprint: v.optional(v.string()),
    matchIds: v.optional(v.array(v.string())),
    scheduleFingerprints: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args): Promise<{
    created: boolean;
    eventId: Id<"hermesOutboundEvents">;
    status: string;
  }> => {
    const configuredSecret = process.env.HERMES_HEARTBEAT_SECRET;
    if (!configuredSecret || !constantTimeEqual(args.secret, configuredSecret)) {
      throw new ConvexError(HEARTBEAT_AUTH_ERROR);
    }
    return await ctx.runMutation(internal.hermesOps._enqueueTournamentEvent, {
      dedupeKey: args.dedupeKey,
      eventType: args.eventType,
      message: args.message,
      deepLink: args.deepLink,
      matchId: args.matchId,
      scheduleFingerprint: args.scheduleFingerprint,
      matchIds: args.matchIds,
      scheduleFingerprints: args.scheduleFingerprints,
    });
  },
});

export const _enqueueControlledTest = internalMutation({
  args: {},
  handler: async (ctx) => {
    const existing = await ctx.db
      .query("hermesOutboundEvents")
      .withIndex("by_agentId_dedupeKey", (q) =>
        q.eq("agentId", HERMES_AGENT_ID).eq("dedupeKey", CONTROLLED_TEST_DEDUPE_KEY),
      )
      .first();
    if (existing) return { created: false as const, eventId: existing._id, status: existing.status };

    // Explicit one-shot service test: fixed target/payload, idempotent key, and
    // deliberately independent of the Admin Bridge feature flag so the flag
    // remains OFF while the already-wired transport is proven end to end.
    const now = Date.now();
    const eventId = await ctx.db.insert("hermesOutboundEvents", {
      agentId: HERMES_AGENT_ID,
      eventType: "admin_bridge_test",
      category: "delivery",
      dedupeKey: CONTROLLED_TEST_DEDUPE_KEY,
      target: "admin_group",
      status: "pending",
      payload: { displayName: "Hermes Admin Bridge Test", deepLink: "/admin/hermes" },
      payloadVersion: 1,
      createdAt: now,
      availableAt: now,
      leasedAt: 0,
      leaseExpiresAt: 0,
      leaseToken: "",
      attemptCount: 0,
    });
    await writeEvent(ctx, {
      agentId: HERMES_AGENT_ID,
      eventType: "admin_bridge_test",
      category: "delivery",
      status: "pending",
      targetType: "admin_group",
      targetReference: CONTROLLED_TEST_DEDUPE_KEY,
      message: "Controlled Admin Bridge test queued",
      createdAt: now,
    });
    return { created: true as const, eventId, status: "pending" as const };
  },
});

export const enqueueControlledTest = action({
  args: { secret: v.string() },
  handler: async (ctx, args): Promise<{
    created: boolean;
    eventId: Id<"hermesOutboundEvents">;
    status: string;
  }> => {
    const configuredSecret = process.env.HERMES_HEARTBEAT_SECRET;
    if (!configuredSecret || !constantTimeEqual(args.secret, configuredSecret)) {
      throw new ConvexError(HEARTBEAT_AUTH_ERROR);
    }
    return await ctx.runMutation(internal.hermesOps._enqueueControlledTest, {});
  },
});

function normalizeOpsPhone(value: unknown): string | null {
  let digits = String(value ?? "").trim().replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  if (digits.startsWith("0")) digits = `62${digits.slice(1)}`;
  return /^62\d{8,13}$/.test(digits) ? digits : null;
}

async function hasActiveWebInvite(ctx: QueryCtx, profileId: Id<"profiles">) {
  const recipients = await ctx.db
    .query("notificationCampaignRecipients")
    .withIndex("by_profile_createdAt", (q) => q.eq("profileId", profileId))
    .order("desc")
    .take(25);
  const campaigns = await Promise.all(recipients.map((recipient) => ctx.db.get(recipient.campaignId)));
  return campaigns.some(
    (campaign) =>
      campaign &&
      campaign.type === "community_invite" &&
      ["queued", "sending", "completed"].includes(campaign.status) &&
      (campaign.expiresAt === undefined || campaign.expiresAt > Date.now()),
  );
}

async function readWebSystem(ctx: QueryCtx, now: number) {
  const todayStart = startOfJakartaDay(now);
  const [needsReview, allProfiles, privilegedAccess, settings, todayCampaigns, pendingClaims] =
    await Promise.all([
      ctx.db
        .query("profiles")
        .withIndex("by_memberStatus", (q) => q.eq("memberStatus", "needs_review"))
        .take(5_001),
      ctx.db.query("profiles").take(5_001),
      ctx.db
        .query("adminAccess")
        .withIndex("by_status", (q) => q.eq("status", "active"))
        .collect(),
      ctx.db
        .query("communityInviteSettings")
        .withIndex("by_key", (q) => q.eq("key", "community_invite"))
        .unique(),
      ctx.db
        .query("notificationCampaigns")
        .withIndex("by_createdAt", (q) => q.gte("createdAt", todayStart))
        .order("desc")
        .take(100),
      ctx.db
        .query("communityInviteJoinClaims")
        .withIndex("by_status_claimedAt", (q) => q.eq("status", "pending"))
        .take(5_001),
    ]);
  const privilegedIds = new Set(
    privilegedAccess
      .filter((row) => row.role === "admin" || row.role === "superadmin")
      .map((row) => row.clerkUserId)
      .filter(Boolean),
  );
  const ordinaryNeedsReview = needsReview.filter((profile) => !privilegedIds.has(profile.clerkUserId));
  const phoneCounts = new Map<string, number>();
  for (const profile of allProfiles) {
    const phone = normalizeOpsPhone(profile.whatsappName);
    if (phone) phoneCounts.set(phone, (phoneCounts.get(phone) ?? 0) + 1);
  }
  let eligibleForWebInvitation = 0;
  for (const profile of needsReview) {
    if (privilegedIds.has(profile.clerkUserId)) continue;
    const phone = normalizeOpsPhone(profile.whatsappName);
    if (phone && (phoneCounts.get(phone) ?? 0) > 1) continue;
    if (evaluateCommunityInviteRecipient(profile).status !== "eligible") continue;
    if (!(await hasActiveWebInvite(ctx, profile._id))) eligibleForWebInvitation += 1;
  }
  let invitedToday = 0;
  for (const campaign of todayCampaigns) {
    if (campaign.type !== "community_invite") continue;
    const recipients = await ctx.db
      .query("notificationCampaignRecipients")
      .withIndex("by_campaign", (q) => q.eq("campaignId", campaign._id))
      .take(5_001);
    invitedToday += recipients.filter(
      (recipient) => recipient.inboxCreatedAt !== undefined && recipient.inboxIdempotent !== true,
    ).length;
  }
  const dailyCampaign = todayCampaigns.find((campaign) =>
    campaign.idempotencyKey.startsWith("web-community-invite:"),
  );
  const lastRunAt = settings?.lastWebAutomationRunAt ?? dailyCampaign?.createdAt ?? null;
  const nextRunBase = todayStart + 12 * 60 * 60 * 1000;
  const nextRunAt = now < nextRunBase ? nextRunBase : nextRunBase + 24 * 60 * 60 * 1000;
  return {
    status: "Operational" as const,
    needsReviewCount: ordinaryNeedsReview.length,
    eligibleForWebInvitation,
    invitedToday,
    waitingForWhatsAppVerification: allProfiles.filter(
      (profile) =>
        !privilegedIds.has(profile.clerkUserId) &&
        profile.whatsappReconciliationState === "WAITING_WHATSAPP_RECONCILIATION",
    ).length,
    joinClaims: pendingClaims.length,
    invitationJob: {
      lastRunAt,
      nextRunAt,
      lastResult: settings?.lastWebAutomationResult ?? dailyCampaign?.status ?? null,
      campaignStatus: dailyCampaign?.status ?? null,
      batchLimit: 10,
    },
  };
}

export const getOps = query({
  args: {
    adminToken: v.string(),
    agentId: v.optional(v.string()),
    refreshKey: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "hermes_ops");
    const agentId = args.agentId?.trim() || HERMES_AGENT_ID;
    const now = Date.now();
    const agents = await ctx.db
      .query("hermesAgents")
      .withIndex("by_agentId", (q) => q.eq("agentId", agentId))
      .take(20);
    const agent = newestByUpdatedAt(agents);
    const flags = await ctx.db
      .query("hermesFeatureFlags")
      .withIndex("by_agentId", (q) => q.eq("agentId", agentId))
      .collect();
    const events = await ctx.db
      .query("hermesEventLog")
      .withIndex("by_agentId_createdAt", (q) => q.eq("agentId", agentId))
      .order("desc")
      .take(20);
    const observability = await readOpsAnalytics(ctx, agentId, now);
    const lastHeartbeatAt = agent?.lastHeartbeatAt;

    return {
      agent: agent
        ? {
            agentId: agent.agentId,
            name: agent.name,
            environment: agent.environment ?? null,
            version: agent.version ?? null,
            capabilities: agent.capabilities ?? [],
            lastHeartbeatAt: lastHeartbeatAt ?? null,
            whatsappConnected: agent.whatsappConnected ?? null,
            queueDepth: agent.queueDepth ?? null,
            lastActivityAt: agent.lastActivityAt ?? null,
            lastActivityType: agent.lastActivityType ?? null,
            runtimeStartedAt: agent.runtimeStartedAt ?? null,
            opsHealth: agent.opsHealth ?? null,
            tournamentOps: agent.tournamentOps ?? null,
          }
        : null,
      runtimeHealth: getHermesRuntimeHealth(lastHeartbeatAt, now),
      heartbeatAgeMs: getHermesHeartbeatAgeMs(lastHeartbeatAt, now),
      features: resolveHermesFeatureState(
        agentId,
        flags.map((flag) => ({
          featureKey: flag.featureKey,
          enabled: flag.enabled,
          updatedAt: flag.updatedAt,
        })),
        agent?.capabilities ?? [],
      ),
      events: events.map((event) => ({
        eventType: event.eventType,
        category: event.category,
        status: event.status,
        targetType: event.targetType ?? null,
        targetReference: event.targetReference ?? null,
        message: event.message ?? null,
        createdAt: event.createdAt,
        processedAt: event.processedAt ?? null,
        errorCode: event.errorCode ?? null,
        errorSummary: event.errorSummary ?? null,
      })),
      observability: {
        periods: observability.periods,
        topIntents: observability.topIntents,
        needsAttention: observability.needsAttention,
        learningSuggestions: observability.learningSuggestions,
        responseQuality: observability.responseQuality,
      },
      webSystem: await readWebSystem(ctx, now),
    };
  },
});

function normalizedPattern(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, "[url]")
    .replace(/\b(?:\+?62|0)\d{8,13}\b/g, "[number]")
    .replace(/[^\p{L}\p{N}\[\] ]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

function suggestedIntentForPattern(pattern: string): { intent: string; confidence: number } {
  if (/(request|pending|nunggu|menunggu|acc|approve|diacc|disetujui)/u.test(pattern)) {
    return { intent: "JOIN_REQUEST_PENDING", confidence: 0.86 };
  }
  if (/(link|undangan|invite|dapat|dapet|terima)/u.test(pattern)) {
    return { intent: "DID_NOT_RECEIVE_INVITE", confidence: 0.82 };
  }
  if (/(status|terdaftar|registrasi|pendaftaran|cek|check)/u.test(pattern)) {
    return { intent: "CHECK_REGISTRATION_STATUS", confidence: 0.8 };
  }
  if (/(cara|gimana|bagaimana|daftar|gabung|join|masuk)/u.test(pattern)) {
    return { intent: "HOW_TO_JOIN", confidence: 0.78 };
  }
  if (/(plp|komunitas|pak login pak)/u.test(pattern)) {
    return { intent: "GENERAL_PLP_FAQ", confidence: 0.72 };
  }
  return { intent: "UNKNOWN", confidence: 0.35 };
}

const recordInteractionArgs = {
  interactionId: v.string(),
  contactKey: v.string(),
  memberId: v.optional(v.string()),
  phoneMasked: v.optional(v.string()),
  intent: v.string(),
  confidence: v.number(),
  normalizedPattern: v.string(),
  responseStrategy: v.string(),
  resolved: v.optional(v.boolean()),
  humanHandoff: v.boolean(),
  handledBy: v.optional(v.union(
    v.literal("BOT"),
    v.literal("HUMAN"),
    v.literal("HANDOFF"),
  )),
  botReplySuppressed: v.optional(v.boolean()),
  humanHandledAt: v.optional(v.number()),
  botResponseAt: v.optional(v.number()),
  aiFallbackUsed: v.optional(v.boolean()),
  learnedPatternMatch: v.optional(v.boolean()),
  outcomeSignal: v.optional(v.union(v.literal("positive"), v.literal("confusion"))),
  recordCurrent: v.optional(v.boolean()),
};

export const _recordInteraction = internalMutation({
  args: recordInteractionArgs,
  handler: async (ctx, args) => {
    const interactionId = requiredShortValue(args.interactionId, "interactionId");
    const contactKey = requiredShortValue(args.contactKey, "contactKey");
    const rawIntent = requiredShortValue(args.intent, "intent");
    const intent = SUPPORTED_INTENTS.includes(rawIntent as (typeof SUPPORTED_INTENTS)[number])
      ? rawIntent
      : "UNKNOWN";
    const pattern = normalizedPattern(args.normalizedPattern);
    if (!pattern) throw new ConvexError("Pola interaksi Hermes wajib diisi.");
    if (!Number.isFinite(args.confidence) || args.confidence < 0 || args.confidence > 1) {
      throw new ConvexError("Confidence Hermes tidak valid.");
    }
    const handledBy = args.botReplySuppressed === true
      ? "HUMAN"
      : args.handledBy ?? (args.humanHandoff ? "HANDOFF" : "BOT");
    const now = Date.now();
    const recent = await ctx.db
      .query("hermesChatInteractions")
      .withIndex("by_agentId_contactKey_createdAt", (q) =>
        q.eq("agentId", HERMES_AGENT_ID).eq("contactKey", contactKey).gte("createdAt", now - INTERACTION_REPEAT_WINDOW_MS),
      )
      .order("desc")
      .take(10);
    const previous = recent.find((row) => row.interactionId !== interactionId);
    if (previous && args.outcomeSignal === "positive" && previous.resolved !== true) {
      await ctx.db.patch(previous._id, {
        resolved: true,
        resolvedAt: now,
        outcomeSource: "member_acknowledgement",
      });
    }
    if (previous && args.outcomeSignal === "confusion") {
      await ctx.db.patch(previous._id, {
        resolved: false,
        repeatedQuestion: true,
        confusedFollowup: true,
        outcomeSource: "member_confusion",
      });
    }

    const existing = await ctx.db
      .query("hermesChatInteractions")
      .withIndex("by_agentId_interactionId", (q) =>
        q.eq("agentId", HERMES_AGENT_ID).eq("interactionId", interactionId),
      )
      .first();
    if (existing) return { created: false as const, interactionId, candidate: false };
    if (args.recordCurrent === false) {
      return { created: false as const, interactionId, candidate: false, outcomeUpdated: Boolean(previous) };
    }

    const repeatedQuestion = Boolean(
      previous &&
      previous.intent === intent &&
      previous.resolved !== true &&
      intent !== "UNKNOWN",
    );
    if (repeatedQuestion) {
      await ctx.db.patch(previous!._id, {
        resolved: false,
        repeatedQuestion: true,
        confusedFollowup: previous!.confusedFollowup || false,
        outcomeSource: "repeated_intent",
      });
    }
    const resolved = args.outcomeSignal === "positive" ? true : args.resolved;
    const eventId = await ctx.db.insert("hermesChatInteractions", {
      agentId: HERMES_AGENT_ID,
      interactionId,
      contactKey,
      memberId: args.memberId ? shortValue(args.memberId, "memberId") : undefined,
      phoneMasked: args.phoneMasked ? shortValue(args.phoneMasked, "phoneMasked") : undefined,
      intent,
      confidence: args.confidence,
      normalizedPattern: pattern,
      responseStrategy: requiredShortValue(args.responseStrategy, "responseStrategy"),
      resolved,
      repeatedQuestion,
      humanHandoff: args.humanHandoff,
      confusedFollowup: args.outcomeSignal === "confusion",
      handledBy,
      botReplySuppressed: args.botReplySuppressed === true ? true : undefined,
      humanHandledAt: handledBy === "HUMAN" ? args.humanHandledAt ?? now : undefined,
      botResponseAt: handledBy === "BOT" ? args.botResponseAt : undefined,
      aiFallbackUsed: args.aiFallbackUsed === true ? true : undefined,
      learnedPatternMatch: args.learnedPatternMatch === true ? true : undefined,
      createdAt: now,
      resolvedAt: resolved === true ? now : undefined,
      outcomeSource: args.outcomeSignal === "positive" ? "member_acknowledgement" : undefined,
    });

    let candidate = false;
    const learningFlag = await ctx.db
      .query("hermesFeatureFlags")
      .withIndex("by_agentId_featureKey", (q) =>
        q.eq("agentId", HERMES_AGENT_ID).eq("featureKey", "chat_learning"),
      )
      .order("desc")
      .first();
    if (learningFlag?.enabled !== false && (intent === "UNKNOWN" || args.confidence < 0.75)) {
      const suggestion = suggestedIntentForPattern(pattern);
      // One candidate per suggested intent keeps related slang/typos together;
      // representativeExamples preserve the few phrases an admin needs to review.
      const patternKey = suggestion.intent;
      const patternRows = await ctx.db
        .query("hermesLearningPatterns")
        .withIndex("by_agentId_patternKey", (q) =>
          q.eq("agentId", HERMES_AGENT_ID).eq("patternKey", patternKey),
        )
        .take(10);
      const current = patternRows[0];
      const occurrenceCount = (current?.occurrenceCount ?? 0) + 1;
      const nextState = occurrenceCount >= 5 || current?.state === "CANDIDATE"
        ? "CANDIDATE"
        : current?.state ?? "OBSERVED";
      const examples = [...new Set([...(current?.representativeExamples ?? []), pattern])].slice(-MAX_PATTERN_EXAMPLES);
      if (current) {
        await ctx.db.patch(current._id, {
          occurrenceCount,
          representativeExamples: examples,
          state: nextState,
          lastSeenAt: now,
          updatedAt: now,
        });
        candidate = nextState === "CANDIDATE";
      } else {
        await ctx.db.insert("hermesLearningPatterns", {
          agentId: HERMES_AGENT_ID,
          patternKey,
          normalizedPattern: pattern,
          suggestedIntent: suggestion.intent,
          occurrenceCount,
          representativeExamples: examples,
          confidence: suggestion.confidence,
          state: nextState,
          firstSeenAt: now,
          lastSeenAt: now,
          updatedAt: now,
        });
        candidate = nextState === "CANDIDATE";
      }
    }
    return { created: true as const, interactionId, eventId, candidate, repeatedQuestion };
  },
});

export const recordInteraction = action({
  args: {
    secret: v.string(),
    ...recordInteractionArgs,
  },
  handler: async (ctx, args): Promise<unknown> => {
    const configuredSecret = process.env.HERMES_HEARTBEAT_SECRET;
    if (!configuredSecret || !constantTimeEqual(args.secret, configuredSecret)) {
      throw new ConvexError(HEARTBEAT_AUTH_ERROR);
    }
    return await ctx.runMutation(internal.hermesOps._recordInteraction, {
      interactionId: args.interactionId,
      contactKey: args.contactKey,
      memberId: args.memberId,
      phoneMasked: args.phoneMasked,
      intent: args.intent,
      confidence: args.confidence,
      normalizedPattern: args.normalizedPattern,
      responseStrategy: args.responseStrategy,
      resolved: args.resolved,
      humanHandoff: args.humanHandoff,
      handledBy: args.handledBy,
      botReplySuppressed: args.botReplySuppressed,
      humanHandledAt: args.humanHandledAt,
      botResponseAt: args.botResponseAt,
      aiFallbackUsed: args.aiFallbackUsed,
      learnedPatternMatch: args.learnedPatternMatch,
      outcomeSignal: args.outcomeSignal,
      recordCurrent: args.recordCurrent,
    });
  },
});

export const _reconcileHumanReply = internalMutation({
  args: {
    contactKey: v.string(),
    handledAt: v.number(),
  },
  handler: async (ctx, args) => {
    const row = await ctx.db
      .query("hermesChatInteractions")
      .withIndex("by_agentId_contactKey_createdAt", (q) =>
        q.eq("agentId", HERMES_AGENT_ID).eq("contactKey", args.contactKey).lte("createdAt", args.handledAt),
      )
      .order("desc")
      .first();
    if (!row) return { updated: false as const };
    if (row.handledBy === "HUMAN" && row.botReplySuppressed === true) {
      return { updated: false as const, interactionId: row.interactionId };
    }
    await ctx.db.patch(row._id, {
      handledBy: "HUMAN",
      botReplySuppressed: true,
      humanHandledAt: args.handledAt,
      outcomeSource: "human_reply",
    });
    await writeEvent(ctx, {
      agentId: HERMES_AGENT_ID,
      eventType: "dm_human_reply_reconciled",
      category: "onboarding",
      status: "success",
      targetType: "whatsapp_dm",
      targetReference: row.phoneMasked ?? row.interactionId,
      message: "Manual human reply reconciled; automated reply suppressed.",
      createdAt: args.handledAt,
    });
    return { updated: true as const, interactionId: row.interactionId };
  },
});

export const reconcileHumanReply = action({
  args: {
    secret: v.string(),
    contactKey: v.string(),
    handledAt: v.number(),
  },
  handler: async (ctx, args): Promise<unknown> => {
    const configuredSecret = process.env.HERMES_HEARTBEAT_SECRET;
    if (!configuredSecret || !constantTimeEqual(args.secret, configuredSecret)) {
      throw new ConvexError(HEARTBEAT_AUTH_ERROR);
    }
    return await ctx.runMutation(internal.hermesOps._reconcileHumanReply, {
      contactKey: args.contactKey,
      handledAt: args.handledAt,
    });
  },
});

export const _listActivePatterns = internalQuery({
  args: {},
  handler: async (ctx) =>
    await ctx.db
      .query("hermesLearningPatterns")
      .withIndex("by_agentId_state_updatedAt", (q) =>
        q.eq("agentId", HERMES_AGENT_ID).eq("state", "ACTIVE"),
      )
      .order("desc")
      .take(100),
});

export const listActivePatterns = action({
  args: { secret: v.string() },
  handler: async (ctx, args): Promise<unknown> => {
    const configuredSecret = process.env.HERMES_HEARTBEAT_SECRET;
    if (!configuredSecret || !constantTimeEqual(args.secret, configuredSecret)) {
      throw new ConvexError(HEARTBEAT_AUTH_ERROR);
    }
    const rows = await ctx.runQuery(internal.hermesOps._listActivePatterns, {});
    return rows
      .filter((row) =>
        SUPPORTED_INTENTS.includes(row.suggestedIntent as (typeof SUPPORTED_INTENTS)[number]) &&
        row.suggestedIntent !== "UNKNOWN",
      )
      .map((row) => ({
        suggestedIntent: row.suggestedIntent,
        normalizedPattern: row.normalizedPattern,
        representativeExamples: row.representativeExamples,
        confidence: row.confidence,
      }));
  },
});

export const approveLearningPattern = mutation({
  args: { adminToken: v.string(), patternId: v.id("hermesLearningPatterns") },
  handler: async (ctx, args) => {
    const admin = await requireAdminCapability(ctx, args.adminToken, "hermes_ops");
    const row = await ctx.db.get(args.patternId);
    if (!row || row.agentId !== HERMES_AGENT_ID) throw new ConvexError("Pattern Hermes tidak ditemukan.");
    if (row.state === "REJECTED") throw new ConvexError("Pattern yang ditolak tidak dapat diaktifkan.");
    if (
      !SUPPORTED_INTENTS.includes(row.suggestedIntent as (typeof SUPPORTED_INTENTS)[number]) ||
      row.suggestedIntent === "UNKNOWN"
    ) {
      throw new ConvexError("Pattern Hermes tidak memiliki intent aman untuk diaktifkan.");
    }
    const now = Date.now();
    await ctx.db.patch(row._id, {
      state: "ACTIVE",
      approvedAt: row.approvedAt ?? now,
      updatedAt: now,
      updatedByAdminId: admin.adminId,
    });
    await writeEvent(ctx, {
      agentId: HERMES_AGENT_ID,
      eventType: "learning_pattern_approved",
      category: "learning",
      status: "success",
      targetType: "learning_pattern",
      targetReference: row.patternKey,
      message: "Pattern bahasa disetujui dan diaktifkan.",
      createdAt: now,
    });
    return { ok: true, state: "ACTIVE" as const };
  },
});

export const rejectLearningPattern = mutation({
  args: { adminToken: v.string(), patternId: v.id("hermesLearningPatterns") },
  handler: async (ctx, args) => {
    const admin = await requireAdminCapability(ctx, args.adminToken, "hermes_ops");
    const row = await ctx.db.get(args.patternId);
    if (!row || row.agentId !== HERMES_AGENT_ID) throw new ConvexError("Pattern Hermes tidak ditemukan.");
    const now = Date.now();
    await ctx.db.patch(row._id, {
      state: "REJECTED",
      rejectedAt: now,
      updatedAt: now,
      updatedByAdminId: admin.adminId,
    });
    await writeEvent(ctx, {
      agentId: HERMES_AGENT_ID,
      eventType: "learning_pattern_rejected",
      category: "learning",
      status: "success",
      targetType: "learning_pattern",
      targetReference: row.patternKey,
      message: "Pattern bahasa ditolak dan tetap nonaktif.",
      createdAt: now,
    });
    return { ok: true, state: "REJECTED" as const };
  },
});

export const _getOpsReport = internalQuery({
  args: { reportType: reportTypeValidator },
  handler: async (ctx, args) => {
    const now = Date.now();
    const period = reportPeriod(now, args.reportType);
    const analytics = await readOpsAnalytics(ctx, HERMES_AGENT_ID, now);
    const report = analytics.reportWindow(period.start, period.end);
    return {
      reportType: args.reportType,
      period,
      message: formatOpsReport(args.reportType, period, report),
      metrics: report,
    };
  },
});

export const getOpsReport = action({
  args: { secret: v.string(), reportType: reportTypeValidator },
  handler: async (ctx, args): Promise<unknown> => {
    const configuredSecret = process.env.HERMES_HEARTBEAT_SECRET;
    if (!configuredSecret || !constantTimeEqual(args.secret, configuredSecret)) {
      throw new ConvexError(HEARTBEAT_AUTH_ERROR);
    }
    return await ctx.runQuery(internal.hermesOps._getOpsReport, { reportType: args.reportType });
  },
});

export const _recordReportDelivery = internalMutation({
  args: { reportType: reportTypeValidator, deliveredAt: v.optional(v.number()) },
  handler: async (ctx, args) => {
    const rows = await ctx.db
      .query("hermesAgents")
      .withIndex("by_agentId", (q) => q.eq("agentId", HERMES_AGENT_ID))
      .take(20);
    const current = newestByUpdatedAt(rows);
    const deliveredAt = args.deliveredAt ?? Date.now();
    if (current) {
      const opsHealth = { ...(current.opsHealth ?? {}), convexReachable: true };
      if (args.reportType === "midday") opsHealth.lastOpsDigestAt = deliveredAt;
      if (args.reportType === "daily") opsHealth.lastDailyOpsAt = deliveredAt;
      await ctx.db.patch(current._id, { opsHealth, updatedAt: deliveredAt });
    }
    await writeEvent(ctx, {
      agentId: HERMES_AGENT_ID,
      eventType: `${args.reportType}_ops_report_delivered`,
      category: "reporting",
      status: "success",
      targetType: "admin_group",
      message: "PakLoginPakIntern Ops report delivered.",
      createdAt: deliveredAt,
      processedAt: deliveredAt,
    });
    return { ok: true, deliveredAt };
  },
});

export const recordReportDelivery = action({
  args: { secret: v.string(), reportType: reportTypeValidator, deliveredAt: v.optional(v.number()) },
  handler: async (ctx, args): Promise<unknown> => {
    const configuredSecret = process.env.HERMES_HEARTBEAT_SECRET;
    if (!configuredSecret || !constantTimeEqual(args.secret, configuredSecret)) {
      throw new ConvexError(HEARTBEAT_AUTH_ERROR);
    }
    return await ctx.runMutation(internal.hermesOps._recordReportDelivery, {
      reportType: args.reportType,
      deliveredAt: args.deliveredAt,
    });
  },
});

export const setFeatureEnabled = mutation({
  args: {
    adminToken: v.string(),
    agentId: v.string(),
    featureKey: v.string(),
    enabled: v.boolean(),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminCapability(ctx, args.adminToken, "hermes_ops");
    const agentId = requiredShortValue(args.agentId, "agentId");
    const featureKey = requiredShortValue(args.featureKey, "featureKey");
    const definition = getHermesFeatureDefinition(featureKey);
    if (!definition) throw new ConvexError("Fitur Hermes tidak dikenal.");
    const agentRows = await ctx.db
      .query("hermesAgents")
      .withIndex("by_agentId", (q) => q.eq("agentId", agentId))
      .take(20);
    const agent = newestByUpdatedAt(agentRows);
    const workerSupportsFeature =
      (featureKey === "admin_bridge" && agent?.capabilities?.includes("admin_bridge")) ||
      (featureKey === "tournament_reminder" && agent?.capabilities?.includes("tournament_reminder"));
    if (!definition.available && !workerSupportsFeature) {
      throw new ConvexError("Fitur Hermes belum terhubung.");
    }

    const now = Date.now();
    const rows = await ctx.db
      .query("hermesFeatureFlags")
      .withIndex("by_agentId_featureKey", (q) =>
        q.eq("agentId", agentId).eq("featureKey", featureKey),
      )
      .take(20);
    const current = newestByUpdatedAt(rows);
    for (const duplicate of rows) {
      if (duplicate._id !== current?._id) await ctx.db.delete(duplicate._id);
    }

    const patch = {
      agentId,
      featureKey,
      enabled: args.enabled,
      updatedAt: now,
      updatedByAdminId: admin.adminId,
    };
    if (current) await ctx.db.patch(current._id, patch);
    else await ctx.db.insert("hermesFeatureFlags", patch);

    await writeEvent(ctx, {
      agentId,
      eventType: "feature_updated",
      category: "control",
      status: "success",
      targetType: "feature",
      targetReference: featureKey,
      message: `${definition.label}: ${args.enabled ? "enabled" : "disabled"}`,
      createdAt: now,
    });

    return { ok: true, featureKey, enabled: args.enabled };
  },
});

function retryDelayMs(attemptCount: number) {
  return OUTBOUND_RETRY_DELAYS_MS[Math.min(Math.max(attemptCount - 1, 0), OUTBOUND_RETRY_DELAYS_MS.length - 1)];
}

function safeErrorSummary(value: string | undefined) {
  return value?.replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, MAX_EVENT_MESSAGE);
}

function batchDeliveryMeta(args: {
  batchDeliveryId?: string;
  batchSize?: number;
  batchIndex?: number;
}) {
  const batchDeliveryId = shortValue(args.batchDeliveryId, "batchDeliveryId");
  const batchSize = args.batchSize;
  const batchIndex = args.batchIndex;
  const hasBatchField =
    batchDeliveryId !== undefined || batchSize !== undefined || batchIndex !== undefined;
  if (!hasBatchField) return undefined;
  if (
    !batchDeliveryId ||
    typeof batchSize !== "number" ||
    !Number.isInteger(batchSize) ||
    batchSize < 2 ||
    batchSize > OUTBOUND_BATCH_MAX_SIZE ||
    typeof batchIndex !== "number" ||
    !Number.isInteger(batchIndex) ||
    batchIndex < 0 ||
    batchIndex >= batchSize
  ) {
    throw new ConvexError("Metadata batch Hermes tidak valid.");
  }
  return {
    batchDeliveryId,
    batchSize,
    batchIndex,
  };
}

function batchDeliveryMessage(eventType: string, batchSize: number, status: string) {
  const label = OUTBOUND_BATCH_LABELS[eventType] ?? "Admin Bridge";
  if (status === "delivered") return `${label} batch sent · ${batchSize} events · Delivered`;
  if (status === "failed") return `${label} batch failed · ${batchSize} events · Failed`;
  return `${label} batch failed · ${batchSize} events · Retry scheduled`;
}

function outboundProjection(row: {
  _id: Id<"hermesOutboundEvents">;
  eventType: string;
  target: string;
  status: string;
  payload: {
    displayName: string;
    deepLink: string;
    message?: string;
    matchId?: string;
    scheduleFingerprint?: string;
    matchIds?: string[];
    scheduleFingerprints?: string[];
  };
  payloadVersion: number;
  attemptCount: number;
  createdAt: number;
}) {
  return {
    eventId: row._id,
    eventType: row.eventType,
    target: row.target,
    status: row.status,
    payload: row.payload,
    payloadVersion: row.payloadVersion,
    attemptCount: row.attemptCount,
    createdAt: row.createdAt,
  };
}

export const _claimOutbound = internalMutation({
  args: {
    agentId: v.string(),
    leaseToken: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const agentId = requiredShortValue(args.agentId, "agentId");
    const leaseToken = requiredShortValue(args.leaseToken, "leaseToken");
    const limit = args.limit ?? 10;
    if (!Number.isInteger(limit) || limit < 1 || limit > 20) {
      throw new ConvexError("Limit outbound Hermes tidak valid.");
    }

    const now = Date.now();
    const expired = await ctx.db
      .query("hermesOutboundEvents")
      .withIndex("by_agentId_status_leaseExpiresAt", (q) =>
        q.eq("agentId", agentId).eq("status", "processing").lt("leaseExpiresAt", now),
      )
      .take(20);
    for (const row of expired) {
      await ctx.db.patch(row._id, {
        status: "retry",
        availableAt: now,
        leaseExpiresAt: 0,
        leaseToken: "",
        lastErrorCode: "lease_expired",
        lastErrorSummary: "Worker lease expired",
      });
    }

    const [pending, retry] = await Promise.all([
      ctx.db
        .query("hermesOutboundEvents")
        .withIndex("by_agentId_status_availableAt", (q) =>
          q.eq("agentId", agentId).eq("status", "pending").lte("availableAt", now),
        )
        .take(limit),
      ctx.db
        .query("hermesOutboundEvents")
        .withIndex("by_agentId_status_availableAt", (q) =>
          q.eq("agentId", agentId).eq("status", "retry").lte("availableAt", now),
        )
        .take(limit),
    ]);
    const tournamentFlag = await ctx.db
      .query("hermesFeatureFlags")
      .withIndex("by_agentId_featureKey", (q) =>
        q.eq("agentId", HERMES_AGENT_ID).eq("featureKey", "tournament_reminder"),
      )
      .order("desc")
      .first();
    const candidates: (typeof pending)[number][] = [];
    for (const row of [...pending, ...retry]) {
      if (row.eventType.startsWith(TOURNAMENT_EVENT_PREFIX) && tournamentFlag?.enabled !== true) {
        await ctx.db.patch(row._id, {
          status: "suppressed",
          availableAt: now,
          leaseExpiresAt: 0,
          leaseToken: "",
        });
        continue;
      }
      candidates.push(row);
    }
    const selected = candidates
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(0, limit);
    const leaseExpiresAt = now + OUTBOUND_LEASE_MS;
    for (const row of selected) {
      await ctx.db.patch(row._id, {
        status: "processing",
        leasedAt: now,
        leaseExpiresAt,
        leaseToken,
        attemptCount: row.attemptCount + 1,
        lastAttemptAt: now,
      });
    }
    return selected.map((row) =>
      outboundProjection({
        ...row,
        status: "processing",
        attemptCount: row.attemptCount + 1,
      }),
    );
  },
});

export const _ackOutbound = internalMutation({
  args: {
    agentId: v.string(),
    eventId: v.id("hermesOutboundEvents"),
    leaseToken: v.string(),
    delivered: v.boolean(),
    errorCode: v.optional(v.string()),
    errorSummary: v.optional(v.string()),
    batchDeliveryId: v.optional(v.string()),
    batchSize: v.optional(v.number()),
    batchIndex: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const agentId = requiredShortValue(args.agentId, "agentId");
    const leaseToken = requiredShortValue(args.leaseToken, "leaseToken");
    const batch = batchDeliveryMeta(args);
    const row = await ctx.db.get(args.eventId);
    if (!row || row.agentId !== agentId) throw new ConvexError("Outbound Hermes tidak ditemukan.");
    if (row.status === "delivered") return { ok: true as const, status: "delivered" as const };
    if (row.status !== "processing" || row.leaseToken !== leaseToken) {
      throw new ConvexError("Hermes outbound lease tidak valid.");
    }

    const now = Date.now();
    if (args.delivered) {
      await ctx.db.patch(row._id, {
        status: "delivered",
        deliveredAt: now,
        leaseExpiresAt: 0,
        leaseToken: "",
        lastErrorCode: undefined,
        lastErrorSummary: undefined,
      });
      if (!batch || batch.batchIndex === 0) {
        await writeEvent(ctx, {
          agentId,
          eventType: "admin_bridge_delivery",
          category: "delivery",
          status: "delivered",
          targetType: row.target,
          targetReference: batch?.batchDeliveryId ?? row.dedupeKey,
          message: batch
            ? batchDeliveryMessage(row.eventType, batch.batchSize, "delivered")
            : "Admin Bridge delivery sent",
          createdAt: now,
        });
      }
      return { ok: true as const, status: "delivered" as const };
    }

    const errorCode = safeErrorSummary(args.errorCode) ?? "delivery_failed";
    const errorSummary = safeErrorSummary(args.errorSummary) ?? "Admin Bridge delivery failed";
    const terminal = row.attemptCount >= OUTBOUND_MAX_ATTEMPTS;
    const status = terminal ? ("failed" as const) : ("retry" as const);
    await ctx.db.patch(row._id, {
      status,
      availableAt: terminal ? now : now + retryDelayMs(row.attemptCount),
      leaseExpiresAt: 0,
      leaseToken: "",
      lastErrorCode: errorCode,
      lastErrorSummary: errorSummary,
    });
    if (!batch || batch.batchIndex === 0) {
      await writeEvent(ctx, {
        agentId,
        eventType: "admin_bridge_delivery",
        category: "delivery",
        status,
        targetType: row.target,
        targetReference: batch?.batchDeliveryId ?? row.dedupeKey,
        message: batch
          ? batchDeliveryMessage(row.eventType, batch.batchSize, status)
          : terminal ? "Admin Bridge delivery failed" : "Admin Bridge delivery retry scheduled",
        createdAt: now,
      });
    }
    return { ok: true as const, status };
  },
});

export const claimOutbound = action({
  args: {
    secret: v.string(),
    agentId: v.string(),
    leaseToken: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<unknown> => {
    const configuredSecret = process.env.HERMES_HEARTBEAT_SECRET;
    if (!configuredSecret || !constantTimeEqual(args.secret, configuredSecret)) {
      throw new ConvexError(HEARTBEAT_AUTH_ERROR);
    }
    return await ctx.runMutation(internal.hermesOps._claimOutbound, {
      agentId: args.agentId,
      leaseToken: args.leaseToken,
      limit: args.limit,
    });
  },
});

export const ackOutbound = action({
  args: {
    secret: v.string(),
    agentId: v.string(),
    eventId: v.id("hermesOutboundEvents"),
    leaseToken: v.string(),
    delivered: v.boolean(),
    errorCode: v.optional(v.string()),
    errorSummary: v.optional(v.string()),
    batchDeliveryId: v.optional(v.string()),
    batchSize: v.optional(v.number()),
    batchIndex: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<unknown> => {
    const configuredSecret = process.env.HERMES_HEARTBEAT_SECRET;
    if (!configuredSecret || !constantTimeEqual(args.secret, configuredSecret)) {
      throw new ConvexError(HEARTBEAT_AUTH_ERROR);
    }
    return await ctx.runMutation(internal.hermesOps._ackOutbound, {
      agentId: args.agentId,
      eventId: args.eventId,
      leaseToken: args.leaseToken,
      delivered: args.delivered,
      errorCode: args.errorCode,
      errorSummary: args.errorSummary,
      batchDeliveryId: args.batchDeliveryId,
      batchSize: args.batchSize,
      batchIndex: args.batchIndex,
    });
  },
});
