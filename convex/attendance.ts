// Phase 8 — Match attendance (DB layer).
//
// Member self-check-ins or admin marks present/late/absent/no_show.
// One row per (clerkUserId, roomId). Reads/writes split:
//   - getMyAttendance      → owner-only
//   - getRoomAttendance    → admin-only detail view
//   - selfCheckIn          → member writes own attendance
//   - adminMarkAttendance  → admin-gated
//
// Cron-driven actions live in `attendanceActions.ts` ("use node").

import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import { isEligibleMemberProfile, requireVerifiedMember } from "./authz";
import { deriveCheckInStatus } from "../src/lib/attendance-state";
import { toAdminAttendanceRow } from "./dataStrip";

// ---------------------------------------------------------------------------
// Public reads
// ---------------------------------------------------------------------------

export const getMyAttendance = query({
  args: { clerkUserId: v.string(), roomId: v.id("rooms") },
  handler: async (ctx, { roomId }) => {
    const { clerkUserId } = await requireVerifiedMember(ctx);
    const row = await ctx.db
      .query("matchAttendance")
      .withIndex("by_clerkUserId_roomId", (q) =>
        q.eq("clerkUserId", clerkUserId).eq("roomId", roomId),
      )
      .first();
    if (!row) return null;
    return {
      _id: row._id,
      status: row.status,
      checkInAt: row.checkInAt ?? null,
      checkInMethod: row.checkInMethod ?? null,
      notes: row.notes ?? null,
      updatedAt: row.updatedAt,
    };
  },
});

export const getRoomAttendance = query({
  args: { adminToken: v.string(), roomId: v.id("rooms") },
  handler: async (ctx, { adminToken, roomId }) => {
    await requireAdminCapability(ctx, adminToken, "bracket_match");
    const rows = await ctx.db
      .query("matchAttendance")
      .withIndex("by_roomId", (q) => q.eq("roomId", roomId))
      .collect();

    // Join with profile.ingameNickname for display.
    const enriched = await Promise.all(
      rows.map(async (row) => {
        const profile = await ctx.db
          .query("profiles")
          .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", row.clerkUserId))
          .first();
        return toAdminAttendanceRow(row, profile);
      }),
    );
    return enriched;
  },
});

export const summarizeAttendance = query({
  args: { roomId: v.id("rooms") },
  handler: async (ctx, { roomId }) => {
    const rows = await ctx.db
      .query("matchAttendance")
      .withIndex("by_roomId", (q) => q.eq("roomId", roomId))
      .collect();
    const counts = {
      present: 0,
      late: 0,
      absent: 0,
      no_show: 0,
      total: rows.length,
    };
    for (const r of rows) counts[r.status] += 1;
    return counts;
  },
});

// ---------------------------------------------------------------------------
// Member writes — public
// ---------------------------------------------------------------------------

export const selfCheckIn = mutation({
  args: { clerkUserId: v.string(), roomId: v.id("rooms") },
  handler: async (ctx, { roomId }) => {
    const { clerkUserId } = await requireVerifiedMember(ctx);
    // Verify room exists + read matchAt for status derivation.
    const room = await ctx.db.get(roomId);
    if (!room) throw new ConvexError("Room tidak ditemukan.");

    // Optional: enforce member RSVP'd yes/maybe before check-in.
    // Currently we allow self-check-in regardless of RSVP — tournament
    // ops sometimes welcome ad-hoc joiners. Admin can adjust later.

    const matchAtMs = room.matchAt ? new Date(room.matchAt).getTime() : null;
    const now = Date.now();
    const status = deriveCheckInStatus(matchAtMs, now);

    const existing = await ctx.db
      .query("matchAttendance")
      .withIndex("by_clerkUserId_roomId", (q) =>
        q.eq("clerkUserId", clerkUserId).eq("roomId", roomId),
      )
      .first();

    // Don't downgrade an admin-marked status (absent / no_show /
    // already-present). Only allow self-check-in to write the first
    // status OR upgrade missing → present/late.
    if (existing && existing.checkInMethod === "admin") {
      throw new ConvexError("Status hadir lu udah di-set admin. Hubungi admin kalau salah.");
    }

    if (existing) {
      await ctx.db.patch(existing._id, {
        status,
        checkInAt: now,
        checkInMethod: "self",
        updatedAt: now,
      });
      return { id: existing._id, status, action: "updated" as const };
    }

    const id = await ctx.db.insert("matchAttendance", {
      clerkUserId,
      roomId,
      status,
      checkInAt: now,
      checkInMethod: "self",
      createdAt: now,
      updatedAt: now,
    });
    return { id, status, action: "created" as const };
  },
});

// ---------------------------------------------------------------------------
// Admin writes — gated
// ---------------------------------------------------------------------------

export const adminMarkAttendance = mutation({
  args: {
    adminToken: v.string(),
    clerkUserId: v.string(),
    roomId: v.id("rooms"),
    status: v.union(
      v.literal("present"),
      v.literal("late"),
      v.literal("absent"),
      v.literal("no_show"),
    ),
    notes: v.optional(v.string()),
    notedBy: v.optional(v.string()),
  },
  handler: async (ctx, { adminToken, clerkUserId, roomId, status, notes, notedBy }) => {
    await requireAdminCapability(ctx, adminToken, "bracket_match");

    const room = await ctx.db.get(roomId);
    if (!room) throw new ConvexError("Room tidak ditemukan.");

    const now = Date.now();
    const existing = await ctx.db
      .query("matchAttendance")
      .withIndex("by_clerkUserId_roomId", (q) =>
        q.eq("clerkUserId", clerkUserId).eq("roomId", roomId),
      )
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        status,
        // Set checkInAt only when present/late (actual attendance).
        checkInAt: status === "present" || status === "late" ? now : undefined,
        checkInMethod: "admin",
        notedBy,
        notes: notes?.trim() || undefined,
        updatedAt: now,
      });
      return { id: existing._id, action: "updated" as const };
    }
    const id = await ctx.db.insert("matchAttendance", {
      clerkUserId,
      roomId,
      status,
      checkInAt: status === "present" || status === "late" ? now : undefined,
      checkInMethod: "admin",
      notedBy,
      notes: notes?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    });
    return { id, action: "created" as const };
  },
});

export const clearAttendance = mutation({
  args: {
    adminToken: v.string(),
    clerkUserId: v.string(),
    roomId: v.id("rooms"),
  },
  handler: async (ctx, { adminToken, clerkUserId, roomId }) => {
    await requireAdminCapability(ctx, adminToken, "bracket_match");
    const existing = await ctx.db
      .query("matchAttendance")
      .withIndex("by_clerkUserId_roomId", (q) =>
        q.eq("clerkUserId", clerkUserId).eq("roomId", roomId),
      )
      .first();
    if (!existing) return null;
    await ctx.db.delete(existing._id);
    return null;
  },
});

// ---------------------------------------------------------------------------
// Internal helpers for the cron / actions runtime
// ---------------------------------------------------------------------------

/**
 * Find rooms whose matchAt is in the next ~45 minutes and that haven't
 * had their reminder fired yet. Cron uses this to fan-out push notifs.
 */
export const _internalFindUpcomingRoomsNeedingReminder = internalQuery({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const windowEnd = now + 45 * 60 * 1000;
    const allRooms = await ctx.db.query("rooms").collect();
    const upcoming: Array<{
      _id: import("./_generated/dataModel").Id<"rooms">;
      roomCode: string;
      title: string;
      matchAt: string;
      ogImageUrl: string | null;
    }> = [];
    for (const r of allRooms) {
      if (!r.matchAt) continue;
      if (r.reminderSentAt) continue;
      if (r.status === "Archived") continue;
      const matchMs = new Date(r.matchAt).getTime();
      // Within (now+15min, now+45min) — gives the cron some slack so a
      // room scheduled at exactly T-30min isn't missed by a 15-min
      // tick that fires just before.
      if (matchMs > windowEnd) continue;
      if (matchMs < now + 15 * 60 * 1000) continue;
      upcoming.push({
        _id: r._id,
        roomCode: r.roomCode,
        title: r.title,
        matchAt: r.matchAt,
        ogImageUrl: r.ogImageStorageId ? await ctx.storage.getUrl(r.ogImageStorageId) : null,
      });
    }
    return upcoming;
  },
});

export const _internalGetRsvpYesSubscribers = internalQuery({
  args: { roomId: v.id("rooms") },
  handler: async (ctx, { roomId }) => {
    // Find members who RSVP'd yes for this room.
    const responses = await ctx.db
      .query("tournamentResponses")
      .withIndex("by_roomId", (q) => q.eq("roomId", roomId))
      .collect();
    const yesUsers = responses.filter((r) => r.response === "yes").map((r) => r.clerkUserId);

    if (yesUsers.length === 0) return [];

    // Collect their push subscriptions.
    const subs: Array<{
      clerkUserId: string;
      endpoint: string;
      p256dh: string;
      auth: string;
      userAgent?: string;
      platform?: string;
    }> = [];
    for (const userId of yesUsers) {
      const userSubs = await ctx.db
        .query("pushSubscriptions")
        .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", userId))
        .collect();
      for (const s of userSubs) {
        if (s.isActive === false) continue;
        subs.push({
          clerkUserId: s.clerkUserId,
          endpoint: s.endpoint,
          p256dh: s.p256dh,
          auth: s.auth,
          userAgent: s.userAgent,
          platform: s.platform,
        });
      }
    }
    return subs;
  },
});

export const _internalGetRsvpYesRecipients = internalQuery({
  args: { roomId: v.id("rooms") },
  handler: async (ctx, { roomId }) => {
    const responses = await ctx.db
      .query("tournamentResponses")
      .withIndex("by_roomId", (q) => q.eq("roomId", roomId))
      .collect();
    const recipients = new Set<string>();
    for (const response of responses) {
      if (response.response !== "yes") continue;
      const profile = await ctx.db
        .query("profiles")
        .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", response.clerkUserId))
        .unique();
      if (isEligibleMemberProfile(profile)) recipients.add(response.clerkUserId);
    }
    return [...recipients];
  },
});

export const _internalMarkReminderSent = internalMutation({
  args: { roomId: v.id("rooms") },
  handler: async (ctx, { roomId }) => {
    await ctx.db.patch(roomId, { reminderSentAt: Date.now() });
    return null;
  },
});
