// Phase 6 — Live community stats aggregation.
//
// Public + admin queries that aggregate counts across the whole DB.
// HomeTab + admin dashboard subscribe via useQuery — Convex pushes
// updates whenever any underlying row changes (no polling).
//
// Performance note: these queries collect entire tables (rooms ~50,
// profiles ~200, etc.). At current community scale (<1000 docs total)
// this is fine. If we exceed ~5000 docs, switch to indexed counters
// or denormalised stats table.

import { v } from "convex/values";
import { query } from "./_generated/server";
import { requireAdmin } from "./admin_auth";
import { LANDING_SLOT_KEYS, normalizeSlotKey } from "./landingAssets";
import { detectSuspiciousUserText } from "./lib/securityText";

// Status values used by `rooms.status` field. Keep aligned with
// `convex/rooms.ts` writes.
const ROOM_STATUS = {
  open: "Open",
  closed: "Closed",
  archived: "Archived",
} as const;

function isSuspiciousReview(review: {
  displayName: string;
  publicTag?: string;
  roleLabel: string;
  reviewText: string;
  securityFlagged?: boolean;
}) {
  return (
    review.securityFlagged === true ||
    detectSuspiciousUserText(review.displayName).suspicious ||
    detectSuspiciousUserText(review.publicTag ?? "").suspicious ||
    detectSuspiciousUserText(review.roleLabel).suspicious ||
    detectSuspiciousUserText(review.reviewText).suspicious
  );
}

const BRACKET_STATUS = {
  draft: "Draft",
  active: "Active",
  finished: "Finished",
} as const;

type PublicRoomRow = {
  createdAt: number;
  status: string;
};

function buildDailyTrend(timestamps: number[], days = 7) {
  const now = Date.now();
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  start.setDate(start.getDate() - (days - 1));
  const startMs = start.getTime();
  const buckets = Array.from({ length: days }, () => 0);

  for (const timestamp of timestamps) {
    if (timestamp < startMs) continue;
    const index = Math.floor((timestamp - startMs) / (24 * 60 * 60 * 1000));
    if (index >= 0 && index < days) buckets[index] += 1;
  }

  return buckets;
}

export function filterPublicActiveRooms<T extends PublicRoomRow>(rooms: readonly T[]): T[] {
  return rooms
    .filter((room) => room.status !== ROOM_STATUS.archived)
    .sort((a, b) => b.createdAt - a.createdAt);
}

// ---------------------------------------------------------------------------
// Public — Home tab
// ---------------------------------------------------------------------------

export const getLiveCommunityStats = query({
  args: {},
  handler: async (ctx) => {
    // Profiles count (members onboarded).
    const profiles = await ctx.db.query("profiles").collect();
    const totalMembers = profiles.length;

    // Rooms — split by status so HomeTab can show "X tournament aktif".
    const allRooms = await ctx.db.query("rooms").collect();
    const openRooms = allRooms.filter((r) => r.status === ROOM_STATUS.open).length;
    const closedRooms = allRooms.filter((r) => r.status === ROOM_STATUS.closed).length;
    const totalRooms = allRooms.length;

    // Tournaments finished (brackets where status = finished).
    const allBrackets = await ctx.db.query("brackets").collect();
    const finishedTournaments = allBrackets.filter(
      (b) => b.status === BRACKET_STATUS.finished,
    ).length;

    // Distribution snapshot — most recent active snapshot.
    const activeSnapshot = await ctx.db
      .query("distributionSnapshots")
      .withIndex("by_status", (q) => q.eq("status", "active"))
      .order("desc")
      .first();
    const totalCities = activeSnapshot?.totalCities ?? 0;
    const totalProvinces = activeSnapshot?.totalProvinces ?? 0;

    // Latest active room (Open or Closed but not archived) for the
    // "Tournament Aktif" card on Home.
    const activeRooms = filterPublicActiveRooms(allRooms);
    const latestActiveRoom = activeRooms[0]
      ? {
          _id: activeRooms[0]._id,
          roomCode: activeRooms[0].roomCode,
          title: activeRooms[0].title,
          status: activeRooms[0].status,
          matchTime: activeRooms[0].matchTime,
          maxPlayers: activeRooms[0].maxPlayers,
        }
      : null;

    return {
      totalMembers,
      totalProvinces,
      totalCities,
      totalRooms,
      openRooms,
      closedRooms,
      finishedTournaments,
      latestActiveRoom,
    };
  },
});

// ---------------------------------------------------------------------------
// Admin — operational dashboard
// ---------------------------------------------------------------------------

export const getAdminDashboardStats = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);

    const signedUsers = await ctx.db.query("signedUsers").collect();
    const allRooms = await ctx.db.query("rooms").collect();
    const allBrackets = await ctx.db.query("brackets").collect();
    const allReviews = await ctx.db.query("publicReviews").collect();
    const landingAssets = await ctx.db.query("landingImageAssets").collect();
    const analyticsEvents = await ctx.db.query("analyticsEvents").collect();

    // Today's RSVP yes count — across all rooms.
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayMs = todayStart.getTime();
    const last24hMs = Date.now() - 24 * 60 * 60 * 1000;
    const sevenDaysAgoMs = Date.now() - 7 * 24 * 60 * 60 * 1000;
    const todayResponses = await ctx.db
      .query("tournamentResponses")
      .filter((q) => q.gte(q.field("updatedAt"), todayMs))
      .collect();
    const todayYes = todayResponses.filter((r) => r.response === "yes").length;
    const todayMaybe = todayResponses.filter((r) => r.response === "maybe").length;
    const todayNo = todayResponses.filter((r) => r.response === "no").length;

    // Push subscribers count.
    const subs = (await ctx.db.query("pushSubscriptions").collect()).filter(
      (s) => s.isActive !== false,
    );

    // Last announcement sent.
    const lastAnnouncement = await ctx.db
      .query("pushAnnouncements")
      .withIndex("by_sentAt")
      .order("desc")
      .first();

    // Rooms by status.
    const openRooms = allRooms.filter((r) => r.status === ROOM_STATUS.open).length;
    const closedRooms = allRooms.filter((r) => r.status === ROOM_STATUS.closed).length;
    const archivedRooms = allRooms.filter((r) => r.status === ROOM_STATUS.archived).length;

    // Brackets by status.
    const draftBrackets = allBrackets.filter((b) => b.status === BRACKET_STATUS.draft).length;
    const activeBrackets = allBrackets.filter((b) => b.status === BRACKET_STATUS.active).length;
    const finishedBrackets = allBrackets.filter((b) => b.status === BRACKET_STATUS.finished).length;

    // Signed-user growth — one row per Clerk user seen by the app.
    const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
    const newSignedUsersLast30d = signedUsers.filter((u) => u.createdAt >= thirtyDaysAgo).length;
    const newSignedUsersLast24h = signedUsers.filter((u) => u.createdAt >= last24hMs).length;
    const landingViews = analyticsEvents.filter((event) => event.eventType === "landing_view");
    const appOpens = analyticsEvents.filter(
      (event) => event.eventType === "app_open" || event.eventType === "sign_in_seen",
    );
    const pendingReviews = allReviews.filter(
      (review) => review.status === "pending" && !isSuspiciousReview(review),
    ).length;
    const approvedVisibleReviews = allReviews.filter(
      (review) =>
        review.status === "approved" &&
        review.consentPublic &&
        review.isVisible !== false &&
        !isSuspiciousReview(review),
    ).length;
    const activeLandingSlots = new Set(
      landingAssets
        .filter(
          (asset) =>
            asset.isActive &&
            (asset.storageId || asset.images?.some((image) => image.isActive !== false)),
        )
        .map((asset) => normalizeSlotKey(asset.slotKey))
        .filter((slotKey) =>
          LANDING_SLOT_KEYS.includes(slotKey as (typeof LANDING_SLOT_KEYS)[number]),
        ),
    );
    const latestPendingReviews = allReviews
      .filter((review) => review.status === "pending" && !isSuspiciousReview(review))
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 3)
      .map((review) => ({
        id: String(review._id),
        displayName: review.displayName,
        publicTag: review.publicTag,
        roleLabel: review.roleLabel,
        reviewText: review.reviewText,
        createdAt: review.createdAt,
      }));
    const latestActiveRoom = allRooms
      .filter((room) => room.status !== ROOM_STATUS.archived)
      .sort((a, b) => b.createdAt - a.createdAt)[0];

    return {
      members: {
        total: signedUsers.length,
        newLast30d: newSignedUsersLast30d,
        newLast24h: newSignedUsersLast24h,
        activeLast24h: signedUsers.filter((user) => user.lastSeenAt >= last24hMs).length,
      },
      rooms: {
        total: allRooms.length,
        open: openRooms,
        closed: closedRooms,
        archived: archivedRooms,
      },
      brackets: {
        total: allBrackets.length,
        draft: draftBrackets,
        active: activeBrackets,
        finished: finishedBrackets,
      },
      todayRsvp: {
        yes: todayYes,
        maybe: todayMaybe,
        no: todayNo,
        total: todayResponses.length,
      },
      pushSubscribers: subs.length,
      landingViews: {
        total: landingViews.length,
        today: landingViews.filter((event) => event.createdAt >= todayMs).length,
        last7d: landingViews.filter((event) => event.createdAt >= sevenDaysAgoMs).length,
        trend7d: buildDailyTrend(landingViews.map((event) => event.createdAt)),
      },
      appOpens: {
        total: appOpens.length,
        last24h: appOpens.filter((event) => event.createdAt >= last24hMs).length,
        activeUsersLast24h: new Set(
          appOpens
            .filter((event) => event.createdAt >= last24hMs && event.clerkUserId)
            .map((event) => event.clerkUserId),
        ).size,
        trend7d: buildDailyTrend(appOpens.map((event) => event.createdAt)),
      },
      trends: {
        signedUsers7d: buildDailyTrend(signedUsers.map((user) => user.createdAt)),
        landingViews7d: buildDailyTrend(landingViews.map((event) => event.createdAt)),
        appOpens7d: buildDailyTrend(appOpens.map((event) => event.createdAt)),
      },
      reviews: {
        pending: pendingReviews,
        approvedVisible: approvedVisibleReviews,
        latestPending: latestPendingReviews,
      },
      landingAssets: {
        totalSlots: LANDING_SLOT_KEYS.length,
        activeSlots: activeLandingSlots.size,
        emptySlots: Math.max(0, LANDING_SLOT_KEYS.length - activeLandingSlots.size),
        emptyRequiredSlots: landingAssets.some(
          (asset) => asset.slotKey === "hero_visual" && asset.storageId,
        )
          ? 0
          : 1,
      },
      activeRoom: latestActiveRoom
        ? {
            title: latestActiveRoom.title,
            roomCode: latestActiveRoom.roomCode,
            status: latestActiveRoom.status,
          }
        : null,
      lastAnnouncement: lastAnnouncement
        ? {
            title: lastAnnouncement.title,
            sentAt: lastAnnouncement.sentAt,
            successCount: lastAnnouncement.successCount,
            recipientCount: lastAnnouncement.recipientCount,
          }
        : null,
    };
  },
});
