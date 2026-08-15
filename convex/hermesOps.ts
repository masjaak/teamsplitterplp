import { ConvexError, v } from "convex/values";
import { action, internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireAdmin } from "./admin_auth";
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

function constantTimeEqual(a: string, b: string): boolean {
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

export const _recordHeartbeat = internalMutation({
  args: {
    agentId: v.string(),
    version: v.optional(v.string()),
    environment: v.optional(v.string()),
    whatsappConnected: v.boolean(),
    queueDepth: v.optional(v.number()),
    activityType: v.optional(v.string()),
    runtimeStartedAt: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<{ ok: true; lastHeartbeatAt: number }> => {
    const agentId = requiredShortValue(args.agentId, "agentId");
    const version = shortValue(args.version, "version");
    const environment = shortValue(args.environment, "environment");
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
      lastHeartbeatAt: now,
      whatsappConnected: args.whatsappConnected,
      queueDepth: args.queueDepth ?? current?.queueDepth,
      lastActivityAt: activityType ? now : current?.lastActivityAt,
      lastActivityType: activityType ?? current?.lastActivityType,
      runtimeStartedAt:
        args.runtimeStartedAt !== undefined && Number.isFinite(args.runtimeStartedAt)
          ? Math.min(Math.max(args.runtimeStartedAt, 0), now)
          : current?.runtimeStartedAt,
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
    whatsappConnected: v.boolean(),
    queueDepth: v.optional(v.number()),
    activityType: v.optional(v.string()),
    runtimeStartedAt: v.optional(v.number()),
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
      whatsappConnected: args.whatsappConnected,
      queueDepth: args.queueDepth,
      activityType: args.activityType,
      runtimeStartedAt: args.runtimeStartedAt,
    });
  },
});

export const getOps = query({
  args: {
    adminToken: v.string(),
    agentId: v.optional(v.string()),
    refreshKey: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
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
            lastHeartbeatAt: lastHeartbeatAt ?? null,
            whatsappConnected: agent.whatsappConnected ?? null,
            queueDepth: agent.queueDepth ?? null,
            lastActivityAt: agent.lastActivityAt ?? null,
            lastActivityType: agent.lastActivityType ?? null,
            runtimeStartedAt: agent.runtimeStartedAt ?? null,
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
    const admin = await requireAdmin(ctx, args.adminToken);
    const agentId = requiredShortValue(args.agentId, "agentId");
    const featureKey = requiredShortValue(args.featureKey, "featureKey");
    const definition = getHermesFeatureDefinition(featureKey);
    if (!definition) throw new ConvexError("Fitur Hermes tidak dikenal.");
    if (!definition.available) throw new ConvexError("Fitur Hermes belum terhubung.");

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
