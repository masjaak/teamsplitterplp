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
import {
  internalMutation,
  internalQuery,
  mutation,
  query,
} from "./_generated/server";
import { requireAdmin } from "./admin_auth";

type ProfileAudienceRow = {
  participationStatus?: string;
  allowNotifications?: boolean;
};

type PushSubscriptionAudienceRow = {
  clerkUserId: string;
};

// ---------------------------------------------------------------------------
// Public read — frontend needs this for subscribe()
// ---------------------------------------------------------------------------

export const getVapidPublicKey = query({
  args: {},
  handler: async () => {
    const key = process.env.VAPID_PUBLIC_KEY;
    return key || null;
  },
});

export const getMySubscriptions = query({
  args: { clerkUserId: v.string() },
  handler: async (ctx, { clerkUserId }) => {
    const rows = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .collect();
    // Strip the auth secret from the response — never expose it to
    // the frontend after subscribe.
    return rows.map((r) => ({
      _id: r._id,
      endpoint: r.endpoint,
      deviceLabel: r.deviceLabel ?? null,
      subscribedAt: r.subscribedAt,
    }));
  },
});

// ---------------------------------------------------------------------------
// Mutations — public (member subscribes / unsubscribes themselves)
// ---------------------------------------------------------------------------

export const subscribePush = mutation({
  args: {
    clerkUserId: v.string(),
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
    deviceLabel: v.optional(v.string()),
  },
  handler: async (
    ctx,
    { clerkUserId, endpoint, p256dh, auth, deviceLabel },
  ) => {
    if (!endpoint || !p256dh || !auth) {
      throw new ConvexError("Subscription tidak valid.");
    }

    const now = Date.now();
    // Upsert by endpoint — same device re-subscribing should update,
    // not duplicate. Browsers can rotate p256dh+auth on resubscribe.
    const existing = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", endpoint))
      .first();
    if (existing) {
      await ctx.db.patch(existing._id, {
        clerkUserId,
        p256dh,
        auth,
        deviceLabel: deviceLabel ?? existing.deviceLabel,
        lastSeenAt: now,
      });
      return { id: existing._id, action: "updated" as const };
    }
    const id = await ctx.db.insert("pushSubscriptions", {
      clerkUserId,
      endpoint,
      p256dh,
      auth,
      deviceLabel,
      subscribedAt: now,
      lastSeenAt: now,
    });
    return { id, action: "created" as const };
  },
});

export const unsubscribePush = mutation({
  args: {
    clerkUserId: v.string(),
    endpoint: v.string(),
  },
  handler: async (ctx, { clerkUserId, endpoint }) => {
    const existing = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", endpoint))
      .first();
    if (!existing) return null;
    if (existing.clerkUserId !== clerkUserId) {
      throw new ConvexError("Bukan subscription lu.");
    }
    await ctx.db.delete(existing._id);
    return null;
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
    return rows.map((r) => ({
      _id: r._id,
      clerkUserId: r.clerkUserId,
      endpoint: r.endpoint,
      deviceLabel: r.deviceLabel ?? null,
      subscribedAt: r.subscribedAt,
      lastSeenAt: r.lastSeenAt,
    }));
  },
});

async function getAudienceStats(ctx: Parameters<typeof requireAdmin>[0]) {
  const [profiles, subscriptions] = (await Promise.all([
    ctx.db.query("profiles").collect(),
    ctx.db.query("pushSubscriptions").collect(),
  ])) as [ProfileAudienceRow[], PushSubscriptionAudienceRow[]];
  const activeProfiles = profiles.filter(
    (profile) => profile.participationStatus !== "paused",
  );
  const notificationProfiles = activeProfiles.filter(
    (profile) => profile.allowNotifications,
  );
  const uniquePushUsers = new Set(
    subscriptions.map((subscription) => subscription.clerkUserId),
  );

  return {
    totalProfiles: profiles.length,
    activeMembers: activeProfiles.length,
    notificationMembers: notificationProfiles.length,
    pushSubscribers: subscriptions.length,
    pushUsers: uniquePushUsers.size,
    targetMembers: profiles.length,
  };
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

export const listLatestAnnouncements = query({
  args: { limit: v.optional(v.number()) },
  handler: async (ctx, { limit }) => {
    const max = Math.min(Math.max(limit ?? 3, 1), 10);
    const rows = await ctx.db
      .query("pushAnnouncements")
      .withIndex("by_sentAt")
      .order("desc")
      .take(max);
    return rows.map((row) => ({
      _id: row._id,
      title: row.title,
      body: row.body,
      link: row.link,
      sentAt: row.sentAt,
    }));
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
    return rows.map((r) => ({
      endpoint: r.endpoint,
      p256dh: r.p256dh,
      auth: r.auth,
    }));
  },
});

export const _internalListAllSubscriptions = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("pushSubscriptions").collect();
    return rows.map((r) => ({
      endpoint: r.endpoint,
      p256dh: r.p256dh,
      auth: r.auth,
    }));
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

export const _internalLogAnnouncement = internalMutation({
  args: {
    title: v.string(),
    body: v.string(),
    link: v.optional(v.string()),
    sentBy: v.optional(v.string()),
    recipientCount: v.number(),
    successCount: v.number(),
    failureCount: v.number(),
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("pushAnnouncements", {
      ...args,
      sentAt: Date.now(),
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
