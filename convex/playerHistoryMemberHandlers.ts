import type { MutationCtx, QueryCtx } from "./_generated/server";
import { requireAdmin } from "./admin_auth";
import { requireCurrentClerkUserId, requireVerifiedMember } from "./authz";
import type { AdminTokenArgs, LogCalendarEngagementArgs } from "./playerHistoryHandlerTypes";

export const logCalendarEngagementHandler = async (
  ctx: MutationCtx,
  { roomId, format }: LogCalendarEngagementArgs,
) => {
  const clerkUserId = await requireCurrentClerkUserId(ctx);
  await ctx.db.insert("calendarEngagement", {
    clerkUserId,
    roomId,
    format,
    addedAt: Date.now(),
  });
  return null;
};

export const getCalendarEngagementSummaryHandler = async (
  ctx: QueryCtx,
  { adminToken }: AdminTokenArgs,
) => {
  await requireAdmin(ctx, adminToken);
  const rows = await ctx.db.query("calendarEngagement").collect();
  const byFormat = { google: 0, ics: 0 };
  const uniqueUsers = new Set<string>();
  const byRoom = new Map<string, number>();
  for (const r of rows) {
    byFormat[r.format] += 1;
    uniqueUsers.add(r.clerkUserId);
    byRoom.set(r.roomId, (byRoom.get(r.roomId) ?? 0) + 1);
  }
  return {
    total: rows.length,
    uniqueUsers: uniqueUsers.size,
    byFormat,
    topRooms: [...byRoom.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([roomId, count]) => ({ roomId, count })),
  };
};

export const getPlayerHistoryHandler = async (ctx: QueryCtx) => {
  const profile = await requireVerifiedMember(ctx, { allowMissing: true });
  if (!profile) {
    return {
      tournamentsParticipated: 0,
      tournamentsWon: 0,
      rsvpYesCount: 0,
      attendancePresentCount: 0,
      mostPlayedRole: null,
      tournamentHistory: [],
      matchHistory: [],
    };
  }
  const { clerkUserId } = profile;

  // 2. Fetch linked tournament and match history from tables
  const tournamentHistory = await ctx.db
    .query("playerTournamentHistory")
    .withIndex("by_profileId", (q) => q.eq("profileId", profile._id))
    .collect();

  const matchHistory = await ctx.db
    .query("playerMatchHistory")
    .withIndex("by_profileId", (q) => q.eq("profileId", profile._id))
    .collect();

  // 3. Keep old metrics calculation for backwards compatibility
  const tournamentsParticipated = tournamentHistory.length;
  const tournamentsWon = tournamentHistory.filter(
    (h) => h.placement === 1 || h.resultLabel === "Champion",
  ).length;

  // RSVP / attendance counts (Phase 3 / 8).
  const responses = await ctx.db
    .query("tournamentResponses")
    .withIndex("by_clerkUserId_roomId", (q) => q.eq("clerkUserId", clerkUserId))
    .collect();
  const rsvpYesCount = responses.filter((r) => r.response === "yes").length;

  const attendanceRows = await ctx.db
    .query("matchAttendance")
    .withIndex("by_clerkUserId_roomId", (q) => q.eq("clerkUserId", clerkUserId))
    .collect();
  const attendancePresentCount = attendanceRows.filter(
    (a) => a.status === "present" || a.status === "late",
  ).length;

  // Most-played role: count role frequency from history.
  const roleCounts = new Map<string, number>();
  for (const h of tournamentHistory) {
    const role = h.role;
    if (role) {
      roleCounts.set(role, (roleCounts.get(role) ?? 0) + 1);
    }
  }
  let mostPlayedRole: string | null = null;
  let max = 0;
  for (const [role, count] of roleCounts) {
    if (count > max) {
      max = count;
      mostPlayedRole = role;
    }
  }

  return {
    tournamentsParticipated,
    tournamentsWon,
    rsvpYesCount,
    attendancePresentCount,
    mostPlayedRole,
    tournamentHistory: tournamentHistory.sort((a, b) => b.createdAt - a.createdAt),
    matchHistory: matchHistory.sort((a, b) => (b.matchDate ?? 0) - (a.matchDate ?? 0)),
  };
};
