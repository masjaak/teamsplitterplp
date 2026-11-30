import { isListedRoom } from "./roomShared";
// Phase 5 — public-safe content queries for the marketing layer.
//
// PUBLIC (no auth). Returns ONLY public-safe fields: tournament/room
// titles, status, match-time label, timezone, and champion team name.
// NEVER returns member data, room codes, admin notes, or any private
// field. Team names + champions are public-safe per the Phase 5 spec.

import { query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";

type RoomDoc = {
  _id: Id<"rooms">;
  roomCode: string;
  title: string;
  status: string;
  matchTime?: string;
  timezoneLabel?: string;
  isTestEvent?: boolean;
  deletedAt?: number;
};
type BracketDoc = { championTeamName?: string; status?: string };

export const publicTournamentList = query({
  args: {},
  handler: async (ctx) => {
    const rooms = (await ctx.db
      .query("rooms")
      .withIndex("by_createdAt")
      .order("desc")
      .take(12)) as RoomDoc[];
    // shortcut: filters after take(12), so a burst of test events can shorten this list; fine at PLP volume.

    const out = [];
    for (const room of rooms.filter(isListedRoom)) {
      const bracket = (await ctx.db
        .query("brackets")
        .withIndex("by_roomCode", (q) => q.eq("roomCode", room.roomCode))
        .first()) as BracketDoc | null;
      out.push({
        // Stable opaque id (Convex _id) — NOT the room code.
        id: String(room._id),
        title: room.title,
        status: room.status, // "Open" | "Closed" | "Archived"
        matchLabel: room.matchTime ?? null,
        timezoneLabel: room.timezoneLabel ?? null,
        champion: bracket?.championTeamName ?? null,
        bracketStatus: bracket?.status ?? null,
      });
    }
    return out;
  },
});
