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

import { v } from "convex/values";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { requireAdmin } from "./admin_auth";
import { requireCurrentClerkUserId } from "./authz";

declare const console: { error: (...args: unknown[]) => void };

type ProfileAudienceRow = {
  clerkUserId: string;
  participationStatus?: string;
  allowNotifications?: boolean;
};

type PushSubscriptionAudienceRow = {
  clerkUserId: string;
  endpoint: string;
  isActive?: boolean;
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
}) {
  const activeProfiles = input.profiles.filter(
    (profile) => profile.participationStatus !== "paused",
  );
  const notificationProfiles = activeProfiles.filter((profile) => profile.allowNotifications);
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
    isActive: true,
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
  },
  handler: async (
    ctx,
    { endpoint, p256dh, auth, deviceLabel, userAgent, platform, environment, expirationTime },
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
            now,
          }),
        );
        await Promise.all(existingRows.slice(1).map((row) => ctx.db.delete(row._id)));
        return { ok: true, status: "active", action: "updated" };
      }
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
      });
      return { ok: true, status: "active", action: "created" };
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
      clerkUserId: r.clerkUserId,
      endpoint: r.endpoint,
      deviceLabel: r.deviceLabel ?? null,
      isActive: r.isActive ?? true,
      subscribedAt: r.subscribedAt,
      lastSeenAt: r.lastSeenAt,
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
    };
  },
});

async function getAudienceStats(ctx: Parameters<typeof requireAdmin>[0]) {
  const [profiles, subscriptions] = (await Promise.all([
    ctx.db.query("profiles").collect(),
    ctx.db.query("pushSubscriptions").collect(),
  ])) as [ProfileAudienceRow[], PushSubscriptionAudienceRow[]];
  return computeAnnouncementAudienceStats({ profiles, subscriptions });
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
    const max = limit ?? 50;
    const rows = await ctx.db
      .query("pushAnnouncements")
      .withIndex("by_sentAt")
      .order("desc")
      .take(max);
    return rows;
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
      });
      return null;
    }
    await ctx.db.patch(row._id, {
      isActive: gone ? false : row.isActive !== false,
      updatedAt: now,
      lastFailureAt: now,
      failureReason,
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
      _id: r._id,
      clerkUserId: r.clerkUserId ?? null,
      memberName: r.memberName ?? null,
      deviceLabel: r.deviceLabel ?? null,
      endpointFingerprint: r.endpointFingerprint ?? null,
      status: r.status,
      errorCode: r.errorCode ?? null,
      errorMessage: r.errorMessage ?? null,
      createdAt: r.createdAt,
    }));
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
