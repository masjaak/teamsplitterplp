import type { QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireAdminCapability } from "./admin_auth";
import { requireVerifiedMemberWhenAuthenticated } from "./authz";
import { resolvePublicDisplayName, toPublicPlayerRow } from "./dataStrip";
import { cleanRankStars, coercePlayerRank, coercePlayerRole } from "./playersInput";

export const listPlayersHandler = async (ctx: QueryCtx) => {
  const players = await ctx.db.query("players").collect();
  return players.sort((a, b) => a.createdAt - b.createdAt).map(toPublicPlayerRow);
};

export const listPlayersByRoomHandler = async (
  ctx: QueryCtx,
  { roomCode }: { roomCode: string },
) => {
  await requireVerifiedMemberWhenAuthenticated(ctx);
  const room = await ctx.db
    .query("rooms")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
    .unique();
  if (!room) return [];
  const rows = await ctx.db
    .query("players")
    .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
    .collect();
  return rows.sort((a, b) => a.createdAt - b.createdAt).map(toPublicPlayerRow);
};

export const listEligibleSubstitutesHandler = async (
  ctx: QueryCtx,
  { outgoingPlayerId }: { outgoingPlayerId: Id<"players"> },
) => {
  const out = await ctx.db.get(outgoingPlayerId);
  if (!out) return [];
  const roomId = (out as { roomId?: any }).roomId;
  if (!roomId) return [];

  // All players in the same room.
  const all = await ctx.db
    .query("players")
    .withIndex("by_roomId", (q: any) => q.eq("roomId", roomId))
    .collect();

  // Determine eliminated teams via the bracket. Best-effort:
  // if the bracket query fails or returns no matches, fall back
  // to "no teams eliminated" — only true reserves qualify.
  const eliminatedTeams = new Set<string>();
  const room = await ctx.db.get(roomId as never);
  const roomCode = (room as { roomCode?: string } | null)?.roomCode;
  if (roomCode) {
    const matches = await ctx.db
      .query("bracketMatches")
      .withIndex("by_roomCode", (q: any) => q.eq("roomCode", roomCode))
      .collect();
    const seen = new Set<string>();
    const upcoming = new Set<string>();
    for (const m of matches) {
      const mm = m as {
        status: string;
        teamAName?: string;
        teamBName?: string;
      };
      const a = (mm.teamAName ?? "").trim();
      const b = (mm.teamBName ?? "").trim();
      if (a) seen.add(a);
      if (b) seen.add(b);
      if (mm.status === "Upcoming") {
        if (a) upcoming.add(a);
        if (b) upcoming.add(b);
      }
    }
    for (const t of seen) {
      if (!upcoming.has(t)) eliminatedTeams.add(t);
    }
  }

  const EXCLUDED = new Set(["Batal", "No-show"]);
  const candidates = all.filter((p: any) => {
    if (p._id === outgoingPlayerId) return false;
    if (!p.isValid) return false;
    if (EXCLUDED.has(p.status)) return false;
    const tn = (p.teamName ?? "").trim();
    if (tn && !eliminatedTeams.has(tn)) return false;
    return true;
  });

  // Sort: empty-team_name reserves first (true Cadangan), then
  // by ex-team name, then by nickname for stable display.
  candidates.sort((a: any, b: any) => {
    const aTn = (a.teamName ?? "").trim();
    const bTn = (b.teamName ?? "").trim();
    if (!aTn && bTn) return -1;
    if (aTn && !bTn) return 1;
    if (aTn !== bTn) return aTn.localeCompare(bTn);
    return (a.nickname ?? "").localeCompare(b.nickname ?? "");
  });
  return candidates.map(toPublicPlayerRow);
};

export const getValidPlayerCountHandler = async (ctx: QueryCtx) => {
  const valid = await ctx.db
    .query("players")
    .withIndex("by_isValid", (q) => q.eq("isValid", true))
    .collect();
  return valid.length;
};

export const getValidPlayerCountByRoomHandler = async (
  ctx: QueryCtx,
  { roomCode }: { roomCode: string },
) => {
  await requireVerifiedMemberWhenAuthenticated(ctx);
  const room = await ctx.db
    .query("rooms")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
    .unique();
  if (!room) return 0;
  const rows = await ctx.db
    .query("players")
    .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
    .collect();
  return rows.filter((r) => r.isValid).length;
};
