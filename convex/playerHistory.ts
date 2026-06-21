// Phase 10 — Calendar engagement tracking + Player history aggregation.
//
// `logCalendarEngagement` is public (allowlisted) — frontend logs each
// "Tambah ke Kalender" tap. `getPlayerHistory` aggregates a member's
// participation: total tournaments, tournaments won, attendance rate,
// most-played role.

import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./admin_auth";
import { resolveClerkUserId } from "./authz";

// ---------------------------------------------------------------------------
// Phase 10 — Calendar engagement
// ---------------------------------------------------------------------------

export const logCalendarEngagement = mutation({
  args: {
    clerkUserId: v.string(),
    roomId: v.id("rooms"),
    format: v.union(v.literal("google"), v.literal("ics")),
  },
  handler: async (ctx, { clerkUserId: clientClerkUserId, roomId, format }) => {
    const clerkUserId = await resolveClerkUserId(ctx, clientClerkUserId);
    await ctx.db.insert("calendarEngagement", {
      clerkUserId,
      roomId,
      format,
      addedAt: Date.now(),
    });
    return null;
  },
});

export const getCalendarEngagementSummary = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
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
      // Top 5 rooms by engagement count.
      topRooms: [...byRoom.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([roomId, count]) => ({ roomId, count })),
    };
  },
});

// ---------------------------------------------------------------------------
// Phase 10 — Player history aggregation
// ---------------------------------------------------------------------------

/**
 * Aggregate participation history for a single member. Pure-ish:
 * reads from existing tables (no new schema). Joins via
 * `profile.ingameNickname` → `players.nickname` (case-insensitive).
 *
 * Returns:
 *   - tournamentsParticipated: distinct rooms the member registered in
 *   - tournamentsWon: rooms where champion team contained this member
 *   - rsvpYesCount / attendancePresentCount: derived from Phase 3 + 8
 *   - mostPlayedRole: derived from `assignedRole` modal
 */
export const getPlayerHistory = query({
  args: { clerkUserId: v.string() },
  handler: async (ctx, { clerkUserId }) => {
    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .first();
    if (!profile) {
      return {
        tournamentsParticipated: 0,
        tournamentsWon: 0,
        rsvpYesCount: 0,
        attendancePresentCount: 0,
        mostPlayedRole: null,
      };
    }

    const nicknameNorm = profile.ingameNickname.trim().toLowerCase();

    // Profiles store ingameNickname normalized to lower-case. Room
    // registrations created from that profile preserve the same value, so this
    // indexed lookup avoids scanning every player row on each /profile visit.
    const myPlayerRows = await ctx.db
      .query("players")
      .withIndex("by_nickname", (q) => q.eq("nickname", nicknameNorm))
      .collect();

    const distinctRoomIds = new Set(
      myPlayerRows.map((p) => (p as { roomId?: string }).roomId).filter(Boolean),
    );
    const tournamentsParticipated = distinctRoomIds.size;

    // Wins: only inspect brackets for rooms this player actually joined.
    const roomCodeById = new Map<string, string>();
    for (const p of myPlayerRows) {
      const roomId = (p as { roomId?: string }).roomId;
      const roomCode = (p as { roomCode?: string }).roomCode;
      if (roomId && roomCode) roomCodeById.set(roomId, roomCode);
    }
    const championByRoom = new Map<string, string>();
    for (const [roomId, roomCode] of roomCodeById) {
      const bracket = await ctx.db
        .query("brackets")
        .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
        .first();
      if (bracket?.status === "Finished" && bracket.championTeamName) {
        championByRoom.set(roomId, bracket.championTeamName);
      }
    }
    let tournamentsWon = 0;
    for (const p of myPlayerRows) {
      const roomId = (p as { roomId?: string }).roomId;
      const teamName = (p as { teamName?: string | null }).teamName;
      if (roomId && teamName && championByRoom.get(roomId) === teamName) {
        tournamentsWon += 1;
      }
    }

    // RSVP / attendance counts (Phase 3 / 8).
    const responses = await ctx.db
      .query("tournamentResponses")
      .withIndex("by_clerkUserId_roomId", (q) =>
        q.eq("clerkUserId", clerkUserId),
      )
      .collect();
    const rsvpYesCount = responses.filter((r) => r.response === "yes").length;

    const attendanceRows = await ctx.db
      .query("matchAttendance")
      .withIndex("by_clerkUserId_roomId", (q) =>
        q.eq("clerkUserId", clerkUserId),
      )
      .collect();
    const attendancePresentCount = attendanceRows.filter(
      (a) => a.status === "present" || a.status === "late",
    ).length;

    // Most-played role: count assignedRole frequency.
    const roleCounts = new Map<string, number>();
    for (const p of myPlayerRows) {
      const role = (p as { assignedRole?: string }).assignedRole;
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
    };
  },
});
