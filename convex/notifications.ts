import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
} from "./_generated/server";
import { requireAdmin, requireAdminCapability } from "./admin_auth";
import { isEligibleMemberProfile } from "./authz";
import {
  adminInboxPreviewRow,
  notificationAction,
  notificationAttachment,
} from "./notificationContract";
import {
  NOTIFICATION_RETENTION_MS,
  canReceiveNotification,
  createArgs,
  createNotification,
  isAdminNotificationUnread,
  notificationAccessTier,
  notificationIsExpired,
  projectCanonicalDetail,
  projectDetail,
  projectListRow,
  requireInboxOwner,
  resolveCanonicalNotificationOwner,
  adminInboxFilter,
  failureCategory,
} from "./notificationModel";
import {
  canReadAdminNotification,
  createAuthorizedAdminTest,
  listAdminUnreadPreview as listAdminUnreadPreviewRows,
  projectAdminListRow,
  reconcileAdminOperationalNotifications,
  resolveAdminNotificationOwner,
  resolveAnnouncementAction,
} from "./notificationAdminOps";
import { createAnnouncementNotifications } from "./notificationAnnouncement";
import { isAutomationExecutionEnabled } from "./lib/runtimeEnvironment";

export {
  NOTIFICATION_RETENTION_MS,
  canReceiveAnnouncementNotification,
  canReceiveVerificationNotification,
  createNotification,
  isAdminNotificationUnread,
  notificationEffectiveExpiresAt,
  notificationIsExpired,
  resolveCanonicalNotificationOwner,
} from "./notificationModel";
export {
  createAdminOperationalNotifications,
  resolveAdminOperationalNotifications,
  resolveMemberReviewNotifications,
} from "./notificationAdminOps";
export type { NotificationId } from "./notificationModel";

const CLEANUP_NOTIFICATION_BATCH_SIZE = 20;
const CLEANUP_DELIVERY_BATCH_SIZE = 50;

export const _internalReconcileAdminOperationalNotifications = internalMutation({
  args: {},
  handler: async (ctx) => reconcileAdminOperationalNotifications(ctx),
});

export const _internalCreate = internalMutation({
  args: createArgs,
  handler: createNotification,
});

export const createAdminTestNotification = mutation({
  args: {
    adminToken: v.string(),
    recipientClerkUserId: v.string(),
    idempotencyKey: v.string(),
    action: v.optional(notificationAction),
    attachments: v.optional(v.array(notificationAttachment)),
    title: v.optional(v.string()),
    body: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    imageStorageId: v.optional(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "announcements");
    return createAuthorizedAdminTest(ctx, args);
  },
});

export const _internalCreateAdminTestNotification = internalMutation({
  args: {
    adminToken: v.string(),
    recipientClerkUserId: v.string(),
    idempotencyKey: v.string(),
    action: v.optional(notificationAction),
    attachments: v.optional(v.array(notificationAttachment)),
    title: v.optional(v.string()),
    body: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    imageStorageId: v.optional(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "announcements");
    return createAuthorizedAdminTest(ctx, args);
  },
});

export const listAdminMine = query({
  args: {
    adminToken: v.string(),
    filter: v.optional(adminInboxFilter),
    paginationOpts: v.optional(paginationOptsValidator),
  },
  handler: async (ctx, { adminToken, filter, paginationOpts }) => {
    const owner = await resolveAdminNotificationOwner(ctx, adminToken);
    if (!owner) {
      return { page: [], isDone: true, continueCursor: "" };
    }
    const requested = paginationOpts?.numItems ?? 20;
    const numItems = Math.min(Math.max(Math.floor(requested), 1), 50);
    const now = Date.now();
    const legacyExpiryCutoff = now - NOTIFICATION_RETENTION_MS;
    const lifecycleFilter = filter ?? "active";
    try {
      const result = await ctx.db
        .query("userNotifications")
        .withIndex("by_recipientAdminId_createdAt", (q) => q.eq("recipientAdminId", owner.adminId))
        .filter((q) => {
          const notExpired = q.or(
            q.gt(q.field("expiresAt"), now),
            q.and(
              q.eq(q.field("expiresAt"), undefined),
              q.gt(q.field("createdAt"), legacyExpiryCutoff),
            ),
          );
          if (lifecycleFilter === "active") {
            return q.and(notExpired, q.eq(q.field("resolvedAt"), undefined));
          }
          if (lifecycleFilter === "unread") {
            return q.and(
              notExpired,
              q.eq(q.field("readAt"), undefined),
              q.eq(q.field("resolvedAt"), undefined),
            );
          }
          if (lifecycleFilter === "resolved") {
            return q.and(notExpired, q.neq(q.field("resolvedAt"), undefined));
          }
          return notExpired;
        })
        .order("desc")
        .paginate({ numItems, cursor: paginationOpts?.cursor ?? null });
      return {
        ...result,
        page: result.page
          .filter((row) => canReadAdminNotification(owner, row))
          .map(projectAdminListRow),
      };
    } catch {
      throw new ConvexError("Cursor Admin Inbox tidak valid.");
    }
  },
});

export const listAdminUnreadPreview = query({
  args: { adminToken: v.string() },
  returns: v.array(adminInboxPreviewRow),
  handler: (ctx, { adminToken }) => listAdminUnreadPreviewRows(ctx, adminToken),
});

export const adminUnreadSummary = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    const owner = await resolveAdminNotificationOwner(ctx, adminToken);
    if (!owner) return { count: 0, capped: false };
    const now = Date.now();
    const legacyExpiryCutoff = now - NOTIFICATION_RETENTION_MS;
    const rows = await ctx.db
      .query("userNotifications")
      .withIndex("by_recipientAdminId_readAt_createdAt", (q) =>
        q.eq("recipientAdminId", owner.adminId).eq("readAt", undefined),
      )
      .filter((q) =>
        q.and(
          q.or(
            q.gt(q.field("expiresAt"), now),
            q.and(
              q.eq(q.field("expiresAt"), undefined),
              q.gt(q.field("createdAt"), legacyExpiryCutoff),
            ),
          ),
          q.eq(q.field("resolvedAt"), undefined),
        ),
      )
      .order("desc")
      .take(100);
    const visibleUnread = rows.filter(
      (row) => canReadAdminNotification(owner, row) && isAdminNotificationUnread(row),
    );
    return { count: visibleUnread.length, capped: rows.length === 100 };
  },
});

export const markAdminRead = mutation({
  args: {
    adminToken: v.string(),
    notificationId: v.id("userNotifications"),
  },
  handler: async (ctx, { adminToken, notificationId }) => {
    await requireAdmin(ctx, adminToken);
    const owner = await resolveAdminNotificationOwner(ctx, adminToken);
    if (!owner) return null;
    const row = await ctx.db.get(notificationId);
    if (
      !row ||
      row.recipientAdminId !== owner.adminId ||
      !canReadAdminNotification(owner, row) ||
      notificationIsExpired(row)
    ) {
      return null;
    }
    if (row.readAt !== undefined) return { readAt: row.readAt };
    const readAt = Date.now();
    await ctx.db.patch(notificationId, { readAt });
    return { readAt };
  },
});

export const _internalCreateAnnouncement = internalMutation({
  args: {
    adminToken: v.string(),
    title: v.string(),
    body: v.string(),
    link: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    imageStorageId: v.optional(v.id("_storage")),
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => createAnnouncementNotifications(ctx, args),
});

export const listMine = query({
  args: { paginationOpts: v.optional(paginationOptsValidator) },
  handler: async (ctx, { paginationOpts }) => {
    const owner = await requireInboxOwner(ctx);
    const requested = paginationOpts?.numItems ?? 20;
    const numItems = Math.min(Math.max(Math.floor(requested), 1), 50);
    const now = Date.now();
    const legacyExpiryCutoff = now - NOTIFICATION_RETENTION_MS;
    try {
      const result = await ctx.db
        .query("userNotifications")
        .withIndex("by_recipient_createdAt", (q) => q.eq("recipientClerkUserId", owner.ownerKey))
        .filter((q) =>
          q.or(
            q.gt(q.field("expiresAt"), now),
            q.and(
              q.eq(q.field("expiresAt"), undefined),
              q.gt(q.field("createdAt"), legacyExpiryCutoff),
            ),
          ),
        )
        .order("desc")
        .paginate({ numItems, cursor: paginationOpts?.cursor ?? null });
      return { ...result, page: result.page.map(projectListRow) };
    } catch {
      throw new ConvexError("Cursor Inbox tidak valid.");
    }
  },
});

export const getMine = query({
  args: { notificationId: v.id("userNotifications") },
  handler: async (ctx, { notificationId }) => {
    const owner = await requireInboxOwner(ctx);
    const row = await ctx.db.get(notificationId);
    if (!row || row.recipientClerkUserId !== owner.ownerKey || notificationIsExpired(row)) {
      return null;
    }
    return projectDetail(row);
  },
});

export const getMineDetail = query({
  args: { notificationId: v.id("userNotifications") },
  handler: async (ctx, { notificationId }) => {
    const owner = await requireInboxOwner(ctx);
    const row = await ctx.db.get(notificationId);
    if (!row || row.recipientClerkUserId !== owner.ownerKey) return { state: "not_found" as const };
    if (notificationIsExpired(row)) return { state: "expired" as const };
    return {
      state: "ready" as const,
      notification: projectCanonicalDetail(row, notificationAccessTier(owner.profile)),
    };
  },
});

export const getAdminDetail = query({
  args: {
    adminToken: v.string(),
    notificationId: v.id("userNotifications"),
  },
  handler: async (ctx, { adminToken, notificationId }) => {
    const owner = await resolveAdminNotificationOwner(ctx, adminToken);
    if (!owner) return { state: "not_found" as const };
    const row = await ctx.db.get(notificationId);
    if (!row || row.recipientAdminId !== owner.adminId || !canReadAdminNotification(owner, row)) {
      return { state: "not_found" as const };
    }
    if (notificationIsExpired(row)) return { state: "expired" as const };
    return {
      state: "ready" as const,
      notification: projectCanonicalDetail(row, "admin"),
    };
  },
});

export const resolveAttachment = query({
  args: {
    notificationId: v.id("userNotifications"),
    attachmentIndex: v.number(),
  },
  handler: async (ctx, { notificationId, attachmentIndex }) => {
    const owner = await requireInboxOwner(ctx);
    const row = await ctx.db.get(notificationId);
    if (
      !row ||
      row.recipientClerkUserId !== owner.ownerKey ||
      notificationIsExpired(row) ||
      !Number.isInteger(attachmentIndex)
    ) {
      return null;
    }
    const attachment = row.attachments?.[attachmentIndex];
    if (
      !attachment ||
      (attachment.expiresAt !== undefined && attachment.expiresAt <= Date.now()) ||
      (attachment.kind !== "secure_file" && attachment.kind !== "image") ||
      !attachment.storageId
    ) {
      return null;
    }
    const safeMimeTypes = new Set([
      "application/pdf",
      "image/jpeg",
      "image/png",
      "image/webp",
      "text/plain",
    ]);
    if (attachment.mimeType && !safeMimeTypes.has(attachment.mimeType.toLowerCase())) return null;
    const url = await ctx.storage.getUrl(attachment.storageId);
    if (!url) return null;
    return {
      url,
      filename: attachment.filename ?? null,
      mimeType: attachment.mimeType ?? null,
      size: attachment.size ?? null,
    };
  },
});

export const unreadSummary = query({
  args: {},
  handler: async (ctx) => {
    const owner = await requireInboxOwner(ctx);
    const now = Date.now();
    const legacyExpiryCutoff = now - NOTIFICATION_RETENTION_MS;
    const rows = await ctx.db
      .query("userNotifications")
      .withIndex("by_recipient_readAt_createdAt", (q) =>
        q.eq("recipientClerkUserId", owner.ownerKey).eq("readAt", undefined),
      )
      .filter((q) =>
        q.or(
          q.gt(q.field("expiresAt"), now),
          q.and(
            q.eq(q.field("expiresAt"), undefined),
            q.gt(q.field("createdAt"), legacyExpiryCutoff),
          ),
        ),
      )
      .order("desc")
      .take(100);
    return { count: rows.length, capped: rows.length === 100 };
  },
});

export const markRead = mutation({
  args: { notificationId: v.id("userNotifications") },
  handler: async (ctx, { notificationId }) => {
    const owner = await requireInboxOwner(ctx);
    const row = await ctx.db.get(notificationId);
    if (!row || row.recipientClerkUserId !== owner.ownerKey || notificationIsExpired(row)) {
      return null;
    }
    if (row.readAt !== undefined) return { readAt: row.readAt };
    const readAt = Date.now();
    await ctx.db.patch(notificationId, { readAt });
    return { readAt };
  },
});

export const _internalListEligibleRecipients = internalQuery({
  args: {},
  handler: async (ctx) => {
    const profiles = await ctx.db.query("profiles").collect();
    const owners = await Promise.all(
      profiles
        .filter((profile) => isEligibleMemberProfile(profile))
        .map((profile) => resolveCanonicalNotificationOwner(ctx, profile)),
    );
    return owners.flatMap((owner) => (owner ? [owner.ownerKey] : []));
  },
});

export const _internalGetForDelivery = internalQuery({
  args: { notificationId: v.id("userNotifications") },
  handler: async (ctx, { notificationId }) => {
    const row = await ctx.db.get(notificationId);
    if (!row || notificationIsExpired(row)) return null;
    const owner = await resolveCanonicalNotificationOwner(ctx, row.recipientClerkUserId);
    if (!owner || !canReceiveNotification(owner.profile, row.type)) return null;
    return {
      notificationId: row._id,
      recipientClerkUserId: row.recipientClerkUserId,
      type: row.type,
      title: row.title,
      body: row.body,
      imageUrl: row.imageUrl,
    };
  },
});

async function expiredCleanupCandidates(ctx: MutationCtx, now: number) {
  const explicitExpired = await ctx.db
    .query("userNotifications")
    .withIndex("by_expiresAt", (q) => q.gt("expiresAt", 0).lt("expiresAt", now))
    .take(CLEANUP_NOTIFICATION_BATCH_SIZE);
  if (explicitExpired.length >= CLEANUP_NOTIFICATION_BATCH_SIZE) return explicitExpired;
  const legacyExpired = await ctx.db
    .query("userNotifications")
    .withIndex("by_createdAt", (q) => q.lt("createdAt", now - NOTIFICATION_RETENTION_MS))
    .filter((q) => q.eq(q.field("expiresAt"), undefined))
    .take(CLEANUP_NOTIFICATION_BATCH_SIZE - explicitExpired.length);
  return explicitExpired.concat(legacyExpired);
}

async function hasExpiredNotifications(ctx: MutationCtx, now: number) {
  const [explicitExpired, legacyExpired] = await Promise.all([
    ctx.db
      .query("userNotifications")
      .withIndex("by_expiresAt", (q) => q.gt("expiresAt", 0).lt("expiresAt", now))
      .take(1),
    ctx.db
      .query("userNotifications")
      .withIndex("by_createdAt", (q) => q.lt("createdAt", now - NOTIFICATION_RETENTION_MS))
      .filter((q) => q.eq(q.field("expiresAt"), undefined))
      .take(1),
  ]);
  return explicitExpired.length > 0 || legacyExpired.length > 0;
}

export const _internalPurgeExpired = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (!isAutomationExecutionEnabled()) {
      return {
        deletedNotifications: 0,
        deletedDeliveries: 0,
        clearedCampaignRecipients: 0,
        scheduledNextBatch: false,
        skipped: true,
      };
    }
    const now = Date.now();
    const candidates = await expiredCleanupCandidates(ctx, now);
    let deletedNotifications = 0;
    let deletedDeliveries = 0;
    let clearedCampaignRecipients = 0;

    for (const notification of candidates) {
      if (!notificationIsExpired(notification, now)) continue;
      const deliveries = await ctx.db
        .query("notificationDeliveries")
        .withIndex("by_notification", (q) => q.eq("notificationId", notification._id))
        .take(CLEANUP_DELIVERY_BATCH_SIZE);
      for (const delivery of deliveries) {
        await ctx.db.delete(delivery._id);
        deletedDeliveries += 1;
      }
      if (deliveries.length === CLEANUP_DELIVERY_BATCH_SIZE) continue;

      const recipients = await ctx.db
        .query("notificationCampaignRecipients")
        .withIndex("by_notificationId", (q) => q.eq("notificationId", notification._id))
        .take(CLEANUP_DELIVERY_BATCH_SIZE);
      if (recipients.length === CLEANUP_DELIVERY_BATCH_SIZE) continue;
      for (const recipient of recipients) {
        await ctx.db.patch(recipient._id, {
          notificationId: undefined,
          pushStatus: notification.pushDeliveryStatus,
        });
        clearedCampaignRecipients += 1;
      }
      await ctx.db.delete(notification._id);
      deletedNotifications += 1;
    }

    const scheduledNextBatch = await hasExpiredNotifications(ctx, now);
    if (scheduledNextBatch) {
      await ctx.scheduler.runAfter(0, internal.notifications._internalPurgeExpired, {});
    }
    return {
      deletedNotifications,
      deletedDeliveries,
      clearedCampaignRecipients,
      scheduledNextBatch,
    };
  },
});

export const _internalGetSubscriptionsForRecipient = internalQuery({
  args: { recipientClerkUserId: v.string() },
  handler: async (ctx, { recipientClerkUserId }) => {
    const owner = await resolveCanonicalNotificationOwner(ctx, recipientClerkUserId);
    if (!owner) return [];
    const rows = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", owner.ownerKey))
      .collect();
    return rows
      .filter((row) => row.isActive !== false)
      .map((row) => ({
        subscriptionId: row._id,
        endpoint: row.endpoint,
        p256dh: row.p256dh,
        auth: row.auth,
        vapidKeyVersion: row.vapidKeyVersion,
      }));
  },
});

const retryableFailures = new Set([
  "network_provider",
  "unknown_retryable",
  "temporarily_failed",
  "rate_limited",
  "server_error",
]);

export const _internalBeginDelivery = internalMutation({
  args: {
    notificationId: v.id("userNotifications"),
    subscriptionId: v.id("pushSubscriptions"),
  },
  handler: async (ctx, { notificationId, subscriptionId }) => {
    const [notification, subscription] = await Promise.all([
      ctx.db.get(notificationId),
      ctx.db.get(subscriptionId),
    ]);
    if (!notification || !subscription || subscription.isActive === false) {
      return { shouldSend: false as const, attemptCount: 0 };
    }
    const existing = await ctx.db
      .query("notificationDeliveries")
      .withIndex("by_notification_subscription", (q) =>
        q.eq("notificationId", notificationId).eq("subscriptionId", subscriptionId),
      )
      .first();
    if (existing) {
      const canRetry =
        existing.status === "failed" &&
        existing.attemptCount < 3 &&
        (existing.nextRetryAt ?? 0) <= Date.now() &&
        retryableFailures.has(existing.failureCategory ?? "");
      if (!canRetry) {
        return { shouldSend: false as const, attemptCount: existing.attemptCount };
      }
      const attemptCount = existing.attemptCount + 1;
      await ctx.db.patch(existing._id, {
        status: "queued",
        attemptCount,
        lastAttemptAt: Date.now(),
        failureCategory: undefined,
        failureCode: undefined,
        nextRetryAt: undefined,
      });
      return { shouldSend: true as const, attemptCount };
    }
    const announcementId =
      notification.sourceType === "announcement" && notification.sourceReference
        ? (ctx.db.normalizeId("pushAnnouncements", notification.sourceReference) ?? undefined)
        : undefined;
    await ctx.db.insert("notificationDeliveries", {
      notificationId,
      subscriptionId,
      announcementId,
      channel: "push",
      status: "queued",
      attemptCount: 1,
      createdAt: Date.now(),
      lastAttemptAt: Date.now(),
    });
    return { shouldSend: true as const, attemptCount: 1 };
  },
});

export const _internalCompleteDelivery = internalMutation({
  args: {
    notificationId: v.id("userNotifications"),
    subscriptionId: v.id("pushSubscriptions"),
    status: v.union(
      v.literal("sent"),
      v.literal("failed"),
      v.literal("subscription_expired"),
      v.literal("skipped"),
    ),
    failureCategory: v.optional(failureCategory),
    failureCode: v.optional(v.string()),
    nextRetryAt: v.optional(v.number()),
  },
  handler: async (
    ctx,
    { notificationId, subscriptionId, status, failureCategory, failureCode, nextRetryAt },
  ) => {
    const row = await ctx.db
      .query("notificationDeliveries")
      .withIndex("by_notification_subscription", (q) =>
        q.eq("notificationId", notificationId).eq("subscriptionId", subscriptionId),
      )
      .first();
    if (!row || row.status !== "queued") return null;
    const now = Date.now();
    await ctx.db.patch(row._id, {
      status,
      failureCategory,
      failureCode,
      nextRetryAt,
      sentAt: status === "sent" ? now : undefined,
      failedAt: status === "failed" || status === "subscription_expired" ? now : undefined,
    });
    return null;
  },
});

export const _internalRefreshDispatchSummary = internalMutation({
  args: {
    notificationId: v.id("userNotifications"),
    noSubscription: v.optional(v.boolean()),
  },
  handler: async (ctx, { notificationId, noSubscription }) => {
    const notification = await ctx.db.get(notificationId);
    if (!notification) return null;
    if (noSubscription) {
      await ctx.db.patch(notificationId, {
        pushDeliveryStatus: "no_subscription",
        pushSubscriptionsFound: 0,
        pushSentCount: 0,
        pushFailedCount: 0,
        pushLastAttemptAt: Date.now(),
      });
      return null;
    }
    const rows = await ctx.db
      .query("notificationDeliveries")
      .withIndex("by_notification", (q) => q.eq("notificationId", notificationId))
      .collect();
    const sent = rows.filter((row) => row.status === "sent").length;
    const failed = rows.filter(
      (row) => row.status === "failed" || row.status === "subscription_expired",
    ).length;
    const pushDeliveryStatus =
      rows.length === 0 ||
      rows.some((row) => row.status === "queued" || (row.nextRetryAt ?? 0) > Date.now())
        ? ("queued" as const)
        : sent === rows.length
          ? ("sent" as const)
          : failed === rows.length
            ? ("failed" as const)
            : ("partial_failure" as const);
    await ctx.db.patch(notificationId, {
      pushDeliveryStatus,
      pushSubscriptionsFound: rows.length,
      pushSentCount: sent,
      pushFailedCount: failed,
      pushLastAttemptAt: Date.now(),
    });
    return null;
  },
});
