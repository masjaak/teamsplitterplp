import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin, requireAdminCapability, requireAdminAnyCapability } from "./admin_auth";
import { requireVerifiedMemberWhenAuthenticated } from "./authz";
import {
  createBracketFromGeneratedTeamsImpl,
  resetBracketImpl,
} from "./lib/legacyBracketLifecycle";
import {
  createTournamentStructureImpl,
  assignTeamToSlotImpl,
  autoAssignTeamsImpl,
  startTournamentImpl,
} from "./lib/legacyBracketBuilder";
import {
  getBracketByRoomImpl,
  listBracketMatchesByRoomImpl,
  listBracketsImpl,
  getBracketBoardImpl,
} from "./lib/legacyBracketQueries";
import {
  updateMatchResultImpl,
  resetMatchResultImpl,
  setMatchTimesBulkImpl,
  setMatchTimeImpl,
  setMatchMvpImpl,
  swapMatchTeamImpl,
} from "./lib/legacyBracketMatchOperations";

type Doc = { _id: unknown };

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const getBracketByRoom = query({
  args: { roomCode: v.string() },
  handler: async (ctx, { roomCode }) => {
    await requireVerifiedMemberWhenAuthenticated(ctx);
    return getBracketByRoomImpl(ctx, { roomCode });
  },
});

export const listBracketMatchesByRoom = query({
  args: { roomCode: v.string() },
  handler: async (ctx, { roomCode }) => {
    await requireVerifiedMemberWhenAuthenticated(ctx);
    return listBracketMatchesByRoomImpl(ctx, { roomCode });
  },
});

// Lightweight list of all brackets (one per room) for the public
// Tournament Portal — status, champion, mode. Read-only.
export const listBrackets = query({
  args: {},
  handler: async (ctx) => {
    return listBracketsImpl(ctx);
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
    return getBracketBoardImpl(ctx, { roomCode });
  },
});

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
    await requireAdminCapability(ctx, adminToken, "bracket_match");
    return createBracketFromGeneratedTeamsImpl(ctx, { roomCode, title, teamNames, bracketMode, tournamentFormat, creationMode, replaceExisting });
  },
});

export const resetBracket = mutation({
  args: { adminToken: v.string(), roomCode: v.string() },
  handler: async (ctx, { adminToken, roomCode }) => {
    await requireAdminAnyCapability(ctx, adminToken, ["tournament_management", "bracket_match"]);
    return resetBracketImpl(ctx, { roomCode });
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
    await requireAdminCapability(ctx, adminToken, "bracket_match");
    return updateMatchResultImpl(ctx, { matchId, teamAScore, teamBScore, winnerTeamName });
  },
});

export const resetMatchResult = mutation({
  args: { adminToken: v.string(), matchId: v.id("bracketMatches") },
  handler: async (ctx, { adminToken, matchId }) => {
    await requireAdminCapability(ctx, adminToken, "bracket_match");
    return resetMatchResultImpl(ctx, { matchId });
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
    await requireAdminCapability(ctx, adminToken, "bracket_match");
    return setMatchTimesBulkImpl(ctx, { items });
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
    await requireAdminCapability(ctx, adminToken, "bracket_match");
    return setMatchTimeImpl(ctx, { matchId, matchTime });
  },
});

export const setMatchMvp = mutation({
  args: {
    adminToken: v.string(),
    matchId: v.id("bracketMatches"),
    mvpPlayerId: v.optional(v.id("players")),
  },
  handler: async (ctx, { adminToken, matchId, mvpPlayerId }) => {
    await requireAdminCapability(ctx, adminToken, "bracket_match");
    return setMatchMvpImpl(ctx, { matchId, mvpPlayerId });
  },
});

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
    return swapMatchTeamImpl(ctx, { matchId, slot, newTeamName });
  },
});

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
    await requireAdminCapability(ctx, adminToken, "bracket_match");
    return createTournamentStructureImpl(ctx, { roomCode, title, teamCount, bracketMode, tournamentFormat, creationMode, replaceExisting });
  },
});

export const assignTeamToSlot = mutation({
  args: {
    adminToken: v.string(),
    matchId: v.id("bracketMatches"),
    slot: v.string(), // "A" | "B"
    teamName: v.optional(v.string()),
  },
  handler: async (ctx, { adminToken, matchId, slot, teamName }) => {
    await requireAdminCapability(ctx, adminToken, "bracket_match");
    return assignTeamToSlotImpl(ctx, { matchId, slot, teamName });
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
    await requireAdminCapability(ctx, adminToken, "bracket_match");
    return autoAssignTeamsImpl(ctx, { roomCode, teamNames, mode });
  },
});

export const startTournament = mutation({
  args: { adminToken: v.string(), roomCode: v.string() },
  handler: async (ctx, { adminToken, roomCode }) => {
    await requireAdminCapability(ctx, adminToken, "bracket_match");
    return startTournamentImpl(ctx, { roomCode });
  },
});
