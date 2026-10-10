import { ConvexError, v } from "convex/values";
import {
  action,
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { requireAdminCapability } from "./admin_auth";
import {
  constantTimeEqual,
  HEARTBEAT_AUTH_ERROR,
  newestByUpdatedAt,
  normalizedCapabilities,
  requiredShortValue,
  shortValue,
  writeEvent,
} from "./hermesOpsUtils";
import {
  ackOutboundHandler,
  claimOutboundHandler,
  enqueueControlledTestHandler,
} from "./hermesOpsOutbound";
import { HERMES_AGENT_ID } from "./hermesOpsModel";
import { setHermesFeatureEnabled } from "./hermesOpsFeatureControl";
import { enqueueTournamentEventHandler } from "./hermesOpsTournamentEvents";
import {
  SUPPORTED_INTENTS,
} from "./hermesOpsAnalytics";
import { readOpsDashboard } from "./hermesOpsReadModel";
import { reconcileHermesHumanReply, recordHermesInteraction } from "./hermesOpsLearning";
import { getHermesOpsReport, recordHermesOpsReportDelivery } from "./hermesOpsReports";
import { runtimeFeatureAction, runtimeFeatureQuery } from "./hermesRuntimeFeature";

declare const process: { env: Record<string, string | undefined> };

export { constantTimeEqual } from "./hermesOpsUtils";
export { enqueueHermesOperationalEvent, type HermesOperationalEventType } from "./hermesOpsOutbound";
export const _getFeatureState = internalQuery(runtimeFeatureQuery);
export const getFeatureState = action(runtimeFeatureAction);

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
  handler: enqueueTournamentEventHandler,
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
  handler: enqueueControlledTestHandler,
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

export const getOps = query({
  args: {
    adminToken: v.string(),
    agentId: v.optional(v.string()),
    refreshKey: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "hermes_ops");
    return await readOpsDashboard(ctx, args.agentId);
  },
});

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
  handler: recordHermesInteraction,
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
  handler: reconcileHermesHumanReply,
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
  handler: getHermesOpsReport,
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
  handler: recordHermesOpsReportDelivery,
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
    return await setHermesFeatureEnabled(ctx, args, admin);
  },
});

export const _claimOutbound = internalMutation({
  args: {
    agentId: v.string(),
    leaseToken: v.string(),
    limit: v.optional(v.number()),
  },
  handler: claimOutboundHandler,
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
  handler: ackOutboundHandler,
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
