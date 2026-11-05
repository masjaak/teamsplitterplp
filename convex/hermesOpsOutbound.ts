import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { HERMES_AGENT_ID } from "./hermesOpsModel";
import { MAX_EVENT_MESSAGE, requiredShortValue, shortValue, writeEvent } from "./hermesOpsUtils";
import {
  isHermesBridgeEnabled,
  requireHermesBridgeEnabled,
} from "./lib/runtimeEnvironment";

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
export const TOURNAMENT_EVENT_PREFIX = "tournament_";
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
export async function enqueueHermesOperationalEvent(
  ctx: MutationCtx,
  input: HermesOperationalEventInput,
) {
  if (!isHermesBridgeEnabled()) {
    return {
      created: false as const,
      status: "suppressed" as const,
      reason: "environment_not_allowed" as const,
    };
  }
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
function retryDelayMs(attemptCount: number) {
  return OUTBOUND_RETRY_DELAYS_MS[
    Math.min(Math.max(attemptCount - 1, 0), OUTBOUND_RETRY_DELAYS_MS.length - 1)
  ];
}
function safeErrorSummary(value: string | undefined) {
  // eslint-disable-next-line no-control-regex
  const summary = value?.replace(/[\u0000-\u001f\u007f]/g, " ");
  return summary?.trim().slice(0, MAX_EVENT_MESSAGE);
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
type ClaimOutboundArgs = { agentId: string; leaseToken: string; limit?: number };
type AckOutboundArgs = {
  agentId: string;
  eventId: Id<"hermesOutboundEvents">;
  leaseToken: string;
  delivered: boolean;
  errorCode?: string;
  errorSummary?: string;
  batchDeliveryId?: string;
  batchSize?: number;
  batchIndex?: number;
};
export async function enqueueControlledTestHandler(ctx: MutationCtx) {
  requireHermesBridgeEnabled();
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
}
export async function claimOutboundHandler(ctx: MutationCtx, args: ClaimOutboundArgs) {
  if (!isHermesBridgeEnabled()) return [];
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
  const adminFlag = await ctx.db
    .query("hermesFeatureFlags")
    .withIndex("by_agentId_featureKey", (q) =>
      q.eq("agentId", HERMES_AGENT_ID).eq("featureKey", "admin_bridge"),
    )
    .order("desc")
    .first();
  const candidates: (typeof pending)[number][] = [];
  for (const row of [...pending, ...retry]) {
    if (adminFlag?.enabled !== true || (row.eventType.startsWith(TOURNAMENT_EVENT_PREFIX) && tournamentFlag?.enabled !== true)) {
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
  const selected = candidates.sort((a, b) => a.createdAt - b.createdAt).slice(0, limit);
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
}
export async function ackOutboundHandler(ctx: MutationCtx, args: AckOutboundArgs) {
  if (!isHermesBridgeEnabled()) {
    throw new ConvexError("Hermes bridge is disabled in this environment.");
  }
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
  const adminFlag = await ctx.db
    .query("hermesFeatureFlags")
    .withIndex("by_agentId_featureKey", (q) =>
      q.eq("agentId", HERMES_AGENT_ID).eq("featureKey", "admin_bridge"),
    )
    .order("desc")
    .first();
  if (adminFlag?.enabled !== true || ["admin_bridge_disabled", "admin_bridge_state_unavailable", "guardian_destination_unverified"].includes(errorCode)) {
    await ctx.db.patch(row._id, {
      status: "suppressed", availableAt: now, leaseExpiresAt: 0, leaseToken: "",
      lastErrorCode: errorCode, lastErrorSummary: errorSummary,
    });
    return { ok: true as const, status: "suppressed" as const };
  }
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
        : terminal
          ? "Admin Bridge delivery failed"
          : "Admin Bridge delivery retry scheduled",
      createdAt: now,
    });
  }
  return { ok: true as const, status };
}
