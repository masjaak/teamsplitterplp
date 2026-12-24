import type { QueryCtx } from "./_generated/server";
import { readHermesOperationalLedgerMetrics } from "./hermesOpsLedgerMetrics";

const MAX_OBSERVABILITY_ROWS = 5_000;
export const SUPPORTED_INTENTS = [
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
function percentage(value: number, total: number): number {
  return total > 0 ? Math.round((value / total) * 1000) / 10 : 0;
}

export function startOfJakartaDay(timestamp: number): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(timestamp);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return Date.UTC(get("year"), get("month") - 1, get("day")) - 7 * 60 * 60 * 1000;
}

export function reportPeriod(now: number, reportType: "midday" | "daily" | "weekly") {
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

function interactionMetrics(
  rows: Array<{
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
  }>,
) {
  const intents = new Map(SUPPORTED_INTENTS.map((intent) => [intent, emptyIntentMetric(intent)]));
  for (const row of rows) {
    const intent =
      intents.get(row.intent as (typeof SUPPORTED_INTENTS)[number]) ?? intents.get("UNKNOWN")!;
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
    resolutionRate: percentage(
      metric.resolutionRate,
      metric.botHandledCount + metric.unresolvedCount,
    ),
  }));
  return {
    totalConversations: total,
    uniqueMembers: new Set(rows.map((row) => row.contactKey)).size,
    automaticallyResolved: botHandled,
    botHandled,
    humanHandled,
    humanHandoffs,
    unresolved,
    unresolvedHumanHandoffs: rows.filter(
      (row) => interactionDisposition(row) === "HANDOFF" && row.resolved !== true,
    ).length,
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

function eventMetrics(
  rows: Array<{
    eventType: string;
    status: string;
    message?: string;
    metadata?: string;
    targetReference?: string;
    createdAt: number;
  }>,
) {
  const count = (predicate: (row: (typeof rows)[number]) => boolean) =>
    rows.filter(predicate).length;
  const inviteEvents = rows.filter((row) => row.eventType.startsWith("member.invite_"));
  const holdEvents = rows.filter(
    (row) =>
      row.eventType === "member.join_held" ||
      row.eventType === "member.eligibility_manual_review" ||
      row.eventType === "member.invite_manual_review",
  );
  const holdReasonEvents = rows.filter(
    (row) =>
      holdEvents.includes(row) ||
      row.eventType === "member.join_failed" ||
      row.eventType === "member.invite_failed",
  );
  const parseMetadata = (row: (typeof rows)[number]) => {
    try {
      const value = JSON.parse(row.metadata || "{}");
      return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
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
    if (
      text.includes("unknown") ||
      text.includes("tidak ditemukan") ||
      text.includes("dinormalisasi")
    )
      return "unknown number";
    if (text.includes("mismatch") || text.includes("berbeda") || text.includes("tidak cocok"))
      return "phone mismatch";
    if (text.includes("duplicate") || text.includes("lebih dari satu")) return "duplicate";
    if (text.includes("eligibility") || text.includes("berkeluarga") || text.includes("ambigu"))
      return "ambiguous eligibility";
    if (text.includes("rejected") || text.includes("banned") || text.includes("suspended"))
      return "rejected/banned";
    if (text.includes("sync")) return "synchronization issue";
    if (text.includes("website") || text.includes("verification")) return "website unavailable";
    return "other";
  };
  const holdReasons = new Map<string, number>();
  for (const row of holdReasonEvents)
    holdReasons.set(holdReason(row), (holdReasons.get(holdReason(row)) ?? 0) + 1);
  const firstInvites = inviteEvents.filter(
    (row) => String(metadataDetails(row).kind || "") === "initial",
  ).length;
  const reminderInvites = inviteEvents.filter((row) =>
    String(metadataDetails(row).kind || "").includes("reminder"),
  ).length;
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
    failed: count(
      (row) => row.eventType === "member.invite_failed" || row.eventType === "member.join_failed",
    ),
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
          /sync|synchron|website/i.test(
            `${metadataDetails(row).decision || ""} ${row.message || ""}`,
          ),
      ),
    },
    holdReasons: [...holdReasons.entries()].map(([reason, count]) => ({ reason, count })),
    totalEvents: rows.length,
  };
}

function inWindow<T extends { createdAt: number }>(rows: T[], start: number, end: number): T[] {
  return rows.filter((row) => row.createdAt >= start && row.createdAt < end);
}

export async function readOpsAnalytics(ctx: QueryCtx, agentId: string, now: number) {
  const todayStart = startOfJakartaDay(now);
  const thirtyDayStart = todayStart - 30 * 24 * 60 * 60 * 1000;
  const [interactions, events, candidates] = await Promise.all([
    ctx.db
      .query("hermesChatInteractions")
      .withIndex("by_agentId_createdAt", (q) =>
        q.eq("agentId", agentId).gte("createdAt", thirtyDayStart),
      )
      .order("asc")
      .take(MAX_OBSERVABILITY_ROWS),
    ctx.db
      .query("hermesEventLog")
      .withIndex("by_agentId_createdAt", (q) =>
        q.eq("agentId", agentId).gte("createdAt", thirtyDayStart),
      )
      .order("asc")
      .take(MAX_OBSERVABILITY_ROWS),
    ctx.db
      .query("hermesLearningPatterns")
      .withIndex("by_agentId_state_updatedAt", (q) =>
        q.eq("agentId", agentId).eq("state", "CANDIDATE"),
      )
      .order("desc")
      .take(100),
  ]);
  // Window ends are exclusive; a live window must include rows written in the current millisecond.
  const end = now + 1;
  const ledgerWindow = await readHermesOperationalLedgerMetrics(ctx, thirtyDayStart, end);
  const windows = {
    today: { start: todayStart, end },
    days7: { start: todayStart - 7 * 24 * 60 * 60 * 1000, end },
    days30: { start: thirtyDayStart, end },
  };
  const period = (window: { start: number; end: number }) => ({
    assistant: interactionMetrics(
      inWindow(interactions as Parameters<typeof interactionMetrics>[0], window.start, window.end),
    ),
    operations: eventMetrics(
      inWindow(events as Parameters<typeof eventMetrics>[0], window.start, window.end),
    ),
    ...(ledgerWindow(window.start, window.end)),
  });
  const periods = {
    today: period(windows.today),
    days7: period(windows.days7),
    days30: period(windows.days30),
  };
  const attentionEvents = events
    .filter(
      (event) =>
        event.status === "warning" &&
        /invite_failed|join_held|join_failed|eligibility_manual_review|sync|handoff/i.test(
          event.eventType,
        ),
    )
    .slice(-30)
    .reverse()
    .map((event) => ({
      identity: event.targetReference ?? null,
      reason: event.message ?? event.eventType,
      timestamp: event.createdAt,
      status: event.status,
      eventType: event.eventType,
    }));
  const openHandoffs = interactions
    .filter((row) => interactionDisposition(row) === "HANDOFF" && row.resolved !== true)
    .slice(-30)
    .reverse()
    .map((row) => ({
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
  const highestResolutionIntent =
    [...populated].sort((a, b) => b.resolutionRate - a.resolutionRate)[0] ?? null;
  const lowestResolutionIntent =
    [...populated].sort((a, b) => a.resolutionRate - b.resolutionRate)[0] ?? null;
  return {
    periods,
    topIntents,
    needsAttention,
    learningSuggestions: candidates.map((candidate) => ({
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
        ? {
            intent: highestResolutionIntent.intent,
            resolutionRate: highestResolutionIntent.resolutionRate,
          }
        : null,
      lowestResolutionIntent: lowestResolutionIntent
        ? {
            intent: lowestResolutionIntent.intent,
            resolutionRate: lowestResolutionIntent.resolutionRate,
          }
        : null,
      repeatedQuestions: periods.days30.assistant.repeatedQuestions,
      confusedFollowups: periods.days30.assistant.confusedFollowups,
      humanHandoffRate: periods.days30.assistant.humanHandoffRate,
    },
    reportWindow: (start: number, end: number) => ({
      assistant: interactionMetrics(
        inWindow(interactions as Parameters<typeof interactionMetrics>[0], start, end),
      ),
      operations: { ...eventMetrics(inWindow(events as Parameters<typeof eventMetrics>[0], start, end)), ...ledgerWindow(start, end) },
    }),
  };
}

type OperationalLedgerMetrics = Awaited<ReturnType<typeof readHermesOperationalLedgerMetrics>> extends (start: number, end: number) => infer Metrics ? Metrics : never;

function reportPeriodLabel(reportType: "midday" | "daily" | "weekly") {
  return reportType === "midday" ? "12:10 WIB" : reportType === "daily" ? "00:10 WIB" : "Weekly";
}

export function formatOpsReport(
  reportType: "midday" | "daily" | "weekly",
  period: { start: number; end: number },
  report: {
    assistant: ReturnType<typeof interactionMetrics>;
    operations: ReturnType<typeof eventMetrics> & OperationalLedgerMetrics;
  },
) {
  const assistant = report.assistant;
  const operations = report.operations;
  const onboarding = operations.onboarding;
  const joins = operations.joinRequests;
  const invitations = operations.whatsappInvitations;
  const approvals = operations.approvals;
  const review = operations.memberReview;
  const ngobrol = operations.reconciliation.ngobrol;
  const komun = operations.reconciliation.komun;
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
    `- Need Review pending: ${review.available ? review.needsReview : "Unavailable"}`,
    `- Member status changes reviewed: ${approvals.available ? approvals.membersReviewed : "Unavailable"}`,
    `- Members approved automatically: ${approvals.available ? approvals.automatic : "Unavailable"}`,
    `- Members approved manually: ${approvals.available ? approvals.manual : "Unavailable"}`,
    `- WhatsApp invitations attempted: ${invitations.available ? invitations.attempted : "Unavailable"}`,
    `- WhatsApp invitations sent: ${invitations.available ? invitations.sent : "Unavailable"}`,
    `- WhatsApp invitations delivered: ${invitations.available ? invitations.delivered : "Unavailable"}`,
    `- WhatsApp invitations failed / unknown: ${invitations.available ? `${invitations.failed} / ${invitations.unknown}` : "Unavailable"}`,
    `- WhatsApp invitations pending: ${invitations.available ? invitations.pending : "Unavailable"}`,
    `- Ngobrol latest scan: ${ngobrol.scanAvailable ? `${ngobrol.participants} participants; ${ngobrol.held} held; ${ngobrol.removed} removed; ${ngobrol.errors ?? "Unavailable"} errors; ${ngobrol.failed ?? "Unavailable"} failed` : "Unavailable / stale"}`,
    `- Ngobrol hygiene cases: ${ngobrol.available ? `${ngobrol.casesUpdated} updated; ${ngobrol.pendingReview} pending; ${ngobrol.removalsConfirmed} removed; ${ngobrol.blockedOperations} blocked` : "Unavailable"}`,
    `- Ngobrol identity review: ${ngobrol.available ? `${ngobrol.missingIdentityReview} missing / ambiguous` : "Unavailable"}`,
    `- Komun hygiene cases: ${komun.available ? `${komun.casesUpdated} updated; ${komun.pendingReview} pending; ${komun.removalsConfirmed} removed; ${komun.blockedOperations} blocked` : "Unverified / unavailable"}`,
    `- Komun identity review: ${komun.available ? `${komun.missingIdentityReview} missing / ambiguous` : "Unverified / unavailable"}`,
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
      ...operations.holdReasons.map(
        (item: { reason: string; count: number }) => `- ${item.reason}: ${item.count}`,
      ),
      "",
      "Admin Action Required",
      `- Unresolved actionable cases: ${assistant.unresolvedHumanHandoffs + operations.joinRequests.held + operations.joinRequests.failed + operations.onboarding.invitationFailures}`,
    );
  }
  return lines.join("\n");
}
