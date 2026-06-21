// Phase 3 — Tournament RSVP / Availability.
//
// Members signal availability per room before / during registration so
// admin can plan team counts. One row per (clerkUserId, roomId) —
// `setMyResponse` is upsert-style: insert on first call, patch on
// subsequent calls.
//
// Reads (`getMyResponse`, `summarizeResponses`, `listResponsesForRoom`)
// are PUBLIC — community is transparent, members can see who's
// available before deciding to commit.
//
// Writes (`setMyResponse`) are PUBLIC by design: members write their
// own response. The clerkUserId arg is currently frontend-trusted (no
// JWT integration yet); pre-prod migration will move this to
// `ctx.auth.getUserIdentity()` once Convex+Clerk JWT is wired.

import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { resolveClerkUserId } from "./authz";

const RESPONSE_VALUES = ["yes", "no", "maybe"] as const;
type Response = (typeof RESPONSE_VALUES)[number];

// ---------------------------------------------------------------------------

export const getMyResponse = query({
  args: { clerkUserId: v.string(), roomId: v.id("rooms") },
  handler: async (ctx, { clerkUserId, roomId }) => {
    const row = await ctx.db
      .query("tournamentResponses")
      .withIndex("by_clerkUserId_roomId", (q) =>
        q.eq("clerkUserId", clerkUserId).eq("roomId", roomId),
      )
      .first();
    if (!row) return null;
    return {
      _id: row._id,
      response: row.response,
      note: row.note ?? null,
      updatedAt: row.updatedAt,
    };
  },
});

export const summarizeResponses = query({
  args: { roomId: v.id("rooms") },
  handler: async (ctx, { roomId }) => {
    const rows = await ctx.db
      .query("tournamentResponses")
      .withIndex("by_roomId", (q) => q.eq("roomId", roomId))
      .collect();
    const counts = { yes: 0, no: 0, maybe: 0, total: rows.length };
    for (const row of rows) {
      counts[row.response] += 1;
    }
    return counts;
  },
});

/**
 * Returns full list with member names joined from `profiles`. Admin
 * uses this to see who responded what. Public for transparency, but
 * we redact email/phone PII — only show display nickname.
 */
export const listResponsesForRoom = query({
  args: { roomId: v.id("rooms") },
  handler: async (ctx, { roomId }) => {
    const rows = await ctx.db
      .query("tournamentResponses")
      .withIndex("by_roomId", (q) => q.eq("roomId", roomId))
      .collect();
    // Sort newest first.
    rows.sort((a, b) => b.updatedAt - a.updatedAt);
    // Join with profiles. Use Promise.all so we don't N+1 await sequentially.
    const enriched = await Promise.all(
      rows.map(async (row) => {
        const profile = await ctx.db
          .query("profiles")
          .withIndex("by_clerkUserId", (q) =>
            q.eq("clerkUserId", row.clerkUserId),
          )
          .first();
        return {
          _id: row._id,
          response: row.response,
          note: row.note ?? null,
          updatedAt: row.updatedAt,
          ingameNickname: profile?.ingameNickname ?? "(unknown)",
          mainRole: profile?.mainRole ?? null,
          currentRank: profile?.currentRank ?? null,
        };
      }),
    );
    return enriched;
  },
});

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export const setMyResponse = mutation({
  args: {
    clerkUserId: v.string(),
    roomId: v.id("rooms"),
    response: v.union(
      v.literal("yes"),
      v.literal("no"),
      v.literal("maybe"),
    ),
    note: v.optional(v.string()),
  },
  handler: async (ctx, { clerkUserId: clientClerkUserId, roomId, response, note }) => {
    const clerkUserId = await resolveClerkUserId(ctx, clientClerkUserId);
    if (!RESPONSE_VALUES.includes(response as Response)) {
      throw new ConvexError(`Response tidak valid: ${response}`);
    }
    if (note && note.length > 200) {
      throw new ConvexError("Catatan maksimum 200 karakter.");
    }

    // Verify room exists (defensive — UI shouldn't allow else).
    const room = await ctx.db.get(roomId);
    if (!room) throw new ConvexError("Room tidak ditemukan.");

    const existing = await ctx.db
      .query("tournamentResponses")
      .withIndex("by_clerkUserId_roomId", (q) =>
        q.eq("clerkUserId", clerkUserId).eq("roomId", roomId),
      )
      .first();

    const now = Date.now();
    if (existing) {
      await ctx.db.patch(existing._id, {
        response,
        note: note?.trim() || undefined,
        updatedAt: now,
      });
      return { id: existing._id, action: "updated" as const };
    }
    const id = await ctx.db.insert("tournamentResponses", {
      clerkUserId,
      roomId,
      response,
      note: note?.trim() || undefined,
      createdAt: now,
      updatedAt: now,
    });
    return { id, action: "created" as const };
  },
});

export const clearMyResponse = mutation({
  args: { clerkUserId: v.string(), roomId: v.id("rooms") },
  handler: async (ctx, { clerkUserId: clientClerkUserId, roomId }) => {
    const clerkUserId = await resolveClerkUserId(ctx, clientClerkUserId);
    const existing = await ctx.db
      .query("tournamentResponses")
      .withIndex("by_clerkUserId_roomId", (q) =>
        q.eq("clerkUserId", clerkUserId).eq("roomId", roomId),
      )
      .first();
    if (!existing) return null;
    await ctx.db.delete(existing._id);
    return null;
  },
});
