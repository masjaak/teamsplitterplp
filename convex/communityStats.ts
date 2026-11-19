// Phase 6 — Live community stats aggregation.
//
// Public + admin queries that aggregate counts across the whole DB.
// HomeTab + admin dashboard subscribe via useQuery — Convex pushes
// updates whenever any underlying row changes (no polling).
//
// Admin paths are deliberately bounded and indexed. Historical analytics
// totals live in a small counter record so new analytics writes do not make
// the operational dashboard re-read the event table.

import { v } from "convex/values";
import { query } from "./_generated/server";
import { requireAdmin, requireAdminCapability } from "./admin_auth";
import { buildLandingAssetStats } from "./landingAssetDefinitions";
import { detectSuspiciousUserText } from "./lib/securityText";
import { isActiveRoomStatus } from "./roomStatus";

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

export const ADMIN_DASHBOARD_LIMITS = {
  signedUsers: 2_000,
  rooms: 500,
  bracketsPerStatus: 500,
  reviewsPerStatus: 500,
  landingAssets: 100,
  responsesToday: 2_000,
  subscriptionsPerState: 2_000,
  analyticsEventsPerType: 2_000,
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
    .filter((room) => isActiveRoomStatus(room.status))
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
    const totalMembers = profiles.filter((profile) => !profile.membershipDeletedAt).length;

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

    // Latest active room (Open or Closed) for the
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
    await requireAdminCapability(ctx, adminToken, "dashboard");

    const signedUsers = await ctx.db
      .query("signedUsers")
      .withIndex("by_createdAt")
      .order("desc")
      .take(ADMIN_DASHBOARD_LIMITS.signedUsers);
    const allRooms = await ctx.db
      .query("rooms")
      .withIndex("by_createdAt")
      .order("desc")
      .take(ADMIN_DASHBOARD_LIMITS.rooms);
    const [draftRows, activeRows, finishedRows] = await Promise.all(
      [BRACKET_STATUS.draft, BRACKET_STATUS.active, BRACKET_STATUS.finished].map((status) =>
        ctx.db
          .query("brackets")
          .withIndex("by_status", (q) => q.eq("status", status))
          .take(ADMIN_DASHBOARD_LIMITS.bracketsPerStatus),
      ),
    );
    const allBrackets = [...draftRows, ...activeRows, ...finishedRows];
    const [pendingReviewRows, approvedReviewRows] = await Promise.all([
      ctx.db
        .query("publicReviews")
        .withIndex("by_status_updatedAt", (q) => q.eq("status", "pending"))
        .order("desc")
        .take(ADMIN_DASHBOARD_LIMITS.reviewsPerStatus),
      ctx.db
        .query("publicReviews")
        .withIndex("by_status_updatedAt", (q) => q.eq("status", "approved"))
        .order("desc")
        .take(ADMIN_DASHBOARD_LIMITS.reviewsPerStatus),
    ]);
    const landingAssets = await ctx.db
      .query("landingImageAssets")
      .take(ADMIN_DASHBOARD_LIMITS.landingAssets);

    // Today's RSVP yes count — across all rooms.
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const todayMs = todayStart.getTime();
    const last24hMs = Date.now() - 24 * 60 * 60 * 1000;
    const todayResponses = await ctx.db
      .query("tournamentResponses")
      .withIndex("by_updatedAt", (q) => q.gte("updatedAt", todayMs))
      .take(ADMIN_DASHBOARD_LIMITS.responsesToday);
    const todayYes = todayResponses.filter((r) => r.response === "yes").length;
    const todayMaybe = todayResponses.filter((r) => r.response === "maybe").length;
    const todayNo = todayResponses.filter((r) => r.response === "no").length;

    // Push subscribers count.
    const [activeSubs, legacyActiveSubs] = await Promise.all([
      ctx.db
        .query("pushSubscriptions")
        .withIndex("by_isActive", (q) => q.eq("isActive", true))
        .take(ADMIN_DASHBOARD_LIMITS.subscriptionsPerState),
      ctx.db
        .query("pushSubscriptions")
        .withIndex("by_isActive", (q) => q.eq("isActive", undefined))
        .take(ADMIN_DASHBOARD_LIMITS.subscriptionsPerState),
    ]);
    const subs = [...activeSubs, ...legacyActiveSubs];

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
    const pendingReviews = pendingReviewRows.filter((review) => !isSuspiciousReview(review)).length;
    const approvedVisibleReviews = approvedReviewRows.filter(
      (review) =>
        review.consentPublic &&
        review.isVisible !== false &&
        !isSuspiciousReview(review),
    ).length;
    const landingAssetStats = buildLandingAssetStats(landingAssets);
    const latestPendingReviews = pendingReviewRows
      .filter((review) => !isSuspiciousReview(review))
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
      .filter((room) => isActiveRoomStatus(room.status))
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
      trends: {
        signedUsers7d: buildDailyTrend(signedUsers.map((user) => user.createdAt)),
      },
      reviews: {
        pending: pendingReviews,
        approvedVisible: approvedVisibleReviews,
        latestPending: latestPendingReviews,
      },
      landingAssets: landingAssetStats,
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
      limits: {
        ...ADMIN_DASHBOARD_LIMITS,
        signedUsersCapped: signedUsers.length >= ADMIN_DASHBOARD_LIMITS.signedUsers,
        roomsCapped: allRooms.length >= ADMIN_DASHBOARD_LIMITS.rooms,
        reviewsCapped:
          pendingReviewRows.length >= ADMIN_DASHBOARD_LIMITS.reviewsPerStatus ||
          approvedReviewRows.length >= ADMIN_DASHBOARD_LIMITS.reviewsPerStatus,
        responsesCapped: todayResponses.length >= ADMIN_DASHBOARD_LIMITS.responsesToday,
        subscriptionsCapped:
          activeSubs.length >= ADMIN_DASHBOARD_LIMITS.subscriptionsPerState ||
          legacyActiveSubs.length >= ADMIN_DASHBOARD_LIMITS.subscriptionsPerState,
      },
    };
  },
});

export const getAdminAnalyticsStats = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdminCapability(ctx, adminToken, "dashboard");
    const now = Date.now();
    const today = new Date(now);
    today.setHours(0, 0, 0, 0);
    const todayMs = today.getTime();
    const last24hMs = now - 24 * 60 * 60 * 1000;
    const sevenDaysAgoMs = now - 7 * 24 * 60 * 60 * 1000;
    const [landingViews, appOpens, signIns, counter] = await Promise.all([
      ctx.db
        .query("analyticsEvents")
        .withIndex("by_eventType_createdAt", (q) =>
          q.eq("eventType", "landing_view").gte("createdAt", sevenDaysAgoMs),
        )
        .take(ADMIN_DASHBOARD_LIMITS.analyticsEventsPerType),
      ctx.db
        .query("analyticsEvents")
        .withIndex("by_eventType_createdAt", (q) =>
          q.eq("eventType", "app_open").gte("createdAt", sevenDaysAgoMs),
        )
        .take(ADMIN_DASHBOARD_LIMITS.analyticsEventsPerType),
      ctx.db
        .query("analyticsEvents")
        .withIndex("by_eventType_createdAt", (q) =>
          q.eq("eventType", "sign_in_seen").gte("createdAt", sevenDaysAgoMs),
        )
        .take(ADMIN_DASHBOARD_LIMITS.analyticsEventsPerType),
      ctx.db
        .query("analyticsCounters")
        .withIndex("by_key", (q) => q.eq("key", "global"))
        .unique(),
    ]);
    const appEvents = [...appOpens, ...signIns];
    const complete = Boolean(counter?.backfilledAt);
    return {
      complete,
      capturedAt: counter?.backfilledAt ?? null,
      recentCapped:
        landingViews.length >= ADMIN_DASHBOARD_LIMITS.analyticsEventsPerType ||
        appOpens.length >= ADMIN_DASHBOARD_LIMITS.analyticsEventsPerType ||
        signIns.length >= ADMIN_DASHBOARD_LIMITS.analyticsEventsPerType,
      landingViews: {
        total: complete ? counter?.landingViews ?? 0 : null,
        today: landingViews.filter((event) => event.createdAt >= todayMs).length,
        last7d: landingViews.length,
        trend7d: buildDailyTrend(landingViews.map((event) => event.createdAt)),
      },
      appOpens: {
        total: complete ? (counter?.appOpens ?? 0) + (counter?.signIns ?? 0) : null,
        last24h: appEvents.filter((event) => event.createdAt >= last24hMs).length,
        activeUsersLast24h: new Set(
          appEvents
            .filter((event) => event.createdAt >= last24hMs && event.clerkUserId)
            .map((event) => event.clerkUserId),
        ).size,
        trend7d: buildDailyTrend(appEvents.map((event) => event.createdAt)),
      },
    };
  },
});
