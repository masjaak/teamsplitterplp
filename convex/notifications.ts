import { paginationOptsValidator } from "convex/server";
import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from "./_generated/server";
import { requireAdmin } from "./admin_auth";
import {
  isEligibleMemberProfile,
  requireCurrentClerkUserId,
} from "./authz";
import { evaluateCommunityInviteRecipient } from "./communityInvites";

const notificationType = v.union(
  v.literal("system"),
  v.literal("announcement"),
  v.literal("verification"),
  v.literal("event"),
  v.literal("room"),
  v.literal("community_invite"),
);
const notificationPriority = v.union(v.literal("normal"), v.literal("high"));
const notificationActionType = v.union(
  v.literal("none"),
  v.literal("open_inbox"),
  v.literal("open_room"),
  v.literal("open_event"),
  v.literal("open_profile"),
  v.literal("community_invite"),
);
const failureCategory = v.union(
  v.literal("subscription_expired"),
  v.literal("permission_revoked"),
  v.literal("network_provider"),
  v.literal("vapid_auth"),
  v.literal("invalid_subscription"),
  v.literal("unknown_retryable"),
);

export const NOTIFICATION_RETENTION_MS = 48 * 60 * 60 * 1000;
const CLEANUP_NOTIFICATION_BATCH_SIZE = 20;
const CLEANUP_DELIVERY_BATCH_SIZE = 50;

const createArgs = {
  recipientClerkUserId: v.string(),
  type: notificationType,
  title: v.string(),
  body: v.string(),
  priority: notificationPriority,
  actionType: notificationActionType,
  actionReference: v.optional(v.string()),
  sourceType: v.optional(v.string()),
  sourceReference: v.optional(v.string()),
  dedupeKey: v.optional(v.string()),
  expiresAt: v.optional(v.number()),
};

type CreateNotificationInput = {
  recipientClerkUserId: string;
  type: Doc<"userNotifications">["type"];
  title: string;
  body: string;
  priority: Doc<"userNotifications">["priority"];
  actionType: Doc<"userNotifications">["actionType"];
  actionReference?: string;
  sourceType?: string;
  sourceReference?: string;
  dedupeKey?: string;
  expiresAt?: number;
};

type NotificationOwner = {
  profile: Doc<"profiles">;
  ownerKey: string;
};

export async function resolveCanonicalNotificationOwner(
  ctx: MutationCtx | QueryCtx,
  input: Doc<"profiles"> | string,
): Promise<NotificationOwner | null> {
  const ownerKey = (typeof input === "string" ? input : input.clerkUserId).trim();
  if (!ownerKey) return null;
  const profiles = await ctx.db
    .query("profiles")
    .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", ownerKey))
    .take(2);
  if (
    profiles.length !== 1 ||
    (typeof input !== "string" && profiles[0]._id !== input._id)
  ) {
    return null;
  }
  return { profile: profiles[0], ownerKey };
}

const safeReference = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/;
const htmlTag = /<\/?[a-z][^>]*>/i;

export function notificationEffectiveExpiresAt(input: {
  createdAt: number;
  expiresAt?: number;
}) {
  return input.expiresAt ?? input.createdAt + NOTIFICATION_RETENTION_MS;
}

export function notificationIsExpired(
  input: { createdAt: number; expiresAt?: number },
  now = Date.now(),
) {
  return now >= notificationEffectiveExpiresAt(input);
}

function notificationExpiryAt(createdAt: number, requestedExpiresAt?: number) {
  if (
    requestedExpiresAt !== undefined &&
    (!Number.isFinite(requestedExpiresAt) || requestedExpiresAt <= createdAt)
  ) {
    throw new ConvexError("Waktu kedaluwarsa notifikasi tidak valid.");
  }
  return Math.min(requestedExpiresAt ?? createdAt + NOTIFICATION_RETENTION_MS, createdAt + NOTIFICATION_RETENTION_MS);
}

function requiredText(value: string, label: string, max: number) {
  const clean = value.trim();
  if (!clean || clean.length > max || htmlTag.test(clean)) {
    throw new ConvexError(`${label} notifikasi tidak valid.`);
  }
  return clean;
}

function optionalReference(value: string | undefined, label: string, max = 160) {
  const clean = value?.trim();
  if (!clean) return undefined;
  if (clean.length > max || clean.includes("//") || !safeReference.test(clean)) {
    throw new ConvexError(`${label} notifikasi tidak valid.`);
  }
  return clean;
}

function validateAction(actionType: CreateNotificationInput["actionType"], reference?: string) {
  const clean = optionalReference(reference, "Referensi aksi", 120);
  if (actionType === "open_room" && !clean) {
    throw new ConvexError("Referensi Room wajib tersedia.");
  }
  if (
    clean &&
    actionType !== "open_room" &&
    actionType !== "open_event"
  ) {
    throw new ConvexError("Aksi notifikasi tidak menerima referensi.");
  }
  return clean;
}

export function canReceiveVerificationNotification(profile: Doc<"profiles"> | null) {
  return Boolean(
    profile &&
      profile.memberStatus !== "rejected" &&
      profile.memberStatus !== "banned" &&
      profile.moderationStatus !== "blocked" &&
      profile.moderationStatus !== "security_review" &&
      profile.participationStatus === "active",
  );
}

export async function createNotification(ctx: MutationCtx, input: CreateNotificationInput) {
  const owner = await resolveCanonicalNotificationOwner(ctx, input.recipientClerkUserId);
  if (!owner) throw new ConvexError("Penerima notifikasi tidak valid.");
  const { ownerKey: recipientClerkUserId, profile } = owner;
  const canReceive =
    input.type === "community_invite"
      ? evaluateCommunityInviteRecipient(profile).status === "eligible"
      : input.type === "verification"
        ? canReceiveVerificationNotification(profile)
        : isEligibleMemberProfile(profile);
  if (!canReceive) {
    throw new ConvexError("Penerima notifikasi tidak tersedia.");
  }

  const dedupeKey = optionalReference(input.dedupeKey, "Dedupe key");
  if (dedupeKey) {
    const existing = await ctx.db
      .query("userNotifications")
      .withIndex("by_recipient_dedupeKey", (q) =>
        q.eq("recipientClerkUserId", recipientClerkUserId).eq("dedupeKey", dedupeKey),
      )
      .first();
    if (existing) return { notificationId: existing._id, created: false as const };
  }

  const title = requiredText(input.title, "Judul", 100);
  const body = requiredText(input.body, "Isi", 2_000);
  const actionReference = validateAction(input.actionType, input.actionReference);
  const sourceType = optionalReference(input.sourceType, "Tipe sumber", 80);
  const sourceReference = optionalReference(input.sourceReference, "Referensi sumber");
  const createdAt = Date.now();
  const expiresAt = notificationExpiryAt(createdAt, input.expiresAt);
  const notificationId = await ctx.db.insert("userNotifications", {
    recipientClerkUserId,
    type: input.type,
    title,
    body,
    priority: input.priority,
    actionType: input.actionType,
    actionReference,
    sourceType,
    sourceReference,
    dedupeKey,
    createdAt,
    expiresAt,
    pushDeliveryStatus: "queued",
  });
  await ctx.scheduler.runAfter(0, internal.notificationActions.deliverNotification, {
    notificationId,
  });
  return { notificationId, created: true as const };
}

async function requireInboxOwner(ctx: MutationCtx | QueryCtx) {
  const clerkUserId = await requireCurrentClerkUserId(ctx);
  const owner = await resolveCanonicalNotificationOwner(ctx, clerkUserId);
  const profile = owner?.profile;
  if (
    !owner ||
    !profile ||
    profile.memberStatus === "rejected" ||
    profile.memberStatus === "banned" ||
    profile.moderationStatus === "blocked" ||
    profile.moderationStatus === "security_review" ||
    profile.participationStatus !== "active"
  ) {
    throw new ConvexError("Akses Inbox belum tersedia.");
  }
  return owner;
}

function resolveAnnouncementAction(link: string | undefined): {
  link?: string;
  actionType: CreateNotificationInput["actionType"];
  actionReference?: string;
} {
  const clean = link?.trim();
  if (!clean || clean === "/" || clean === "/home" || clean === "/member/home") {
    return { link: clean, actionType: "open_inbox" };
  }
  const room = clean.match(/^\/room\/([A-Za-z0-9][A-Za-z0-9._:-]{0,119})$/);
  if (room) return { link: clean, actionType: "open_room", actionReference: room[1] };
  if (clean === "/upcoming-event") return { link: clean, actionType: "open_event" };
  if (clean === "/profile") return { link: clean, actionType: "open_profile" };
  throw new ConvexError("Tujuan announcement harus berupa route internal yang didukung.");
}

async function createAuthorizedAdminTest(
  ctx: MutationCtx,
  args: { recipientClerkUserId: string; idempotencyKey: string },
) {
  const idempotencyKey = requiredText(args.idempotencyKey, "Idempotency key", 120);
  const result = await createNotification(ctx, {
    recipientClerkUserId: args.recipientClerkUserId,
    type: "system",
    title: "Test Notifikasi Pak Login Pak",
    body: "Notifikasi ini digunakan untuk memastikan Inbox dan push perangkatmu bekerja.",
    priority: "normal",
    actionType: "open_inbox",
    sourceType: "admin_test",
    sourceReference: idempotencyKey,
    dedupeKey: `admin-test:${idempotencyKey}`,
  });
  const subscriptionsFound = await ctx.db
    .query("pushSubscriptions")
    .withIndex("by_clerkUserId", (q) =>
      q.eq("clerkUserId", args.recipientClerkUserId.trim()),
    )
    .filter((q) => q.neq(q.field("isActive"), false))
    .take(50);
  return {
    notificationId: result.notificationId,
    inboxCreated: result.created,
    pushQueued: result.created,
    subscriptionsFound: subscriptionsFound.length,
  };
}

function projectListRow(row: Doc<"userNotifications">) {
  return {
    notificationId: row._id,
    type: row.type,
    title: row.title,
    bodyPreview: row.body.length > 160 ? `${row.body.slice(0, 159).trim()}…` : row.body,
    priority: row.priority,
    actionType: row.actionType,
    actionReference: row.actionReference ?? null,
    createdAt: row.createdAt,
    readAt: row.readAt ?? null,
    expiresAt: row.expiresAt ?? null,
  };
}

function projectDetail(row: Doc<"userNotifications">) {
  return {
    ...projectListRow(row),
    body: row.body,
  };
}

export const _internalCreate = internalMutation({
  args: createArgs,
  handler: createNotification,
});

export const createAdminTestNotification = mutation({
  args: {
    adminToken: v.string(),
    recipientClerkUserId: v.string(),
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    return createAuthorizedAdminTest(ctx, args);
  },
});

export const _internalCreateAdminTestNotification = internalMutation({
  args: {
    adminToken: v.string(),
    recipientClerkUserId: v.string(),
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    return createAuthorizedAdminTest(ctx, args);
  },
});

export const _internalCreateAnnouncement = internalMutation({
  args: {
    adminToken: v.string(),
    title: v.string(),
    body: v.string(),
    link: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    idempotencyKey: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const idempotencyKey = requiredText(args.idempotencyKey, "Idempotency key", 120);
    const existing = await ctx.db
      .query("pushAnnouncements")
      .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", idempotencyKey))
      .first();
    if (existing) {
      return {
        announcementId: existing._id,
        recipientCount: existing.recipientCount,
        inboxCreated: 0,
        pushQueued: 0,
        notificationIds: [] as Id<"userNotifications">[],
      };
    }

    const title = requiredText(args.title, "Judul", 100);
    const body = requiredText(args.body, "Isi", 300);
    const action = resolveAnnouncementAction(args.link);
    const profiles = await ctx.db.query("profiles").collect();
    const recipientClerkUserIds = [
      ...new Set(
        profiles
          .filter((profile) => isEligibleMemberProfile(profile))
          .map((profile) => profile.clerkUserId),
      ),
    ];
    const announcementId = await ctx.db.insert("pushAnnouncements", {
      title,
      body,
      link: action.link,
      imageUrl: args.imageUrl,
      recipientCount: recipientClerkUserIds.length,
      successCount: 0,
      failureCount: 0,
      idempotencyKey,
      sentAt: Date.now(),
    });
    let inboxCreated = 0;
    const notificationIds: Id<"userNotifications">[] = [];
    for (const recipientClerkUserId of recipientClerkUserIds) {
      const created = await createNotification(ctx, {
        recipientClerkUserId,
        type: "announcement",
        title,
        body,
        priority: "normal",
        actionType: action.actionType,
        actionReference: action.actionReference,
        sourceType: "announcement",
        sourceReference: String(announcementId),
        dedupeKey: `announcement:${announcementId}`,
      });
      if (created.created) inboxCreated += 1;
      if (created.created) notificationIds.push(created.notificationId);
    }
    return {
      announcementId,
      recipientCount: recipientClerkUserIds.length,
      inboxCreated,
      pushQueued: inboxCreated,
      notificationIds,
    };
  },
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
        .withIndex("by_recipient_createdAt", (q) =>
          q.eq("recipientClerkUserId", owner.ownerKey),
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
    if (
      !row ||
      row.recipientClerkUserId !== owner.ownerKey ||
      notificationIsExpired(row)
    ) {
      return null;
    }
    return projectDetail(row);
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
    return {
      notificationId: row._id,
      recipientClerkUserId: row.recipientClerkUserId,
      type: row.type,
      title: row.title,
      body: row.body,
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
    return { deletedNotifications, deletedDeliveries, clearedCampaignRecipients, scheduledNextBatch };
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
      }));
  },
});

const retryableFailures = new Set([
  "network_provider",
  "unknown_retryable",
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
        existing.attemptCount < 2 &&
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
      });
      return { shouldSend: true as const, attemptCount };
    }
    await ctx.db.insert("notificationDeliveries", {
      notificationId,
      subscriptionId,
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
  },
  handler: async (ctx, { notificationId, subscriptionId, status, failureCategory }) => {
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
      rows.length === 0 || rows.some((row) => row.status === "queued")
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

export type NotificationId = Id<"userNotifications">;
