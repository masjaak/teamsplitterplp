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
import { requireAdmin, requireAdminCapability } from "./admin_auth";
import { requireCurrentClerkUserId } from "./authz";

import {
  buildExistingPushSubscriptionPatch,
  getPushConfigStatus,
  isActiveSubscription,
  isNonEmptyString,
  type SubscribePushResult,
} from "./pushSubscriptionModel";
import { getAudienceStats } from "./pushAudience";
import {
  getAnnouncementHistory,
  getAnnouncementDeliveryRows,
  projectAnnouncementForPublicHome,
} from "./pushAnnouncementQueries";

// Pure helper import compatibility; registered public/internal APIs remain here.
export { buildExistingPushSubscriptionPatch } from "./pushSubscriptionModel";
export { computeAnnouncementAudienceStats } from "./pushAudience";
export { projectAnnouncementForPublicHome } from "./pushAnnouncementQueries";

declare const console: { error: (...args: unknown[]) => void };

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

export const getAnnouncementAudienceStats = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdminCapability(ctx, adminToken, "announcements");
    return getAudienceStats(ctx);
  },
});

export const listAnnouncementHistory = query({
  args: { adminToken: v.string(), limit: v.optional(v.number()) },
  handler: async (ctx, { adminToken, limit }) => {
    await requireAdminCapability(ctx, adminToken, "announcements");
    return getAnnouncementHistory(ctx, limit);
  },
});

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
    await requireAdminCapability(ctx, adminToken, "announcements");
    return await ctx.storage.generateUploadUrl();
  },
});

export const getAnnouncementImageUrl = query({
  args: { adminToken: v.string(), storageId: v.id("_storage") },
  handler: async (ctx, { adminToken, storageId }) => {
    await requireAdminCapability(ctx, adminToken, "announcements");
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
    await requireAdminCapability(ctx, adminToken, "announcements");
    return getAnnouncementDeliveryRows(ctx, announcementId);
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
    await requireAdminCapability(ctx, adminToken, "announcements");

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
