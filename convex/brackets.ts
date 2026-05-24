import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { pairTeamsRandom } from "./bracketPairing";

// ---------------------------------------------------------------------------
// State machines (documented here + in convex/brackets-state.test.ts):
//
//   Bracket: Draft → Active (on first round generated)
//                 → Finished (when champion decided)
//                 → Draft (on resetBracket)
//
//   Match:   Upcoming ↔ Finished (admin sets / clears winner)
//            Bye      (terminal at creation, never transitions)
//
// Side effects on transition:
//   - When a Match in round N becomes Finished AND every other match in
//     round N is Finished or Bye, materialize round N+1 by reading the
//     winners + bye-winners.
//   - When the final match is Finished, set bracket.status = Finished and
//     bracket.championTeamName.
// ---------------------------------------------------------------------------

const BRACKET_STATUS = {
  Draft: "Draft",
  Active: "Active",
  Finished: "Finished",
} as const;

const MATCH_STATUS = {
  Upcoming: "Upcoming",
  Finished: "Finished",
  Bye: "Bye",
} as const;

type Doc = { _id: unknown };

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const getBracketByRoom = query({
  args: { roomCode: v.string() },
  handler: async (ctx, { roomCode }) => {
    const row = await ctx.db
      .query("brackets")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
      .unique();
    return row ?? null;
  },
});

export const listBracketMatchesByRoom = query({
  args: { roomCode: v.string() },
  handler: async (ctx, { roomCode }) => {
    const rows = await ctx.db
      .query("bracketMatches")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
      .collect();
    rows.sort((a, b) => {
      if (a.round !== b.round) return a.round - b.round;
      return a.matchNumber - b.matchNumber;
    });
    return rows;
  },
});

/**
 * Convenience for the public bracket page: bracket + matches in one round-
 * trip.
 */
export const getBracketBoard = query({
  args: { roomCode: v.string() },
  handler: async (ctx, { roomCode }) => {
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
    return { bracket, matches };
  },
});

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

async function deleteAllBracketsForRoom(
  ctx: { db: any },
  roomCode: string,
): Promise<void> {
  const matches = await ctx.db
    .query("bracketMatches")
    .withIndex("by_roomCode", (q: any) => q.eq("roomCode", roomCode))
    .collect();
  for (const m of matches) {
    await ctx.db.delete(m._id);
  }
  const brackets = await ctx.db
    .query("brackets")
    .withIndex("by_roomCode", (q: any) => q.eq("roomCode", roomCode))
    .collect();
  for (const b of brackets) {
    await ctx.db.delete(b._id);
  }
}

/**
 * Create a fresh bracket from a list of team names + generate Round 1
 * with random pairing. Replaces any existing bracket for the same room.
 */
export const createBracketFromGeneratedTeams = mutation({
  args: {
    roomCode: v.string(),
    title: v.string(),
    teamNames: v.array(v.string()),
  },
  handler: async (ctx, { roomCode, title, teamNames }) => {
    if (teamNames.length < 2) {
      throw new ConvexError("Butuh minimal 2 team untuk generate bracket.");
    }

    // Reset any prior bracket for this room.
    await deleteAllBracketsForRoom(ctx, roomCode);

    const now = Date.now();
    const bracketId = await ctx.db.insert("brackets", {
      roomCode,
      title: title.trim() || "Bracket Mabar",
      mode: "Single Elimination",
      status: BRACKET_STATUS.Active,
      createdAt: now,
      updatedAt: now,
    });

    const pairing = pairTeamsRandom(teamNames);
    for (const m of pairing.matches) {
      await ctx.db.insert("bracketMatches", {
        bracketId,
        roomCode,
        round: 1,
        matchNumber: m.matchNumber,
        teamAName: m.teamA,
        teamBName: m.teamB,
        status: MATCH_STATUS.Upcoming,
        createdAt: now,
        updatedAt: now,
      });
    }
    if (pairing.byeTeam) {
      await ctx.db.insert("bracketMatches", {
        bracketId,
        roomCode,
        round: 1,
        matchNumber: pairing.matches.length + 1,
        byeTeamName: pairing.byeTeam,
        winnerTeamName: pairing.byeTeam,
        status: MATCH_STATUS.Bye,
        createdAt: now,
        updatedAt: now,
      });
    }

    return { bracketId };
  },
});

export const resetBracket = mutation({
  args: { roomCode: v.string() },
  handler: async (ctx, { roomCode }) => {
    await deleteAllBracketsForRoom(ctx, roomCode);
    return null;
  },
});

/**
 * Set the result of a match. Triggers round-progression: when every
 * match in the current round is settled (Finished or Bye), the next
 * round's matches are created from this round's winners.
 */
export const updateMatchResult = mutation({
  args: {
    matchId: v.id("bracketMatches"),
    teamAScore: v.number(),
    teamBScore: v.number(),
    winnerTeamName: v.string(),
  },
  handler: async (ctx, { matchId, teamAScore, teamBScore, winnerTeamName }) => {
    const match = await ctx.db.get(matchId);
    if (!match) throw new ConvexError("Match tidak ditemukan.");
    if (match.status === MATCH_STATUS.Bye) {
      throw new ConvexError("BYE tidak bisa diubah.");
    }
    if (winnerTeamName !== match.teamAName && winnerTeamName !== match.teamBName) {
      throw new ConvexError("Winner harus salah satu dari Team A atau Team B.");
    }
    const loser =
      winnerTeamName === match.teamAName ? match.teamBName : match.teamAName;

    await ctx.db.patch(matchId, {
      teamAScore,
      teamBScore,
      winnerTeamName,
      loserTeamName: loser ?? undefined,
      status: MATCH_STATUS.Finished,
      updatedAt: Date.now(),
    });

    await maybeAdvanceRound(ctx, match.roomCode);
    return null;
  },
});

export const resetMatchResult = mutation({
  args: { matchId: v.id("bracketMatches") },
  handler: async (ctx, { matchId }) => {
    const match = await ctx.db.get(matchId);
    if (!match) throw new ConvexError("Match tidak ditemukan.");
    if (match.status === MATCH_STATUS.Bye) {
      throw new ConvexError("BYE tidak bisa di-reset.");
    }
    await ctx.db.patch(matchId, {
      teamAScore: undefined,
      teamBScore: undefined,
      winnerTeamName: undefined,
      loserTeamName: undefined,
      status: MATCH_STATUS.Upcoming,
      updatedAt: Date.now(),
    });
    // Cascade: drop all matches in rounds > current, since they were
    // generated from this match's (now reverted) winner.
    const allMatches = await ctx.db
      .query("bracketMatches")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", match.roomCode))
      .collect();
    for (const m of allMatches) {
      if (m.round > match.round) {
        await ctx.db.delete(m._id);
      }
    }
    // Bracket goes back to Active if it was Finished.
    const bracket = await ctx.db
      .query("brackets")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", match.roomCode))
      .unique();
    if (bracket && bracket.status === BRACKET_STATUS.Finished) {
      await ctx.db.patch(bracket._id, {
        status: BRACKET_STATUS.Active,
        championTeamName: undefined,
        updatedAt: Date.now(),
      });
    }
    return null;
  },
});

/**
 * Set or clear the MVP of a single bracket match.
 *
 * Pass `mvpPlayerId: null` (or omit it) to clear. Validates that the
 * chosen player belongs to teamA or teamB of this match by comparing
 * `players.teamName` to the match's recorded team names — same check
 * the admin UI uses to filter the candidate list.
 *
 * Independent from score/winner — admin can set MVP after the score
 * is recorded, change the MVP, or clear it without touching the
 * match status / round progression.
 */
export const setMatchMvp = mutation({
  args: {
    matchId: v.id("bracketMatches"),
    mvpPlayerId: v.optional(v.id("players")),
  },
  handler: async (ctx, { matchId, mvpPlayerId }) => {
    const match = await ctx.db.get(matchId);
    if (!match) throw new ConvexError("Match tidak ditemukan.");
    if (match.status === MATCH_STATUS.Bye) {
      throw new ConvexError("BYE tidak punya MVP.");
    }

    if (!mvpPlayerId) {
      // Clear path — null / undefined removes the field.
      await ctx.db.patch(matchId, {
        mvpPlayerId: undefined,
        updatedAt: Date.now(),
      });
      return null;
    }

    const player = await ctx.db.get(mvpPlayerId);
    if (!player) throw new ConvexError("Player tidak ditemukan.");
    const p = player as { teamName?: string };
    const team = (p.teamName ?? "").trim();
    if (
      !team ||
      (team !== match.teamAName && team !== match.teamBName)
    ) {
      throw new ConvexError(
        "Player MVP harus dari Team A atau Team B match ini.",
      );
    }

    await ctx.db.patch(matchId, {
      mvpPlayerId,
      updatedAt: Date.now(),
    });
    return null;
  },
});

// ---------------------------------------------------------------------------
// Round progression (private helper)
// ---------------------------------------------------------------------------

async function maybeAdvanceRound(ctx: { db: any }, roomCode: string): Promise<void> {
  const bracket = await ctx.db
    .query("brackets")
    .withIndex("by_roomCode", (q: any) => q.eq("roomCode", roomCode))
    .unique();
  if (!bracket) return;

  const allMatches = await ctx.db
    .query("bracketMatches")
    .withIndex("by_roomCode", (q: any) => q.eq("roomCode", roomCode))
    .collect();
  if (allMatches.length === 0) return;

  // Find the highest round that has any matches.
  const maxRound = allMatches.reduce(
    (acc: number, m: { round: number }) => Math.max(acc, m.round),
    0,
  );
  const currentRoundMatches = allMatches.filter(
    (m: { round: number }) => m.round === maxRound,
  );

  // Round complete only when every match is settled.
  const allSettled = currentRoundMatches.every(
    (m: { status: string }) =>
      m.status === MATCH_STATUS.Finished || m.status === MATCH_STATUS.Bye,
  );
  if (!allSettled) return;

  // Collect the winners (in matchNumber order so the next-round seeding is
  // deterministic and predictable).
  const sorted = [...currentRoundMatches].sort(
    (a: { matchNumber: number }, b: { matchNumber: number }) =>
      a.matchNumber - b.matchNumber,
  );
  const winners: string[] = [];
  for (const m of sorted) {
    if (m.winnerTeamName) winners.push(m.winnerTeamName as string);
  }

  // Champion case.
  if (winners.length === 1) {
    await ctx.db.patch(bracket._id, {
      status: BRACKET_STATUS.Finished,
      championTeamName: winners[0],
      updatedAt: Date.now(),
    });
    return;
  }

  // Otherwise build the next round.
  if (winners.length < 2) return; // shouldn't happen

  const now = Date.now();
  const pairing = pairTeamsRandom(winners);
  for (const m of pairing.matches) {
    await ctx.db.insert("bracketMatches", {
      bracketId: bracket._id,
      roomCode,
      round: maxRound + 1,
      matchNumber: m.matchNumber,
      teamAName: m.teamA,
      teamBName: m.teamB,
      status: MATCH_STATUS.Upcoming,
      createdAt: now,
      updatedAt: now,
    });
  }
  if (pairing.byeTeam) {
    await ctx.db.insert("bracketMatches", {
      bracketId: bracket._id,
      roomCode,
      round: maxRound + 1,
      matchNumber: pairing.matches.length + 1,
      byeTeamName: pairing.byeTeam,
      winnerTeamName: pairing.byeTeam,
      status: MATCH_STATUS.Bye,
      createdAt: now,
      updatedAt: now,
    });
  }
}
