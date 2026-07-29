// Phase 5 — Native Web Push (DB layer).
//
// Queries + mutations for managing push subscriptions. Sending the
// actual notifications uses the `web-push` Node library and lives in
// `convex/pushActions.ts` (separate file with "use node" directive
// because Convex isolates Node-only modules into action runtime).
//
// Subscription record uniquely keyed by endpoint URL. Same clerkUserId
// can have multiple endpoints (one per device). Admin fan-out reads
// all rows; per-failure 410 cleanup happens server-side in actions.

import { ConvexError, v } from "convex/values";
import { internal } from "./_generated/api";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { requireAdmin } from "./admin_auth";
import { requireCurrentClerkUserId } from "./authz";
import { canReceiveAnnouncementNotification } from "./notifications";
import { getVapidKeyVersion } from "../src/lib/vapid-key-version";
import { summarizeAnnouncementDelivery } from "../src/lib/announcement-delivery-summary";

declare const console: { error: (...args: unknown[]) => void };

type ProfileAudienceRow = {
  clerkUserId: string;
  participationStatus?: string;
  allowNotifications?: boolean;
  memberStatus?: string;
  moderationStatus?: string;
};

type PushSubscriptionAudienceRow = {
  clerkUserId: string;
  endpoint: string;
  isActive?: boolean;
  vapidKeyVersion?: string;
  inactiveReason?: string;
  lastSuccessfulPushAt?: number;
  lastSuccessAt?: number;
};

type SubscribePushResult =
  | { ok: true; status: "active"; action: "created" | "updated" }
  | {
      ok: false;
      code: "UNAUTHENTICATED" | "INVALID_SUBSCRIPTION_PAYLOAD" | "SERVER_ERROR";
    };

function isActiveSubscription(row: { isActive?: boolean }) {
  return row.isActive !== false;
}

function isValidActivePushSubscription(row: PushSubscriptionAudienceRow) {
  return (
    isActiveSubscription(row) && row.endpoint.trim().length > 0 && row.clerkUserId.trim().length > 0
  );
}

export function computeAnnouncementAudienceStats(input: {
  profiles: ProfileAudienceRow[];
  subscriptions: PushSubscriptionAudienceRow[];
  currentVapidKeyVersion?: string | null;
}) {
  const activeProfiles = input.profiles.filter((profile) =>
    canReceiveAnnouncementNotification(profile),
  );
  const notificationProfiles = activeProfiles;
  const eligibleClerkUserIds = new Set(activeProfiles.map((profile) => profile.clerkUserId));
  const activePushMembers = new Set<string>();
  const uniqueActiveEndpoints = new Set<string>();

  for (const subscription of input.subscriptions) {
    if (!isValidActivePushSubscription(subscription)) continue;
    const clerkUserId = subscription.clerkUserId.trim();
    if (!eligibleClerkUserIds.has(clerkUserId)) continue;
    activePushMembers.add(clerkUserId);
    uniqueActiveEndpoints.add(subscription.endpoint.trim());
  }

  return {
    totalProfiles: input.profiles.length,
    activeMembers: activeProfiles.length,
    notificationMembers: notificationProfiles.length,
    pushActiveMembers: activePushMembers.size,
    activePushDevices: uniqueActiveEndpoints.size,
    inactivePushDevices: input.subscriptions.filter((row) => row.isActive === false).length,
    vapidMismatchDevices: input.subscriptions.filter(
      (row) =>
        row.isActive !== false &&
        input.currentVapidKeyVersion &&
        row.vapidKeyVersion !== input.currentVapidKeyVersion,
    ).length,
    expiredEndpoints: input.subscriptions.filter((row) => row.inactiveReason === "endpoint_expired")
      .length,
    lastSuccessfulPushAt:
      input.subscriptions.reduce(
        (latest, row) => Math.max(latest, row.lastSuccessfulPushAt ?? row.lastSuccessAt ?? 0),
        0,
      ) || null,
    inboxEligibleProfiles: activeProfiles.length,
    // Backward-compatible names for existing callers.
    pushSubscribers: uniqueActiveEndpoints.size,
    pushUsers: activePushMembers.size,
    targetMembers: input.profiles.length,
  };
}

function getPushConfigStatus() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  const configured = Boolean(publicKey && privateKey && subject);
  return {
    configured,
    publicKey: configured ? publicKey : null,
    publicKeyConfigured: Boolean(publicKey),
    privateKeyConfigured: Boolean(privateKey),
    subjectConfigured: Boolean(subject),
    vapidKeyVersion: publicKey ? getVapidKeyVersion(publicKey) : null,
  };
}

export function buildExistingPushSubscriptionPatch(input: {
  existing: {
    clerkUserId: string;
    deviceLabel?: string;
    userAgent?: string;
    platform?: string;
    environment?: string;
    expirationTime?: number;
    previousClerkUserId?: string;
  };
  clerkUserId: string;
  p256dh: string;
  auth: string;
  deviceLabel?: string;
  userAgent?: string;
  platform?: string;
  environment?: string;
  expirationTime?: number;
  vapidKeyVersion: string;
  now: number;
}) {
  const previousClerkUserId =
    input.existing.clerkUserId !== input.clerkUserId
      ? input.existing.clerkUserId
      : input.existing.previousClerkUserId;
  return {
    clerkUserId: input.clerkUserId,
    ...(previousClerkUserId ? { previousClerkUserId } : {}),
    p256dh: input.p256dh,
    auth: input.auth,
    deviceLabel: input.deviceLabel ?? input.existing.deviceLabel,
    userAgent: input.userAgent ?? input.existing.userAgent,
    platform: input.platform ?? input.existing.platform,
    environment: input.environment ?? input.existing.environment,
    expirationTime: input.expirationTime ?? input.existing.expirationTime,
    vapidKeyVersion: input.vapidKeyVersion,
    isActive: true,
    inactiveReason: undefined,
    invalidatedAt: undefined,
    lastSeenAt: input.now,
    updatedAt: input.now,
  };
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

// ---------------------------------------------------------------------------
// Public read — frontend needs this for subscribe()
// ---------------------------------------------------------------------------

export const getVapidPublicKey = query({
  args: {},
  handler: async () => {
    return getPushConfigStatus().publicKey;
  },
});

export const getVapidConfig = query({
  args: {},
  handler: async () => {
    const config = getPushConfigStatus();
    return config.publicKey
      ? { publicKey: config.publicKey, vapidKeyVersion: config.vapidKeyVersion }
      : null;
  },
});

export const getMySubscriptions = query({
  args: { clerkUserId: v.string() },
  handler: async (ctx) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    const rows = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .collect();
    // Strip the auth secret from the response — never expose it to
    // the frontend after subscribe.
    return rows.filter(isActiveSubscription).map((r) => ({
      _id: r._id,
      endpoint: r.endpoint,
      deviceLabel: r.deviceLabel ?? null,
      subscribedAt: r.subscribedAt,
    }));
  },
});

export const getMyPushStatus = query({
  args: { clerkUserId: v.optional(v.string()) },
  handler: async (ctx) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    const rows = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .collect();
    const active = rows.filter(isActiveSubscription);
    const latest = active.reduce<(typeof active)[number] | null>((best, row) => {
      if (!best) return row;
      return (row.updatedAt ?? row.lastSeenAt ?? row.subscribedAt) >
        (best.updatedAt ?? best.lastSeenAt ?? best.subscribedAt)
        ? row
        : best;
    }, null);
    return {
      hasActiveSubscription: active.length > 0,
      activeDeviceCount: active.length,
      currentUserActiveDevices: active.length,
      environment: latest?.environment ?? null,
      updatedAt: latest?.updatedAt ?? latest?.lastSeenAt ?? latest?.subscribedAt ?? null,
      vapidKeyVersion: getPushConfigStatus().vapidKeyVersion,
      hasVapidMismatch: active.some(
        (row) =>
          row.vapidKeyVersion !== undefined &&
          row.vapidKeyVersion !== getPushConfigStatus().vapidKeyVersion,
      ),
    };
  },
});

// ---------------------------------------------------------------------------
// Mutations — public (member subscribes / unsubscribes themselves)
// ---------------------------------------------------------------------------

export const subscribePush = mutation({
  args: {
    clerkUserId: v.optional(v.string()),
    endpoint: v.optional(v.string()),
    p256dh: v.optional(v.string()),
    auth: v.optional(v.string()),
    deviceLabel: v.optional(v.string()),
    userAgent: v.optional(v.string()),
    platform: v.optional(v.string()),
    environment: v.optional(v.string()),
    expirationTime: v.optional(v.number()),
    replacedEndpoint: v.optional(v.string()),
  },
  handler: async (
    ctx,
    {
      endpoint,
      p256dh,
      auth,
      deviceLabel,
      userAgent,
      platform,
      environment,
      expirationTime,
      replacedEndpoint,
    },
  ): Promise<SubscribePushResult> => {
    let clerkUserId: string;
    try {
      clerkUserId = await requireCurrentClerkUserId(ctx);
    } catch {
      return { ok: false, code: "UNAUTHENTICATED" };
    }

    const normalizedEndpoint = endpoint?.trim();
    const normalizedP256dh = p256dh?.trim();
    const normalizedAuth = auth?.trim();
    if (
      !isNonEmptyString(normalizedEndpoint) ||
      !isNonEmptyString(normalizedP256dh) ||
      !isNonEmptyString(normalizedAuth)
    ) {
      return { ok: false, code: "INVALID_SUBSCRIPTION_PAYLOAD" };
    }

    try {
      const now = Date.now();
      const vapidKeyVersion = getPushConfigStatus().vapidKeyVersion;
      if (!vapidKeyVersion) return { ok: false, code: "SERVER_ERROR" };
      const oldEndpoint = replacedEndpoint?.trim();
      // Upsert by endpoint — same browser subscription can move across
      // accounts on logout/login without throwing duplicate ownership errors.
      const existingRows = await ctx.db
        .query("pushSubscriptions")
        .withIndex("by_endpoint", (q) => q.eq("endpoint", normalizedEndpoint))
        .collect();
      const existing = existingRows[0] ?? null;
      if (existing) {
        await ctx.db.patch(
          existing._id,
          buildExistingPushSubscriptionPatch({
            existing,
            clerkUserId,
            p256dh: normalizedP256dh,
            auth: normalizedAuth,
            deviceLabel,
            userAgent,
            platform,
            environment,
            expirationTime,
            vapidKeyVersion,
            now,
          }),
        );
        await Promise.all(existingRows.slice(1).map((row) => ctx.db.delete(row._id)));
      } else {
        await ctx.db.insert("pushSubscriptions", {
          clerkUserId,
          endpoint: normalizedEndpoint,
          p256dh: normalizedP256dh,
          auth: normalizedAuth,
          deviceLabel,
          userAgent,
          platform,
          environment,
          expirationTime,
          isActive: true,
          subscribedAt: now,
          lastSeenAt: now,
          createdAt: now,
          updatedAt: now,
          vapidKeyVersion,
        });
      }
      if (oldEndpoint && oldEndpoint !== normalizedEndpoint) {
        const oldRows = await ctx.db
          .query("pushSubscriptions")
          .withIndex("by_endpoint", (q) => q.eq("endpoint", oldEndpoint))
          .collect();
        await Promise.all(
          oldRows
            .filter((row) => row.clerkUserId === clerkUserId)
            .map((row) =>
              ctx.db.patch(row._id, {
                isActive: false,
                inactiveReason: "vapid_rotated",
                invalidatedAt: now,
                lastSeenAt: now,
                updatedAt: now,
              }),
            ),
        );
      }
      return { ok: true, status: "active", action: existing ? "updated" : "created" };
    } catch (error) {
      console.error("[push] subscribePush failed", {
        code: "SERVER_ERROR",
        clerkUserId,
        endpointPresent: Boolean(normalizedEndpoint),
        environment,
        error,
      });
      return { ok: false, code: "SERVER_ERROR" };
    }
  },
});

export const unsubscribePush = mutation({
  args: {
    clerkUserId: v.string(),
    endpoint: v.string(),
  },
  handler: async (ctx, { endpoint }) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    const existing = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", endpoint))
      .first();
    if (!existing) return null;
    if (existing.clerkUserId !== clerkUserId) {
      return { action: "ignored_cross_user" as const };
    }
    await ctx.db.patch(existing._id, {
      isActive: false,
      lastSeenAt: Date.now(),
      updatedAt: Date.now(),
    });
    return { action: "deactivated" as const };
  },
});

export const deactivatePushSubscriptionByEndpoint = mutation({
  args: {
    endpoint: v.string(),
  },
  handler: async (ctx, { endpoint }) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    const existing = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", endpoint))
      .first();
    if (!existing) return { action: "missing" as const };
    if (existing.clerkUserId !== clerkUserId) {
      return { action: "ignored_cross_user" as const };
    }
    await ctx.db.patch(existing._id, {
      isActive: false,
      lastSeenAt: Date.now(),
      updatedAt: Date.now(),
    });
    return { action: "deactivated" as const };
  },
});

// ---------------------------------------------------------------------------
// Admin reads
// ---------------------------------------------------------------------------

export const listAllSubscriptions = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const rows = await ctx.db.query("pushSubscriptions").collect();
    return rows.filter(isActiveSubscription).map((r) => ({
      _id: r._id,
      deviceLabel: r.deviceLabel ?? null,
      isActive: r.isActive ?? true,
      subscribedAt: r.subscribedAt,
      lastSeenAt: r.lastSeenAt,
      vapidKeyVersion: r.vapidKeyVersion ?? null,
    }));
  },
});

export const getPushDebugStatus = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const config = getPushConfigStatus();
    const rows = await ctx.db.query("pushSubscriptions").collect();
    const active = rows.filter(isActiveSubscription);
    return {
      configured: config.configured,
      publicKeyConfigured: config.publicKeyConfigured,
      privateKeyConfigured: config.privateKeyConfigured,
      subjectConfigured: config.subjectConfigured,
      totalSubscriptions: rows.length,
      activeSubscriptions: active.length,
      inactiveSubscriptions: rows.length - active.length,
      vapidKeyVersion: config.vapidKeyVersion,
      vapidMismatchSubscriptions: active.filter(
        (row) => row.vapidKeyVersion !== config.vapidKeyVersion,
      ).length,
      expiredEndpoints: rows.filter((row) => row.inactiveReason === "endpoint_expired").length,
    };
  },
});

async function getAudienceStats(ctx: Parameters<typeof requireAdmin>[0]) {
  const [profiles, subscriptions] = (await Promise.all([
    ctx.db.query("profiles").collect(),
    ctx.db.query("pushSubscriptions").collect(),
  ])) as [ProfileAudienceRow[], PushSubscriptionAudienceRow[]];
  return computeAnnouncementAudienceStats({
    profiles,
    subscriptions,
    currentVapidKeyVersion: getPushConfigStatus().vapidKeyVersion,
  });
}

export const getAnnouncementAudienceStats = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    return getAudienceStats(ctx);
  },
});

export const listAnnouncementHistory = query({
  args: { adminToken: v.string(), limit: v.optional(v.number()) },
  handler: async (ctx, { adminToken, limit }) => {
    await requireAdmin(ctx, adminToken);
    const max = Math.min(Math.max(Math.floor(limit ?? 50), 1), 50);
    const rows = await ctx.db
      .query("pushAnnouncements")
      .withIndex("by_sentAt")
      .order("desc")
      .take(max);
    return await Promise.all(
      rows.map(async (row) => {
        const [recipients, deliveries] = await Promise.all([
          ctx.db
            .query("userNotifications")
            .withIndex("by_sourceType_sourceReference", (q) =>
              q.eq("sourceType", "announcement").eq("sourceReference", String(row._id)),
            )
            .collect(),
          ctx.db
            .query("notificationDeliveries")
            .withIndex("by_announcement", (q) => q.eq("announcementId", row._id))
            .collect(),
        ]);
        const legacyDeliveryDetails =
          !row.idempotencyKey && recipients.length === 0 && deliveries.length === 0;
        const summary =
          deliveries.length > 0
            ? summarizeAnnouncementDelivery({
                inboxRecipients: recipients,
                deviceDeliveries: deliveries,
              })
            : {
                inboxRecipientCount: recipients.length,
                pushReadyMemberCount: recipients.filter(
                  (recipient) => (recipient.pushSubscriptionsFound ?? 0) > 0,
                ).length,
                profilesWithoutSubscription: recipients.filter(
                  (recipient) => recipient.pushDeliveryStatus === "no_subscription",
                ).length,
                deviceAttemptCount: recipients.reduce(
                  (total, recipient) => total + (recipient.pushSubscriptionsFound ?? 0),
                  0,
                ),
                sentCount: recipients.reduce(
                  (total, recipient) => total + (recipient.pushSentCount ?? 0),
                  0,
                ),
                invalidEndpointCount: row.invalidEndpointCount ?? 0,
                temporaryFailureCount: row.temporaryFailureCount ?? 0,
                configIncidentCount: row.configIncidentCount ?? 0,
                permanentFailureCount: row.permanentFailureCount ?? 0,
                retryCount: row.retryCount ?? 0,
                operationState: recipients.some(
                  (recipient) => recipient.pushDeliveryStatus === "queued",
                )
                  ? ("retrying" as const)
                  : ("completed" as const),
              };
        const recoveredFailureCount =
          deliveries.length > 0
            ? summary.invalidEndpointCount +
              summary.temporaryFailureCount +
              summary.configIncidentCount
            : recipients.reduce((total, recipient) => total + (recipient.pushFailedCount ?? 0), 0);
        return {
          ...row,
          ...summary,
          successCount: summary.sentCount,
          failureCount: recoveredFailureCount,
          recipientCount: summary.inboxRecipientCount,
          legacyDeliveryDetails,
          deliveryLinkRepairNeeded:
            !legacyDeliveryDetails && deliveries.length === 0 && summary.deviceAttemptCount > 0,
          deliveryRecordingError:
            !legacyDeliveryDetails && recipients.length === 0 && row.recipientCount > 0,
        };
      }),
    );
  },
});

type RoomLookupRow = { roomCode: string };

function extractRoomCodeFromAnnouncementLink(link: string | undefined): string | null {
  const raw = String(link ?? "").trim();
  if (!raw) return null;

  const path = raw.startsWith("/") ? raw : raw.replace(/^https?:\/\/[^/]+/i, "");
  const match = path.match(/^\/room\/([^/?#]+)/);
  return match ? decodeURIComponent(match[1]) : null;
}

export function projectAnnouncementForPublicHome(
  row: {
    _id: unknown;
    title: string;
    body: string;
    link?: string;
    imageUrl?: string;
    sentAt: number;
  },
  existingRooms: readonly RoomLookupRow[],
) {
  const roomCode = extractRoomCodeFromAnnouncementLink(row.link);
  const roomExists =
    !roomCode ||
    existingRooms.some((room) => room.roomCode.toLowerCase() === roomCode.toLowerCase());

  return {
    _id: row._id,
    title: row.title,
    body: row.body,
    link: roomExists ? row.link : undefined,
    linkUnavailable: !roomExists,
    imageUrl: row.imageUrl,
    sentAt: row.sentAt,
  };
}

export const listLatestAnnouncements = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    const max = Math.min(Math.max(limit ?? 3, 1), 10);
    const rows = await ctx.db
      .query("pushAnnouncements")
      .withIndex("by_sentAt")
      .order("desc")
      .take(max);
    const rooms = await ctx.db.query("rooms").collect();
    return rows.map((row) => projectAnnouncementForPublicHome(row, rooms));
  },
});

// ---------------------------------------------------------------------------
// Internal helpers for the Node action runtime (`convex/pushActions.ts`)
// — these expose the raw subscription rows (with p256dh + auth) that
// `web-push` needs to send. Internal-only so they can't be called
// directly from the frontend.
// ---------------------------------------------------------------------------

export const _internalGetMySubscriptions = internalQuery({
  args: { clerkUserId: v.string() },
  handler: async (ctx, { clerkUserId }) => {
    const rows = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .collect();
    return rows.filter(isActiveSubscription).map((r) => ({
      endpoint: r.endpoint,
      p256dh: r.p256dh,
      auth: r.auth,
      userAgent: r.userAgent,
      platform: r.platform,
      environment: r.environment,
    }));
  },
});

export const _internalListAllSubscriptions = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("pushSubscriptions").collect();
    const active = rows.filter(isActiveSubscription);
    // Join with profiles for the audit log so the admin sees a
    // recognisable nickname rather than an opaque clerkUserId.
    return await Promise.all(
      active.map(async (r) => {
        const profile = r.clerkUserId
          ? await ctx.db
              .query("profiles")
              .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", r.clerkUserId as string))
              .first()
          : null;
        return {
          endpoint: r.endpoint,
          p256dh: r.p256dh,
          auth: r.auth,
          userAgent: r.userAgent,
          platform: r.platform,
          environment: r.environment,
          // Identity fields (additive — existing callers ignore them).
          clerkUserId: r.clerkUserId ?? undefined,
          deviceLabel: r.deviceLabel ?? undefined,
          memberName: profile?.ingameNickname ?? undefined,
        };
      }),
    );
  },
});

export const _internalGetAnnouncementAudienceStats = internalQuery({
  args: {},
  handler: async (ctx) => {
    return getAudienceStats(ctx);
  },
});

export const _internalDeleteSubscription = internalMutation({
  args: { endpoint: v.string() },
  handler: async (ctx, { endpoint }) => {
    const row = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", endpoint))
      .first();
    if (row) await ctx.db.delete(row._id);
    return null;
  },
});

export const _internalMarkSubscriptionDelivery = internalMutation({
  args: {
    endpoint: v.string(),
    ok: v.boolean(),
    gone: v.optional(v.boolean()),
    failureReason: v.optional(v.string()),
  },
  handler: async (ctx, { endpoint, ok, gone, failureReason }) => {
    const row = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", endpoint))
      .first();
    if (!row) return null;
    const now = Date.now();
    if (ok) {
      await ctx.db.patch(row._id, {
        isActive: true,
        lastSeenAt: now,
        updatedAt: now,
        lastSuccessAt: now,
        lastSuccessfulPushAt: now,
        consecutiveFailureCount: 0,
        lastFailureCode: undefined,
        inactiveReason: undefined,
        invalidatedAt: undefined,
      });
      return null;
    }
    await ctx.db.patch(row._id, {
      isActive: gone ? false : row.isActive !== false,
      updatedAt: now,
      lastFailureAt: now,
      failureReason,
      lastFailureCode: failureReason,
      consecutiveFailureCount: (row.consecutiveFailureCount ?? 0) + 1,
      inactiveReason: gone ? "endpoint_expired" : row.inactiveReason,
      invalidatedAt: gone ? now : row.invalidatedAt,
    });
    return null;
  },
});

export const _internalLogAnnouncement = internalMutation({
  args: {
    title: v.string(),
    body: v.string(),
    link: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    sentBy: v.optional(v.string()),
    recipientCount: v.number(),
    successCount: v.number(),
    failureCount: v.number(),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("pushAnnouncements", {
      ...args,
      sentAt: Date.now(),
    });
  },
});

export const _internalUpdateAnnouncementDelivery = internalMutation({
  args: {
    announcementId: v.id("pushAnnouncements"),
    successCount: v.number(),
    failureCount: v.number(),
  },
  handler: async (ctx, { announcementId, successCount, failureCount }) => {
    await ctx.db.patch(announcementId, {
      successCount,
      failureCount,
    });
    return null;
  },
});

// Validates an admin token from inside an action via `ctx.runQuery`.
// `requireAdmin` lives in admin_auth.ts and uses `ctx.db` directly,
// which actions don't have — so we call it from this internal query.
export const _internalValidateAdminToken = internalQuery({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    return true;
  },
});

// ---------------------------------------------------------------------------
// Phase: announcement image upload (admin-gated).
//
// Two-step upload pattern, matching the existing room/community image
// flows:
//   1. Admin requests a one-shot signed URL via
//      `generateAnnouncementImageUploadUrl`.
//   2. Browser POSTs the file to that URL → Convex returns a storageId.
//   3. Admin frontend resolves the storageId to a public URL via
//      `getAnnouncementImageUrl` and saves it on the announcement.
//
// We don't store the storageId on the announcement row — announcements
// are append-only audit history, and resolving the URL once at send
// time is sufficient. (Trade-off: orphan storage entries accumulate
// over time; volume is too low to warrant cleanup automation.)
// ---------------------------------------------------------------------------

export const generateAnnouncementImageUploadUrl = mutation({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    return await ctx.storage.generateUploadUrl();
  },
});

export const getAnnouncementImageUrl = query({
  args: { adminToken: v.string(), storageId: v.id("_storage") },
  handler: async (ctx, { adminToken, storageId }) => {
    await requireAdmin(ctx, adminToken);
    const metadata = await ctx.db.system.get("_storage", storageId);
    if (
      !metadata ||
      !["image/png", "image/jpeg", "image/webp"].includes(metadata.contentType ?? "") ||
      metadata.size <= 0 ||
      metadata.size > 2 * 1024 * 1024
    ) {
      throw new ConvexError("Gambar announcement tidak valid.");
    }
    return await ctx.storage.getUrl(storageId);
  },
});

// ---------------------------------------------------------------------------
// Phase: per-recipient delivery report.
//
// Internal write — the Node action (`pushActions.ts`) calls this once
// per attempt. The admin UI reads via the public-but-admin-gated
// `listDeliveriesForAnnouncement` query.
//
// Endpoint URLs are fingerprinted (last 8 chars only) before storing
// so the audit log cannot leak a device-identifying push URL.
// ---------------------------------------------------------------------------

export const _internalLogDelivery = internalMutation({
  args: {
    announcementId: v.id("pushAnnouncements"),
    clerkUserId: v.optional(v.string()),
    memberName: v.optional(v.string()),
    deviceLabel: v.optional(v.string()),
    endpointFingerprint: v.optional(v.string()),
    status: v.union(v.literal("delivered"), v.literal("failed"), v.literal("skipped")),
    errorCode: v.optional(v.string()),
    errorMessage: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("announcementDeliveries", {
      ...args,
      createdAt: Date.now(),
    });
    return null;
  },
});

export const listDeliveriesForAnnouncement = query({
  args: {
    adminToken: v.string(),
    announcementId: v.id("pushAnnouncements"),
  },
  handler: async (ctx, { adminToken, announcementId }) => {
    await requireAdmin(ctx, adminToken);
    const recipients = await ctx.db
      .query("userNotifications")
      .withIndex("by_sourceType_sourceReference", (q) =>
        q.eq("sourceType", "announcement").eq("sourceReference", String(announcementId)),
      )
      .collect();
    const linkedRows = await ctx.db
      .query("notificationDeliveries")
      .withIndex("by_announcement", (q) => q.eq("announcementId", announcementId))
      .collect();
    const canonicalRows =
      linkedRows.length > 0
        ? linkedRows
        : // ponytail: bounded recovery for ≤303 recipients; remove after production backfill
          // verifies every announcement delivery has announcementId.
          (
            await Promise.all(
              recipients.map((recipient) =>
                ctx.db
                  .query("notificationDeliveries")
                  .withIndex("by_notification", (q) => q.eq("notificationId", recipient._id))
                  .collect(),
              ),
            )
          ).flat();
    if (canonicalRows.length > 0 || recipients.length > 0) {
      const profiles = await ctx.db.query("profiles").collect();
      const recipientById = new Map(recipients.map((recipient) => [recipient._id, recipient]));
      const rows = await Promise.all(
        canonicalRows.map(async (row) => {
          const subscription = await ctx.db.get(row.subscriptionId);
          const recipient = recipientById.get(row.notificationId);
          const profile = profiles.find(
            (candidate) =>
              candidate.clerkUserId ===
              (recipient?.recipientClerkUserId ?? subscription?.clerkUserId),
          );
          const resultCategory =
            row.status === "sent"
              ? "sent"
              : row.status === "subscription_expired"
                ? "invalid_endpoint"
                : row.failureCategory === "vapid_auth"
                  ? "configuration_failure"
                  : row.status === "queued"
                    ? "retrying"
                    : "temporary_failure";
          return {
            _id: String(row._id),
            profileKey: String(row.notificationId),
            memberName: profile?.ingameNickname ?? null,
            deviceLabel: subscription?.deviceLabel ?? null,
            status:
              row.status === "sent"
                ? ("delivered" as const)
                : row.status === "skipped"
                  ? ("skipped" as const)
                  : ("failed" as const),
            resultCategory,
            errorCode: row.failureCode ?? row.failureCategory ?? null,
            errorMessage:
              resultCategory === "sent"
                ? "Push accepted oleh provider."
                : resultCategory === "invalid_endpoint"
                  ? "Endpoint sudah mati atau kedaluwarsa."
                  : resultCategory === "configuration_failure"
                    ? "Provider menolak konfigurasi push."
                    : resultCategory === "retrying"
                      ? "Menunggu retry terjadwal."
                      : "Gangguan provider sementara.",
            retryCount: Math.max(0, row.attemptCount - 1),
            createdAt: row.lastAttemptAt ?? row.createdAt,
          };
        }),
      );
      for (const recipient of recipients) {
        if (recipient.pushDeliveryStatus !== "no_subscription") continue;
        const profile = profiles.find(
          (candidate) => candidate.clerkUserId === recipient.recipientClerkUserId,
        );
        rows.push({
          _id: String(recipient._id),
          profileKey: String(recipient._id),
          memberName: profile?.ingameNickname ?? null,
          deviceLabel: null,
          status: "skipped",
          resultCategory: "no_subscription",
          errorCode: null,
          errorMessage: "Inbox delivered; tidak ada subscription aktif.",
          retryCount: 0,
          createdAt: recipient.pushLastAttemptAt ?? recipient.createdAt,
        });
      }
      return rows.sort(
        (a, b) =>
          (a.status === "failed" ? 0 : a.status === "skipped" ? 1 : 2) -
            (b.status === "failed" ? 0 : b.status === "skipped" ? 1 : 2) ||
          a.createdAt - b.createdAt,
      );
    }
    const rows = await ctx.db
      .query("announcementDeliveries")
      .withIndex("by_announcement", (q) => q.eq("announcementId", announcementId))
      .collect();
    // Failed first, then skipped, then delivered — admin's eye lands
    // on what needs attention.
    const order: Record<string, number> = {
      failed: 0,
      skipped: 1,
      delivered: 2,
    };
    rows.sort(
      (a, b) => (order[a.status] ?? 9) - (order[b.status] ?? 9) || a.createdAt - b.createdAt,
    );
    return rows.map((r) => ({
      _id: String(r._id),
      profileKey: String(r._id),
      memberName: r.memberName ?? null,
      deviceLabel: r.deviceLabel ?? null,
      status: r.status,
      resultCategory: r.status === "delivered" ? "sent" : (r.errorCode ?? r.status),
      errorCode: r.errorCode ?? null,
      errorMessage: r.errorMessage ?? null,
      retryCount: 0,
      createdAt: r.createdAt,
    }));
  },
});

export const _internalBackfillAnnouncementDeliveryIds = internalMutation({
  args: { cursor: v.optional(v.string()) },
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.query("notificationDeliveries").paginate({
      cursor: cursor ?? null,
      numItems: 100,
    });
    let patched = 0;
    for (const row of page.page) {
      if (row.announcementId) continue;
      const notification = await ctx.db.get(row.notificationId);
      const announcementId =
        notification?.sourceType === "announcement" && notification.sourceReference
          ? ctx.db.normalizeId("pushAnnouncements", notification.sourceReference)
          : null;
      if (!announcementId) continue;
      await ctx.db.patch(row._id, { announcementId });
      patched += 1;
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.push._internalBackfillAnnouncementDeliveryIds, {
        cursor: page.continueCursor,
      });
    }
    return {
      scanned: page.page.length,
      patched,
      scheduledNextBatch: !page.isDone,
    };
  },
});

// ---------------------------------------------------------------------------
// Admin: delete a sent announcement from history.
//
// Cascade — removes the pushAnnouncements row AND its
// announcementDeliveries audit rows so we don't leave orphaned
// delivery logs pointing at a deleted announcement.
//
// Note: this only deletes the HISTORY record. It does NOT recall a
// push already delivered to devices (web push can't be un-sent).
// ---------------------------------------------------------------------------
export const deleteAnnouncement = mutation({
  args: {
    adminToken: v.string(),
    announcementId: v.id("pushAnnouncements"),
  },
  handler: async (ctx, { adminToken, announcementId }) => {
    await requireAdmin(ctx, adminToken);

    const announcement = await ctx.db.get(announcementId);
    if (!announcement) {
      // Idempotent — already gone is success, not an error.
      return { deleted: false, deliveriesRemoved: 0 };
    }

    // Cascade: remove delivery audit rows first.
    const deliveries = await ctx.db
      .query("announcementDeliveries")
      .withIndex("by_announcement", (q) => q.eq("announcementId", announcementId))
      .collect();
    for (const d of deliveries) {
      await ctx.db.delete(d._id);
    }

    await ctx.db.delete(announcementId);
    return { deleted: true, deliveriesRemoved: deliveries.length };
  },
});
