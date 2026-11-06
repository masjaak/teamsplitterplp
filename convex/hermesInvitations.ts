import { ConvexError, v } from "convex/values";
import { action, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { constantTimeEqual } from "./hermesOps";
import { INVITATION_GROUP_ID, invitationPhone, invitationPhoneIsUnique, whatsappInvitationEnabled } from "./lib/hermesInvitationPolicy";
import { requireHermesBridgeEnabled } from "./lib/runtimeEnvironment";

declare const process: { env: Record<string, string | undefined> };
const LEASE_MS = 120_000;
const MAX_ATTEMPTS = 3;
const MAX_MANUAL_REQUEUES = 1;

function authorize(secret: string, requireEnabled = true) {
  requireHermesBridgeEnabled();
  if (!process.env.HERMES_HEARTBEAT_SECRET || !constantTimeEqual(secret, process.env.HERMES_HEARTBEAT_SECRET)) {
    throw new ConvexError("Hermes invitation access denied.");
  }
  if (requireEnabled && !whatsappInvitationEnabled()) throw new ConvexError("WhatsApp invitations are disabled.");
}

export const _requeueSkipped = internalMutation({
  args: { invitationId: v.id("hermesInvitationOutbox") },
  handler: async (ctx, { invitationId }) => {
    const row = await ctx.db.get(invitationId);
    if (!row || row.status !== "skipped" || row.lastErrorCode !== "unresolved_group_identity") {
      return { requeued: false as const, reason: "not_skipped" as const };
    }
    if (row.groupId !== INVITATION_GROUP_ID || row.messageId || row.sentAt || row.deliveredAt) {
      return { requeued: false as const, reason: "send_history_present" as const };
    }
    if ((row.requeueCount ?? 0) >= MAX_MANUAL_REQUEUES || row.attemptCount >= MAX_ATTEMPTS) {
      return { requeued: false as const, reason: "requeue_limit" as const };
    }
    const campaign = await ctx.db.get(row.campaignId);
    if (!campaign || !["queued", "sending", "completed"].includes(campaign.status)
      || (campaign.expiresAt !== undefined && campaign.expiresAt <= Date.now())) {
      return { requeued: false as const, reason: "campaign_unavailable" as const };
    }
    const profile = await ctx.db.get(row.profileId);
    const phone = invitationPhone(profile);
    if (!profile || !phone) return { requeued: false as const, reason: "recipient_ineligible" as const };
    const profiles = await ctx.db.query("profiles").take(5_001);
    if (profiles.length > 5_000 || !invitationPhoneIsUnique(phone, profiles)) {
      return { requeued: false as const, reason: "recipient_identity_not_unique" as const };
    }
    const campaignRecipients = await ctx.db.query("notificationCampaignRecipients")
      .withIndex("by_campaign", (q) => q.eq("campaignId", row.campaignId)).take(501);
    if (campaignRecipients.length > 500) return { requeued: false as const, reason: "recipient_inventory_incomplete" as const };
    const recipient = campaignRecipients.find((item) => item.profileId === row.profileId);
    if (!recipient || recipient.recipientClerkUserId !== profile.clerkUserId
      || recipient.eligibilitySnapshot !== "eligible"
      || recipient.processingState !== "inbox_created" || !recipient.notificationId) {
      return { requeued: false as const, reason: "inbox_delivery_not_confirmed" as const };
    }
    const attempts = await ctx.db.query("hermesInvitationAttempts")
      .withIndex("by_invitation_attempt", (q) => q.eq("invitationId", row._id)).take(MAX_ATTEMPTS + MAX_MANUAL_REQUEUES + 1);
    if (attempts.length > MAX_ATTEMPTS + MAX_MANUAL_REQUEUES) {
      return { requeued: false as const, reason: "attempt_history_incomplete" as const };
    }
    const previousSend = attempts.some((attempt) =>
      ["sent", "delivered", "unknown"].includes(attempt.status) || Boolean(attempt.messageId),
    );
    const lastAttempt = attempts.find((attempt) => attempt.attempt === row.attemptCount);
    if (previousSend || lastAttempt?.status !== "skipped" || lastAttempt.errorCode !== "unresolved_group_identity") {
      return { requeued: false as const, reason: "send_history_present" as const };
    }
    const siblings = await ctx.db.query("hermesInvitationOutbox")
      .withIndex("by_profile_group", (q) => q.eq("profileId", row.profileId).eq("groupId", row.groupId)).take(2);
    if (siblings.length !== 1 || siblings[0]._id !== row._id) {
      return { requeued: false as const, reason: "duplicate_outbox_rows" as const };
    }
    const now = Date.now();
    await ctx.db.patch(row._id, {
      status: "pending",
      updatedAt: now,
      availableAt: now,
      lastErrorCode: undefined,
      leaseToken: undefined,
      leaseExpiresAt: undefined,
      groupPresenceUncertain: undefined,
      unresolvedGroupLidCount: undefined,
      groupPresenceCheckedAt: undefined,
      requeueCount: (row.requeueCount ?? 0) + 1,
      requeuedAt: now,
    });
    return { requeued: true as const, reason: "unresolved_group_identity" as const, availableAt: now };
  },
});

export const _claim = internalMutation({
  args: { leaseToken: v.string() },
  handler: async (ctx, { leaseToken }) => {
    const now = Date.now();
    const expired = await ctx.db.query("hermesInvitationOutbox")
      .withIndex("by_status_availableAt", (q) => q.eq("status", "processing").lte("availableAt", now)).take(10);
    for (const row of expired) {
      await ctx.db.patch(row._id, { status: "unknown", updatedAt: now, leaseToken: undefined, leaseExpiresAt: undefined, lastErrorCode: "lease_expired" });
      const attempt = await ctx.db.query("hermesInvitationAttempts").withIndex("by_invitation_attempt", (q) => q.eq("invitationId", row._id).eq("attempt", row.attemptCount)).unique();
      if (attempt) await ctx.db.patch(attempt._id, { status: "unknown", finishedAt: now, errorCode: "lease_expired" });
    }
    const pending = await ctx.db.query("hermesInvitationOutbox").withIndex("by_status_availableAt", (q) => q.eq("status", "pending").lte("availableAt", now)).first();
    const retry = await ctx.db.query("hermesInvitationOutbox").withIndex("by_status_availableAt", (q) => q.eq("status", "retry").lte("availableAt", now)).first();
    const row = [pending, retry].filter((item) => item !== null).sort((a, b) => a.createdAt - b.createdAt)[0];
    if (!row) return null;
    if (row.groupId !== INVITATION_GROUP_ID) {
      await ctx.db.patch(row._id, { status: "skipped", updatedAt: now, lastErrorCode: "invalid_target" });
      return null;
    }
    const attempt = row.attemptCount + 1;
    await ctx.db.patch(row._id, { status: "processing", attemptCount: attempt, updatedAt: now, availableAt: now + LEASE_MS, leaseToken, leaseExpiresAt: now + LEASE_MS });
    await ctx.db.insert("hermesInvitationAttempts", { invitationId: row._id, attempt, status: "processing", startedAt: now });
    return { invitationId: row._id, groupId: row.groupId };
  },
});

export const _validate = internalQuery({
  args: { invitationId: v.id("hermesInvitationOutbox"), leaseToken: v.string() },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.invitationId);
    if (!row || row.status !== "processing" || row.leaseToken !== args.leaseToken || (row.leaseExpiresAt ?? 0) <= Date.now() || row.groupId !== INVITATION_GROUP_ID) return { eligible: false };
    const profile = await ctx.db.get(row.profileId);
    const campaign = await ctx.db.get(row.campaignId);
    const phone = invitationPhone(profile);
    if (!phone || !campaign || !["queued", "sending", "completed"].includes(campaign.status) || (campaign.expiresAt !== undefined && campaign.expiresAt <= Date.now())) return { eligible: false };
    const profiles = await ctx.db.query("profiles").take(5_001);
    if (!invitationPhoneIsUnique(phone, profiles)) return { eligible: false };
    return { eligible: true, phone, groupId: row.groupId };
  },
});

const resultValidator = v.union(v.literal("sent"), v.literal("delivered"), v.literal("retry"), v.literal("unknown"), v.literal("skipped"));
export const _ack = internalMutation({
  args: {
    invitationId: v.id("hermesInvitationOutbox"),
    leaseToken: v.string(),
    result: resultValidator,
    messageId: v.optional(v.string()),
    errorCode: v.optional(v.string()),
    groupPresenceUncertain: v.optional(v.boolean()),
    unresolvedGroupLidCount: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const row = await ctx.db.get(args.invitationId);
    if (!row || row.status !== "processing" || row.leaseToken !== args.leaseToken) throw new ConvexError("Invitation lease is invalid.");
    const sendAccepted = args.result === "sent" || args.result === "delivered";
    if (sendAccepted && (!args.messageId || args.messageId.length > 160)) throw new ConvexError("A send acknowledgment message ID is required.");
    if (args.result === "retry" && !["group_metadata_unavailable", "connection_unavailable", "backend_unavailable"].includes(args.errorCode ?? "")) throw new ConvexError("Retry requires a confirmed pre-send failure.");
    if (args.unresolvedGroupLidCount !== undefined
      && (!Number.isSafeInteger(args.unresolvedGroupLidCount) || args.unresolvedGroupLidCount < 0 || args.unresolvedGroupLidCount > 5_000)) {
      throw new ConvexError("Group presence count is invalid.");
    }
    const now = Date.now();
    const status = args.result === "retry" && row.attemptCount >= MAX_ATTEMPTS
      ? "failed"
      : args.result === "delivered" ? "sent" : args.result;
    const errorCode = args.errorCode?.slice(0, 80);
    await ctx.db.patch(row._id, {
      status, updatedAt: now, availableAt: status === "retry" ? now + (row.attemptCount === 1 ? 60_000 : 300_000) : now,
      leaseToken: undefined, leaseExpiresAt: undefined, lastErrorCode: errorCode,
      sentAt: status === "sent" ? now : undefined, deliveredAt: undefined,
      messageId: status === "sent" ? args.messageId : undefined,
      groupPresenceUncertain: args.groupPresenceUncertain,
      unresolvedGroupLidCount: args.unresolvedGroupLidCount,
      groupPresenceCheckedAt: args.groupPresenceUncertain === undefined ? undefined : now,
    });
    const attempt = await ctx.db.query("hermesInvitationAttempts").withIndex("by_invitation_attempt", (q) => q.eq("invitationId", row._id).eq("attempt", row.attemptCount)).unique();
    if (attempt) await ctx.db.patch(attempt._id, {
      status,
      finishedAt: now,
      errorCode,
      messageId: status === "sent" ? args.messageId : undefined,
      groupPresenceUncertain: args.groupPresenceUncertain,
      unresolvedGroupLidCount: args.unresolvedGroupLidCount,
      groupPresenceCheckedAt: args.groupPresenceUncertain === undefined ? undefined : now,
    });
    return { status };
  },
});

export const _recordDelivery = internalMutation({
  args: { messageId: v.string() },
  handler: async (ctx, { messageId }) => {
    const row = await ctx.db.query("hermesInvitationOutbox")
      .withIndex("by_messageId", (q) => q.eq("messageId", messageId))
      .unique();
    if (!row || row.status !== "sent") return { updated: false, status: row?.status ?? "missing" };
    const now = Date.now();
    await ctx.db.patch(row._id, { status: "delivered", deliveredAt: now, updatedAt: now });
    const attempt = await ctx.db.query("hermesInvitationAttempts")
      .withIndex("by_invitation_attempt", (q) => q.eq("invitationId", row._id).eq("attempt", row.attemptCount))
      .unique();
    if (attempt?.status === "sent") await ctx.db.patch(attempt._id, { status: "delivered", deliveredAt: now });
    return { updated: true, status: "delivered" };
  },
});

export const claim = action({
  args: { secret: v.string(), leaseToken: v.string() },
  handler: async (ctx, args): Promise<unknown> => {
    authorize(args.secret);
    if (!args.leaseToken.trim() || args.leaseToken.length > 160) throw new ConvexError("Invitation lease is invalid.");
    return await ctx.runMutation(internal.hermesInvitations._claim, { leaseToken: args.leaseToken });
  },
});

export const requeueSkipped = action({
  args: { secret: v.string(), invitationId: v.id("hermesInvitationOutbox") },
  handler: async (ctx, args): Promise<unknown> => {
    authorize(args.secret);
    return await ctx.runMutation(internal.hermesInvitations._requeueSkipped, { invitationId: args.invitationId });
  },
});

export const validate = action({
  args: { secret: v.string(), invitationId: v.id("hermesInvitationOutbox"), leaseToken: v.string() },
  handler: async (ctx, args): Promise<unknown> => {
    authorize(args.secret);
    return await ctx.runQuery(internal.hermesInvitations._validate, { invitationId: args.invitationId, leaseToken: args.leaseToken });
  },
});

export const ack = action({
  args: {
    secret: v.string(),
    invitationId: v.id("hermesInvitationOutbox"),
    leaseToken: v.string(),
    result: resultValidator,
    messageId: v.optional(v.string()),
    errorCode: v.optional(v.string()),
    groupPresenceUncertain: v.optional(v.boolean()),
    unresolvedGroupLidCount: v.optional(v.number()),
  },
  handler: async (ctx, args): Promise<unknown> => {
    authorize(args.secret, false);
    return await ctx.runMutation(internal.hermesInvitations._ack, {
      invitationId: args.invitationId,
      leaseToken: args.leaseToken,
      result: args.result,
      messageId: args.messageId,
      errorCode: args.errorCode,
      groupPresenceUncertain: args.groupPresenceUncertain,
      unresolvedGroupLidCount: args.unresolvedGroupLidCount,
    });
  },
});

export const recordDelivery = action({
  args: { secret: v.string(), messageId: v.string() },
  handler: async (ctx, args): Promise<unknown> => {
    authorize(args.secret, false);
    if (!args.messageId.trim() || args.messageId.length > 160) throw new ConvexError("Invitation delivery message ID is invalid.");
    return await ctx.runMutation(internal.hermesInvitations._recordDelivery, { messageId: args.messageId });
  },
});
