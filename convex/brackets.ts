import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin, requireAdminCapability } from "./admin_auth";
import { requireVerifiedMemberWhenAuthenticated } from "./authz";
import { pairTeamsRandom } from "./bracketPairing";
import { buildSingleEliminationStructure } from "./single_elim_builder";
import {
  buildDoubleEliminationStructure,
  isPowerOfTwo,
} from "./double_elim_builder";
import { buildRoundRobinStructure } from "./round_robin_builder";
import { computeRoundRobinStandings } from "./round_robin_standings";
import {
  getTournamentFormat,
  isTournamentFormat,
  tournamentFormatLabel,
  type TournamentFormat,
} from "./tournament_format";
import { nextPow2, seedPositions, isPow2 } from "./seed_positions";
import { canSwapMatchTeam } from "./swap_match_team_guard";
import { validateTeamName } from "../src/lib/team-name-validation";
import {
  canAssignTeamToSlot,
  canStartTournament,
  type R1MatchView,
} from "./tournament_builder_guards";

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

function normalizeRequestedFormat(value: unknown): TournamentFormat {
  if (isTournamentFormat(value)) return value;
  return "double_elimination";
}

async function finishRoundRobinIfComplete(
  ctx: { db: any },
  bracketId: unknown,
): Promise<void> {
  const bracket = await ctx.db.get(bracketId);
  if (!bracket) return;
  const matches = await ctx.db
    .query("bracketMatches")
    .withIndex("by_bracketId", (q: any) => q.eq("bracketId", bracketId))
    .collect();
  if (matches.length === 0) return;
  const allFinished = matches.every(
    (m: any) => m.status === MATCH_STATUS.Finished || m.status === MATCH_STATUS.Bye,
  );
  const standings = computeRoundRobinStandings(matches);
  await ctx.db.patch(bracket._id, {
    status: allFinished ? BRACKET_STATUS.Finished : BRACKET_STATUS.Active,
    championTeamName: allFinished ? standings[0]?.teamName : undefined,
    updatedAt: Date.now(),
  });
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const getBracketByRoom = query({
  args: { roomCode: v.string() },
  handler: async (ctx, { roomCode }) => {
    await requireVerifiedMemberWhenAuthenticated(ctx);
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
    await requireVerifiedMemberWhenAuthenticated(ctx);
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

// Lightweight list of all brackets (one per room) for the public
// Tournament Portal — status, champion, mode. Read-only.
export const listBrackets = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("brackets").collect();
  },
});

/**
 * Convenience for the public bracket page: bracket + matches in one round-
 * trip.
 */
export const getBracketBoard = query({
  args: { roomCode: v.string() },
  handler: async (ctx, { roomCode }) => {
    await requireVerifiedMemberWhenAuthenticated(ctx);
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
    adminToken: v.string(),
    roomCode: v.string(),
    title: v.string(),
    teamNames: v.array(v.string()),
    // Tournament format. Omitted → double_elimination for legacy compatibility.
    bracketMode: v.optional(v.string()), // legacy mirror of tournamentFormat
    tournamentFormat: v.optional(v.string()),
    creationMode: v.optional(v.string()), // "random" | "manual"
    replaceExisting: v.optional(v.boolean()),
  },
  handler: async (
    ctx,
    {
      adminToken,
      roomCode,
      title,
      teamNames,
      bracketMode,
      tournamentFormat,
      creationMode,
      replaceExisting,
    },
  ) => {
    await requireAdmin(ctx, adminToken);
    if (teamNames.length < 2) {
      throw new ConvexError("Butuh minimal 2 team untuk generate bracket.");
    }
    const requestedFormat = normalizeRequestedFormat(tournamentFormat ?? bracketMode);
    if (requestedFormat === "double_elimination" && !isPowerOfTwo(teamNames.length)) {
      throw new ConvexError(
        "Double elimination butuh jumlah team kelipatan 2 (4, 8, 16, 32, 64).",
      );
    }

    const existing = await ctx.db
      .query("brackets")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
      .unique();
    if (existing && !replaceExisting) {
      throw new ConvexError(
        "Bracket sudah dibuat. Reset bracket dulu kalau memang mau generate ulang.",
      );
    }
    await deleteAllBracketsForRoom(ctx, roomCode);

    const now = Date.now();
    const bracketId = await ctx.db.insert("brackets", {
      roomCode,
      title: title.trim() || "Bracket Mabar",
      mode: tournamentFormatLabel(requestedFormat),
      tournamentFormat: requestedFormat,
      bracketMode: requestedFormat,
      creationMode: creationMode === "manual" ? "manual" : "random",
      status: BRACKET_STATUS.Active,
      createdAt: now,
      updatedAt: now,
    });

    // Build the FULL tree upfront. Both builders emit matchNumber-keyed
    // graphs with winner wiring; the DE builder additionally emits loser
    // drop wiring + a bracketSection per match. Persist via 2-pass insert.
    type Seed = {
      round: number;
      matchNumber: number;
      teamA?: string;
      teamB?: string;
      section?: "winner" | "loser" | "grand_final";
      nextMatchNumber?: number;
      nextSlot?: "A" | "B";
      loserNextMatchNumber?: number;
      loserNextSlot?: "A" | "B";
    };
    const seeds: Seed[] =
      requestedFormat === "double_elimination"
        ? buildDoubleEliminationStructure(teamNames).matches
        : requestedFormat === "round_robin"
          ? buildRoundRobinStructure(teamNames).matches
          : buildSingleEliminationStructure(teamNames).matches;

    const idByMatchNumber = new Map<number, unknown>();
    for (const seed of seeds) {
      const id = await ctx.db.insert("bracketMatches", {
        bracketId,
        roomCode,
        round: seed.round,
        matchNumber: seed.matchNumber,
        teamAName: seed.teamA,
        teamBName: seed.teamB,
        status: MATCH_STATUS.Upcoming,
        bracketSection:
          requestedFormat === "round_robin" ? "round_robin" : seed.section,
        createdAt: now,
        updatedAt: now,
      });
      idByMatchNumber.set(seed.matchNumber, id);
    }

    // Wire winner + loser links.
    for (const seed of seeds) {
      const myId = idByMatchNumber.get(seed.matchNumber);
      if (!myId) continue;
      const patch: Record<string, unknown> = {};
      if (seed.nextMatchNumber !== undefined) {
        patch.nextMatchId = idByMatchNumber.get(seed.nextMatchNumber);
        patch.nextSlot = seed.nextSlot;
      }
      if (seed.loserNextMatchNumber !== undefined) {
        patch.loserNextMatchId = idByMatchNumber.get(seed.loserNextMatchNumber);
        patch.loserNextSlot = seed.loserNextSlot;
      }
      if (Object.keys(patch).length > 0) {
        await ctx.db.patch(myId as never, patch as never);
      }
    }

    return { bracketId };
  },
});

export const resetBracket = mutation({
  args: { adminToken: v.string(), roomCode: v.string() },
  handler: async (ctx, { adminToken, roomCode }) => {
    await requireAdmin(ctx, adminToken);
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
    adminToken: v.string(),
    matchId: v.id("bracketMatches"),
    teamAScore: v.number(),
    teamBScore: v.number(),
    winnerTeamName: v.string(),
  },
  handler: async (ctx, { adminToken, matchId, teamAScore, teamBScore, winnerTeamName }) => {
    await requireAdmin(ctx, adminToken);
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
  },
});

export const resetMatchResult = mutation({
  args: { adminToken: v.string(), matchId: v.id("bracketMatches") },
  handler: async (ctx, { adminToken, matchId }) => {
    await requireAdmin(ctx, adminToken);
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
/**
 * Bulk-set match schedule labels (ISO datetime strings) in one call. Used by
 * the admin "Auto Jadwal" button. Each item: { matchId, matchTime }.
 */
export const setMatchTimesBulk = mutation({
  args: {
    adminToken: v.string(),
    items: v.array(
      v.object({ matchId: v.id("bracketMatches"), matchTime: v.string() }),
    ),
  },
  handler: async (ctx, { adminToken, items }) => {
    await requireAdmin(ctx, adminToken);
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
  },
});

/**
 * Set (or clear) a match's scheduled time label. Free text so organizers can
 * use "21:00", an ISO datetime, etc. Empty string clears it.
 */
export const setMatchTime = mutation({
  args: {
    adminToken: v.string(),
    matchId: v.id("bracketMatches"),
    matchTime: v.optional(v.string()),
  },
  handler: async (ctx, { adminToken, matchId, matchTime }) => {
    await requireAdmin(ctx, adminToken);
    const match = await ctx.db.get(matchId);
    if (!match) throw new ConvexError("Match tidak ditemukan.");
    const t = (matchTime ?? "").trim();
    await ctx.db.patch(matchId, {
      matchTime: t || undefined,
      updatedAt: Date.now(),
    });
    return null;
  },
});

export const setMatchMvp = mutation({
  args: {
    adminToken: v.string(),
    matchId: v.id("bracketMatches"),
    mvpPlayerId: v.optional(v.id("players")),
  },
  handler: async (ctx, { adminToken, matchId, mvpPlayerId }) => {
    await requireAdmin(ctx, adminToken);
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

/**
 * Propagate the winner of a freshly-finished match into its
 * pre-existing downstream slot. The full bracket tree was created
 * upfront by `createBracketFromGeneratedTeams` (with `nextMatchId`
 * + `nextSlot` already wired), so this just patches one record:
 * the next match's teamAName or teamBName based on slot.
 *
 * If the finished match has no `nextMatchId` it is the final — set
 * the bracket's championTeamName instead.
 */
async function propagateWinner(
  ctx: { db: any },
  matchId: unknown,
  winnerTeamName: string,
): Promise<void> {
  const match = await ctx.db.get(matchId);
  if (!match) return;

  // Final match → mark bracket Finished.
  if (!match.nextMatchId) {
    const bracket = await ctx.db
      .query("brackets")
      .withIndex("by_roomCode", (q: any) => q.eq("roomCode", match.roomCode))
      .unique();
    if (bracket) {
      await ctx.db.patch(bracket._id, {
        status: BRACKET_STATUS.Finished,
        championTeamName: winnerTeamName,
        updatedAt: Date.now(),
      });
    }
    return;
  }

  // Non-final → patch the linked next match's slot.
  const slotField = match.nextSlot === "B" ? "teamBName" : "teamAName";
  await ctx.db.patch(match.nextMatchId, {
    [slotField]: winnerTeamName,
    updatedAt: Date.now(),
  });
  await resolveByeIfReady(ctx, match.nextMatchId);
}

/**
 * Double-elimination loser drop. When a WB match finishes, its loser is
 * placed into the wired lower-bracket slot. No-op for single-elim matches
 * (no `loserNextMatchId`).
 */
async function propagateLoser(
  ctx: { db: any },
  matchId: unknown,
  loserTeamName: string,
): Promise<void> {
  const match = await ctx.db.get(matchId);
  if (!match || !match.loserNextMatchId) return;
  const slotField = match.loserNextSlot === "B" ? "teamBName" : "teamAName";
  await ctx.db.patch(match.loserNextMatchId, {
    [slotField]: loserTeamName,
    updatedAt: Date.now(),
  });
  await resolveByeIfReady(ctx, match.loserNextMatchId);
}

/** Finds the upstream match feeding (match, slot), with the edge kind. */
async function findFeeder(
  ctx: { db: any },
  match: any,
  slot: "A" | "B",
): Promise<{ src: any; kind: "winner" | "loser" } | null> {
  const siblings = await ctx.db
    .query("bracketMatches")
    .withIndex("by_bracketId", (q: any) => q.eq("bracketId", match.bracketId))
    .collect();
  for (const f of siblings) {
    if (f.nextMatchId === match._id && (f.nextSlot ?? "A") === slot)
      return { src: f, kind: "winner" };
    if (f.loserNextMatchId === match._id && (f.loserNextSlot ?? "A") === slot)
      return { src: f, kind: "loser" };
  }
  return null;
}

type SlotFill = "team" | "empty" | "pending";

/** Resolves whether a slot has a team, is permanently empty, or still pending. */
async function slotFillOf(ctx: { db: any }, match: any, slot: "A" | "B"): Promise<SlotFill> {
  const name = slot === "A" ? match.teamAName : match.teamBName;
  if (name) return "team";
  const bye = slot === "A" ? match.slotABye : match.slotBBye;
  if (bye) return "empty";
  const feeder = await findFeeder(ctx, match, slot);
  if (!feeder) return "empty"; // seed slot with no team → permanent BYE
  const F = feeder.src;
  if (F.status === MATCH_STATUS.Bye) {
    // A BYE feeder produced a winner (already propagated) but no loser; a
    // dead (both-empty) feeder produced neither.
    if (feeder.kind === "loser") return "empty";
    return F.winnerTeamName ? "pending" : "empty";
  }
  return "pending"; // real upstream match, not yet decided
}

/**
 * Auto-advances a match as a BYE when exactly one team is present and the
 * other slot can never be filled (seed gap, or the loser slot of a WB bye).
 * Cascades forward. Idempotent + safe to call at start and during play.
 */
async function resolveByeIfReady(ctx: { db: any }, matchId: unknown): Promise<void> {
  const m = await ctx.db.get(matchId);
  if (!m || m.status !== MATCH_STATUS.Upcoming) return;
  const sa = await slotFillOf(ctx, m, "A");
  const sb = await slotFillOf(ctx, m, "B");
  const present = (sa === "team" ? 1 : 0) + (sb === "team" ? 1 : 0);

  if (present === 2) return; // real match — play it
  if (present === 1) {
    const other = sa === "team" ? sb : sa;
    if (other !== "empty") return; // sibling still pending — wait
    const winner = (sa === "team" ? m.teamAName : m.teamBName) as string;
    await ctx.db.patch(m._id, {
      winnerTeamName: winner,
      byeTeamName: winner,
      status: MATCH_STATUS.Bye,
      updatedAt: Date.now(),
    });
    await propagateWinner(ctx, m._id, winner);
    if (m.loserNextMatchId) await resolveByeIfReady(ctx, m.loserNextMatchId);
    return;
  }
  // present === 0 → dead only if BOTH slots are permanently empty.
  if (sa === "empty" && sb === "empty") {
    await ctx.db.patch(m._id, { status: MATCH_STATUS.Bye, updatedAt: Date.now() });
    if (m.nextMatchId) await resolveByeIfReady(ctx, m.nextMatchId);
    if (m.loserNextMatchId) await resolveByeIfReady(ctx, m.loserNextMatchId);
  }
}

/**
 * Reverts a dropped loser from the lower bracket when a WB match is reset.
 * Mirrors cascadeClearDownstream but follows `loserNextMatchId`. Recurses
 * through any downstream matches that already consumed the dropped team.
 * No-op for single-elim.
 */
async function cascadeClearLoserDrop(
  ctx: { db: any },
  matchId: unknown,
  oldLoserTeamName: string | undefined,
): Promise<void> {
  const match = await ctx.db.get(matchId);
  if (!match || !match.loserNextMatchId || !oldLoserTeamName) return;
  const target = await ctx.db.get(match.loserNextMatchId);
  if (!target) return;
  const slotField = match.loserNextSlot === "B" ? "teamBName" : "teamAName";
  const current = match.loserNextSlot === "B" ? target.teamBName : target.teamAName;
  if (current !== oldLoserTeamName) return;

  // If the target already played with this team, revert it first.
  if (target.status === MATCH_STATUS.Finished) {
    await cascadeClearDownstream(ctx, target._id, target.winnerTeamName);
    await cascadeClearLoserDrop(ctx, target._id, target.loserTeamName);
    await ctx.db.patch(target._id, {
      teamAScore: undefined,
      teamBScore: undefined,
      winnerTeamName: undefined,
      loserTeamName: undefined,
      status: MATCH_STATUS.Upcoming,
      updatedAt: Date.now(),
    });
  }
  await ctx.db.patch(target._id, { [slotField]: undefined, updatedAt: Date.now() });

  const bracket = await ctx.db
    .query("brackets")
    .withIndex("by_roomCode", (q: any) => q.eq("roomCode", match.roomCode))
    .unique();
  if (bracket && bracket.status === BRACKET_STATUS.Finished) {
    await ctx.db.patch(bracket._id, {
      status: BRACKET_STATUS.Active,
      championTeamName: undefined,
      updatedAt: Date.now(),
    });
  }
}

/**
 * Cascade-clear: when a finished match is reverted (or when its
 * winner changes), we must purge that winner from any downstream
 * matches that already received it. Recursive — propagates as far
 * as the chain of finished downstream matches goes.
 */
async function cascadeClearDownstream(
  ctx: { db: any },
  matchId: unknown,
  oldWinnerTeamName: string | undefined,
): Promise<void> {
  const match = await ctx.db.get(matchId);
  if (!match || !match.nextMatchId || !oldWinnerTeamName) return;

  const downstream = await ctx.db.get(match.nextMatchId);
  if (!downstream) return;

  // Decide which slot held the old winner.
  const slotField =
    match.nextSlot === "B" ? "teamBName" : "teamAName";
  const currentSlotValue =
    match.nextSlot === "B" ? downstream.teamBName : downstream.teamAName;

  if (currentSlotValue !== oldWinnerTeamName) return; // nothing to clean

  // If downstream was Finished and its winner depended on the old
  // value, recurse before clearing this slot.
  if (downstream.status === MATCH_STATUS.Finished) {
    await cascadeClearDownstream(ctx, downstream._id, downstream.winnerTeamName);
    await ctx.db.patch(downstream._id, {
      teamAScore: undefined,
      teamBScore: undefined,
      winnerTeamName: undefined,
      loserTeamName: undefined,
      status: MATCH_STATUS.Upcoming,
      updatedAt: Date.now(),
    });
  }

  await ctx.db.patch(downstream._id, {
    [slotField]: undefined,
    updatedAt: Date.now(),
  });

  // If the bracket was Finished due to this chain, revert it.
  const bracket = await ctx.db
    .query("brackets")
    .withIndex("by_roomCode", (q: any) => q.eq("roomCode", match.roomCode))
    .unique();
  if (bracket && bracket.status === BRACKET_STATUS.Finished) {
    await ctx.db.patch(bracket._id, {
      status: BRACKET_STATUS.Active,
      championTeamName: undefined,
      updatedAt: Date.now(),
    });
  }
}

/**
 * Admin Swap Team in Match — fix a wrong team placement on an
 * Upcoming match before it plays.
 *
 * Validates via canSwapMatchTeam (10 specs in
 * swap_match_team_guard.test.ts). Conservative v1: blocks Finished
 * matches, blocks placeholder slots (empty teamName), blocks
 * duplicate-in-same-match, blocks team-already-active-in-other-
 * upcoming-match.
 *
 * Patches only the target match's teamAName or teamBName.
 * Bracket structure / nextMatchId / other matches are NEVER touched.
 */
export const swapMatchTeam = mutation({
  args: {
    adminToken: v.string(),
    matchId: v.id("bracketMatches"),
    slot: v.string(), // "A" | "B"
    newTeamName: v.string(),
  },
  handler: async (ctx, { adminToken, matchId, slot, newTeamName }) => {
    await requireAdmin(ctx, adminToken);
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
  },
});

// ---------------------------------------------------------------------------
// Tournament Builder (Phase 8.1)
//
// Create a bracket STRUCTURE before teams exist (empty TBD slots + auto BYEs),
// assign teams to R1 slots later, then start (resolving BYEs via the existing
// propagateWinner). Reuses the single/double-elim builders for wiring and the
// existing advancement engine — no engine rebuild.
// ---------------------------------------------------------------------------

type BuilderSeed = {
  round: number;
  matchNumber: number;
  section?: "winner" | "loser" | "grand_final";
  nextMatchNumber?: number;
  nextSlot?: "A" | "B";
  loserNextMatchNumber?: number;
  loserNextSlot?: "A" | "B";
};

const isFirstRound = (m: { round: number; bracketSection?: string }) =>
  m.bracketSection ? m.bracketSection === "winner" && m.round === 1 : m.round === 1;

export const createTournamentStructure = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.string(),
    title: v.string(),
    teamCount: v.number(),
    bracketMode: v.optional(v.string()), // legacy mirror of tournamentFormat
    tournamentFormat: v.optional(v.string()),
    creationMode: v.optional(v.string()), // "random" | "manual" | "seeded"
    replaceExisting: v.optional(v.boolean()),
  },
  handler: async (
    ctx,
    {
      adminToken,
      roomCode,
      title,
      teamCount,
      bracketMode,
      tournamentFormat,
      creationMode,
      replaceExisting,
    },
  ) => {
    await requireAdmin(ctx, adminToken);
    if (teamCount < 2) throw new ConvexError("Butuh minimal 2 team.");
    const requestedFormat = normalizeRequestedFormat(tournamentFormat ?? bracketMode);
    if (requestedFormat === "round_robin") {
      throw new ConvexError("Round robin harus dibuat dari daftar team, bukan struktur slot.");
    }
    if (requestedFormat === "double_elimination" && !isPowerOfTwo(teamCount)) {
      throw new ConvexError("Double elimination butuh jumlah team kelipatan 2 (4, 8, 16, 32, 64).");
    }
    const B = requestedFormat === "double_elimination" ? teamCount : nextPow2(teamCount);
    const byeCount = B - teamCount;

    const existing = await ctx.db
      .query("brackets")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
      .unique();
    if (existing && !replaceExisting) {
      throw new ConvexError(
        "Bracket sudah dibuat. Reset bracket dulu kalau memang mau generate ulang.",
      );
    }
    await deleteAllBracketsForRoom(ctx, roomCode);
    const now = Date.now();
    const bracketId = await ctx.db.insert("brackets", {
      roomCode,
      title: title.trim() || "Bracket Mabar",
      mode: tournamentFormatLabel(requestedFormat),
      tournamentFormat: requestedFormat,
      bracketMode: requestedFormat,
      creationMode: creationMode ?? "manual",
      teamCount,
      slotCount: B,
      status: BRACKET_STATUS.Draft,
      createdAt: now,
      updatedAt: now,
    });

    const placeholders = Array.from({ length: B }, (_, i) => `__s${i}__`);
    const seeds: BuilderSeed[] = requestedFormat === "double_elimination"
      ? buildDoubleEliminationStructure(placeholders).matches
      : buildSingleEliminationStructure(placeholders).matches;
    const sp = requestedFormat === "single_elimination" && byeCount > 0 ? seedPositions(B) : null;

    const idByMatchNumber = new Map<number, unknown>();
    let r1Index = 0;
    for (const seed of seeds) {
      const r1 = isFirstRound({ round: seed.round, bracketSection: seed.section });
      let slotABye: boolean | undefined;
      let slotBBye: boolean | undefined;
      if (r1 && sp) {
        if (sp[2 * r1Index] > teamCount) slotABye = true;
        if (sp[2 * r1Index + 1] > teamCount) slotBBye = true;
      }
      if (r1) r1Index++;
      const id = await ctx.db.insert("bracketMatches", {
        bracketId,
        roomCode,
        round: seed.round,
        matchNumber: seed.matchNumber,
        teamAName: undefined, // TBD
        teamBName: undefined, // TBD
        status: MATCH_STATUS.Upcoming,
        bracketSection: seed.section,
        slotABye,
        slotBBye,
        createdAt: now,
        updatedAt: now,
      });
      idByMatchNumber.set(seed.matchNumber, id);
    }

    for (const seed of seeds) {
      const myId = idByMatchNumber.get(seed.matchNumber);
      if (!myId) continue;
      const patch: Record<string, unknown> = {};
      if (seed.nextMatchNumber !== undefined) {
        patch.nextMatchId = idByMatchNumber.get(seed.nextMatchNumber);
        patch.nextSlot = seed.nextSlot;
      }
      if (seed.loserNextMatchNumber !== undefined) {
        patch.loserNextMatchId = idByMatchNumber.get(seed.loserNextMatchNumber);
        patch.loserNextSlot = seed.loserNextSlot;
      }
      if (Object.keys(patch).length > 0) await ctx.db.patch(myId as never, patch as never);
    }

    return { bracketId, slotCount: B, byeCount };
  },
});

async function firstRoundMatches(ctx: { db: any }, bracketId: unknown) {
  const all = await ctx.db
    .query("bracketMatches")
    .withIndex("by_bracketId", (q: any) => q.eq("bracketId", bracketId))
    .collect();
  return all
    .filter((m: any) => isFirstRound(m))
    .sort((a: any, b: any) => a.matchNumber - b.matchNumber);
}

export const assignTeamToSlot = mutation({
  args: {
    adminToken: v.string(),
    matchId: v.id("bracketMatches"),
    slot: v.string(), // "A" | "B"
    teamName: v.optional(v.string()),
  },
  handler: async (ctx, { adminToken, matchId, slot, teamName }) => {
    await requireAdmin(ctx, adminToken);
    const match = await ctx.db.get(matchId);
    if (!match) throw new ConvexError("Match tidak ditemukan.");
    const bracket = await ctx.db
      .query("brackets")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", match.roomCode))
      .unique();
    const isA = slot === "A";
    // Validate the team name FIRST so a bad string is rejected with a
    // specific message (length / control char / type) rather than the
    // generic guard's "duplicate"-shaped reasons.
    let cleanedName: string | null = null;
    if (teamName !== undefined && teamName !== null && teamName !== "") {
      const result = validateTeamName(teamName);
      if (!result.ok) throw new ConvexError(result.message);
      cleanedName = result.cleaned;
    }
    // Load OTHER R1 matches once so the guard can detect duplicates.
    const allR1 = await firstRoundMatches(ctx, match.bracketId);
    const otherR1Matches: R1MatchView[] = allR1
      .filter((m: any) => m._id !== match._id)
      .map((m: any) => ({
        id: String(m._id),
        isFirstRound: true,
        teamAName: m.teamAName,
        teamBName: m.teamBName,
        slotABye: m.slotABye,
        slotBBye: m.slotBBye,
      }));
    const verdict = canAssignTeamToSlot({
      bracket: bracket
        ? { status: bracket.status as "Draft" | "Active" | "Finished" }
        : null,
      match: {
        id: String(match._id),
        isFirstRound: isFirstRound(match),
        teamAName: match.teamAName,
        teamBName: match.teamBName,
        slotABye: match.slotABye,
        slotBBye: match.slotBBye,
      },
      slot: isA ? "A" : "B",
      name: cleanedName,
      otherR1Matches,
    });
    if (!verdict.allowed) throw new ConvexError(verdict.reason);
    await ctx.db.patch(matchId, {
      [isA ? "teamAName" : "teamBName"]: cleanedName ?? undefined,
      updatedAt: Date.now(),
    });
    return null;
  },
});

export const autoAssignTeams = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.string(),
    teamNames: v.array(v.string()),
    mode: v.optional(v.string()), // "random" | "seeded"
  },
  handler: async (ctx, { adminToken, roomCode, teamNames, mode }) => {
    await requireAdmin(ctx, adminToken);
    const bracket = await ctx.db
      .query("brackets")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
      .unique();
    if (!bracket) throw new ConvexError("Bracket tidak ditemukan.");
    if (bracket.status !== BRACKET_STATUS.Draft) {
      throw new ConvexError("Bracket sudah berjalan.");
    }
    const r1 = await firstRoundMatches(ctx, bracket._id);
    const B = bracket.slotCount ?? r1.length * 2;
    const N = bracket.teamCount ?? teamNames.length;

    // Ordered list of assignable seats, BY SEED, so fewer-than-slot teams
    // land in the top seeds and every empty seat pairs with a real team
    // (team-vs-BYE) instead of creating BYE-vs-BYE dead matches.
    const order: Array<{ id: unknown; slot: "A" | "B" }> = [];
    if (!isPow2(B)) {
      for (const m of r1) {
        order.push({ id: m._id, slot: "A" });
        order.push({ id: m._id, slot: "B" });
      }
    } else {
      const sp = seedPositions(B);
      const seats: Array<{ seed: number; id: unknown; slot: "A" | "B" }> = [];
      for (let p = 0; p < B; p++) {
        if (sp[p] > N) continue; // pre-marked bye seat
        const i = Math.floor(p / 2);
        if (!r1[i]) continue;
        seats.push({ seed: sp[p], id: r1[i]._id, slot: p % 2 === 0 ? "A" : "B" });
      }
      seats.sort((a, b) => a.seed - b.seed);
      for (const s of seats) order.push({ id: s.id, slot: s.slot });
    }

    let names = [...teamNames];
    // Validate every name up-front. We bail before touching the DB so a
    // bad input doesn't leave the bracket half-assigned. Same shared
    // rule set as the client.
    const cleaned: string[] = [];
    for (const raw of names) {
      const result = validateTeamName(raw);
      if (!result.ok) throw new ConvexError(result.message);
      cleaned.push(result.cleaned);
    }
    names = cleaned;
    if (mode === "random") {
      for (let i = names.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [names[i], names[j]] = [names[j], names[i]];
      }
    }

    const now = Date.now();
    for (const m of r1) {
      await ctx.db.patch(m._id, { teamAName: undefined, teamBName: undefined, updatedAt: now });
    }
    const count = Math.min(order.length, names.length);
    for (let k = 0; k < count; k++) {
      await ctx.db.patch(order[k].id as never, {
        [order[k].slot === "A" ? "teamAName" : "teamBName"]: names[k],
        updatedAt: now,
      } as never);
    }
    return { assigned: count };
  },
});

export const startTournament = mutation({
  args: { adminToken: v.string(), roomCode: v.string() },
  handler: async (ctx, { adminToken, roomCode }) => {
    await requireAdmin(ctx, adminToken);
    const bracket = await ctx.db
      .query("brackets")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
      .unique();
    const r1 = bracket
      ? await firstRoundMatches(ctx, bracket._id)
      : ([] as Array<{
          _id: unknown;
          teamAName?: string;
          teamBName?: string;
          slotABye?: boolean;
          slotBBye?: boolean;
        }>);
    const verdict = canStartTournament({
      bracket: bracket
        ? { status: bracket.status as "Draft" | "Active" | "Finished" }
        : null,
      r1Matches: r1.map((m: any) => ({
        id: String(m._id),
        isFirstRound: true,
        teamAName: m.teamAName,
        teamBName: m.teamBName,
        slotABye: m.slotABye,
        slotBBye: m.slotBBye,
      })),
    });
    if (!verdict.allowed) throw new ConvexError(verdict.reason);
    // bracket is non-null here because the guard would have rejected
    // a missing bracket. Re-narrow for TypeScript.
    if (!bracket) throw new ConvexError("Bracket tidak ditemukan.");

    const now = Date.now();
    const all = await ctx.db
      .query("bracketMatches")
      .withIndex("by_bracketId", (q) => q.eq("bracketId", bracket._id))
      .collect();
    // Resolve BYEs in matchNumber order so upstream byes propagate before
    // downstream matches are evaluated. Empty seats / missing losers cascade.
    const ordered = [...all].sort((a, b) => a.matchNumber - b.matchNumber);
    for (const m of ordered) {
      await resolveByeIfReady(ctx, m._id);
    }
    await ctx.db.patch(bracket._id, { status: BRACKET_STATUS.Active, updatedAt: now });
    return null;
  },
});
