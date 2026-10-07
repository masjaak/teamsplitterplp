import { computeRoundRobinStandings } from "../round_robin_standings";
import { getTournamentFormat } from "../tournament_format";

import type { QueryCtx } from "../_generated/server";

export async function getBracketByRoomImpl(
  ctx: QueryCtx,
  { roomCode }: { roomCode: string },
) {
  const row = await ctx.db
    .query("brackets")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
    .unique();
  return row ?? null;
}

export async function listBracketMatchesByRoomImpl(
  ctx: QueryCtx,
  { roomCode }: { roomCode: string },
) {
  const rows = await ctx.db
    .query("bracketMatches")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
    .collect();
  rows.sort((a, b) => {
    if (a.round !== b.round) return a.round - b.round;
    return a.matchNumber - b.matchNumber;
  });
  return rows;
}

export async function listBracketsImpl(ctx: QueryCtx) {
  return await ctx.db.query("brackets").collect();
}

export async function getBracketBoardImpl(
  ctx: QueryCtx,
  { roomCode }: { roomCode: string },
) {
  const bracket = await ctx.db
    .query("brackets")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
    .unique();
  if (!bracket) return { bracket: null, matches: [] };
  const matches = await ctx.db
    .query("bracketMatches")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
    .collect();
  matches.sort((a, b) => {
    if (a.round !== b.round) return a.round - b.round;
    return a.matchNumber - b.matchNumber;
  });
  return {
    bracket,
    matches,
    standings:
      getTournamentFormat(bracket) === "round_robin"
        ? computeRoundRobinStandings(matches)
        : [],
  };
}
