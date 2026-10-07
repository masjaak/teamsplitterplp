import { ConvexError } from "convex/values";
import { getTournamentFormat } from "../tournament_format";
import { canSwapMatchTeam } from "../swap_match_team_guard";
import { BRACKET_STATUS, MATCH_STATUS } from "./legacyBracketPolicy";
import {
  finishRoundRobinIfComplete,
  propagateWinner,
  propagateLoser,
  cascadeClearLoserDrop,
  cascadeClearDownstream,
} from "./legacyBracketGraph";

import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";

export async function updateMatchResultImpl(
  ctx: MutationCtx,
  {
    matchId,
    teamAScore,
    teamBScore,
    winnerTeamName,
  }: {
    matchId: Id<"bracketMatches">;
    teamAScore: number;
    teamBScore: number;
    winnerTeamName: string;
  },
) {
  const match = await ctx.db.get(matchId);
  if (!match) throw new ConvexError("Match tidak ditemukan.");
  if (match.status === MATCH_STATUS.Bye) {
    throw new ConvexError("BYE tidak bisa diubah.");
  }
  if (winnerTeamName !== match.teamAName && winnerTeamName !== match.teamBName) {
    throw new ConvexError("Winner harus salah satu dari Team A atau Team B.");
  }
  const matchBracket = await ctx.db.get(match.bracketId);
  const format = getTournamentFormat(matchBracket);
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

  if (format === "round_robin") {
    await finishRoundRobinIfComplete(ctx, match.bracketId);
    return null;
  }

  await propagateWinner(ctx, matchId, winnerTeamName);
  if (loser) await propagateLoser(ctx, matchId, loser);
  return null;
}

export async function resetMatchResultImpl(
  ctx: MutationCtx,
  { matchId }: { matchId: Id<"bracketMatches"> },
) {
  const match = await ctx.db.get(matchId);
  if (!match) throw new ConvexError("Match tidak ditemukan.");
  if (match.status === MATCH_STATUS.Bye) {
    throw new ConvexError("BYE tidak bisa di-reset.");
  }
  const matchBracket = await ctx.db.get(match.bracketId);
  const format = getTournamentFormat(matchBracket);
  const oldWinner = match.winnerTeamName;
  const oldLoser = match.loserTeamName;
  await ctx.db.patch(matchId, {
    teamAScore: undefined,
    teamBScore: undefined,
    winnerTeamName: undefined,
    loserTeamName: undefined,
    status: MATCH_STATUS.Upcoming,
    updatedAt: Date.now(),
  });
  if (format === "round_robin") {
    if (matchBracket) {
      await ctx.db.patch(matchBracket._id, {
        status: BRACKET_STATUS.Active,
        championTeamName: undefined,
        updatedAt: Date.now(),
      });
    }
    return null;
  }
  // Cascade-clear: this match's winner had been propagated into a
  // pre-existing downstream slot; we need to remove it (and revert
  // any further-downstream matches that already finished using it
  // as a feeder). Pre-built tree: matches stay in place, only
  // their team slots / status get cleared.
  if (oldWinner) {
    await cascadeClearDownstream(ctx, matchId, oldWinner);
  }
  // Double-elim: the loser was dropped into the lower bracket — clear
  // it from there too (no-op for single-elim, which has no loser link).
  if (oldLoser) {
    await cascadeClearLoserDrop(ctx, matchId, oldLoser);
  }
  // Bracket goes back to Active if it was Finished due to this
  // chain.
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
}

export async function setMatchTimesBulkImpl(
  ctx: MutationCtx,
  {
    items,
  }: {
    items: Array<{ matchId: Id<"bracketMatches">; matchTime: string }>;
  },
) {
  const now = Date.now();
  for (const it of items) {
    const m = await ctx.db.get(it.matchId);
    if (!m) continue;
    await ctx.db.patch(it.matchId, {
      matchTime: it.matchTime.trim() || undefined,
      updatedAt: now,
    });
  }
  return { updated: items.length };
}

export async function setMatchTimeImpl(
  ctx: MutationCtx,
  {
    matchId,
    matchTime,
  }: {
    matchId: Id<"bracketMatches">;
    matchTime?: string;
  },
) {
  const match = await ctx.db.get(matchId);
  if (!match) throw new ConvexError("Match tidak ditemukan.");
  const t = (matchTime ?? "").trim();
  await ctx.db.patch(matchId, {
    matchTime: t || undefined,
    updatedAt: Date.now(),
  });
  return null;
}

export async function setMatchMvpImpl(
  ctx: MutationCtx,
  {
    matchId,
    mvpPlayerId,
  }: {
    matchId: Id<"bracketMatches">;
    mvpPlayerId?: Id<"players">;
  },
) {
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
}

export async function swapMatchTeamImpl(
  ctx: MutationCtx,
  {
    matchId,
    slot,
    newTeamName,
  }: {
    matchId: Id<"bracketMatches">;
    slot: string;
    newTeamName: string;
  },
) {
  if (slot !== "A" && slot !== "B") {
    throw new ConvexError("Slot harus 'A' atau 'B'.");
  }
  const match = await ctx.db.get(matchId);
  if (!match) throw new ConvexError("Match tidak ditemukan.");
  const m = match as {
    _id: unknown;
    roomCode: string;
    bracketId: unknown;
    round: number;
    matchNumber: number;
    teamAName?: string;
    teamBName?: string;
    teamAScore?: number;
    teamBScore?: number;
    winnerTeamName?: string;
    mvpPlayerId?: unknown;
    status: string;
    nextMatchId?: unknown;
    nextSlot?: string;
    createdAt: number;
    updatedAt: number;
  };

  const allMatches = await ctx.db
    .query("bracketMatches")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", m.roomCode))
    .collect();

  const check = canSwapMatchTeam({
    match: {
      _id: String(m._id),
      bracketId: String(m.bracketId),
      roomCode: m.roomCode,
      round: m.round,
      matchNumber: m.matchNumber,
      teamAName: m.teamAName,
      teamBName: m.teamBName,
      teamAScore: m.teamAScore,
      teamBScore: m.teamBScore,
      winnerTeamName: m.winnerTeamName,
      mvpPlayerId: m.mvpPlayerId ? String(m.mvpPlayerId) : undefined,
      status: m.status as "Upcoming" | "Finished" | "Bye",
      nextMatchId: m.nextMatchId ? String(m.nextMatchId) : undefined,
      nextSlot: m.nextSlot,
      createdAt: m.createdAt,
      updatedAt: m.updatedAt,
    },
    slot: slot as "A" | "B",
    newTeamName,
    allMatches: allMatches.map((row) => {
      const r = row as {
        _id: unknown;
        bracketId: unknown;
        roomCode: string;
        round: number;
        matchNumber: number;
        teamAName?: string;
        teamBName?: string;
        teamAScore?: number;
        teamBScore?: number;
        winnerTeamName?: string;
        mvpPlayerId?: unknown;
        status: string;
        nextMatchId?: unknown;
        nextSlot?: string;
        createdAt: number;
        updatedAt: number;
      };
      return {
        _id: String(r._id),
        bracketId: String(r.bracketId),
        roomCode: r.roomCode,
        round: r.round,
        matchNumber: r.matchNumber,
        teamAName: r.teamAName,
        teamBName: r.teamBName,
        teamAScore: r.teamAScore,
        teamBScore: r.teamBScore,
        winnerTeamName: r.winnerTeamName,
        mvpPlayerId: r.mvpPlayerId ? String(r.mvpPlayerId) : undefined,
        status: r.status as "Upcoming" | "Finished" | "Bye",
        nextMatchId: r.nextMatchId ? String(r.nextMatchId) : undefined,
        nextSlot: r.nextSlot,
        createdAt: r.createdAt,
        updatedAt: r.updatedAt,
      };
    }),
  });
  if (!check.allowed) throw new ConvexError(check.reason);

  const now = Date.now();
  const trimmed = newTeamName.trim();
  if (slot === "A") {
    await ctx.db.patch(matchId, { teamAName: trimmed, updatedAt: now });
  } else {
    await ctx.db.patch(matchId, { teamBName: trimmed, updatedAt: now });
  }
  return null;
}
