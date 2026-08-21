import { ConvexError, v } from "convex/values";
import { action, internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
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
    };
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
    candidates
      .sort((a, b) => a.createdAt - b.createdAt)
      .slice(0, limit);
    const leaseExpiresAt = now + OUTBOUND_LEASE_MS;
    for (const row of candidates) {
      await ctx.db.patch(row._id, {
        status: "processing",
        leasedAt: now,
        leaseExpiresAt,
        leaseToken,
        attemptCount: row.attemptCount + 1,
        lastAttemptAt: now,
      });
    }
    return candidates.map((row) =>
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
