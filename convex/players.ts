import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  addManualPlayerToRoomHandler,
  adminSearchManualRoomPlayerCandidatesHandler,
} from "./playersManualHandlers";
import {
  getValidPlayerCountByRoomHandler,
  getValidPlayerCountHandler,
  listEligibleSubstitutesHandler,
  listPlayersByRoomHandler,
  listPlayersHandler,
} from "./playersQueryHandlers";
import {
  removeTeamFromRoomHandler,
  renameRegisteredTeamHandler,
  submitPlayerHandler,
  submitPlayerToRoomHandler,
  submitTeamToRoomHandler,
} from "./playersRegistrationHandlers";
import {
  deletePlayerHandler,
  markPlayerValidHandler,
  promotePlayerToTeamHandler,
  substitutePlayerHandler,
  updatePlayerHandler,
} from "./playersRosterModerationHandlers";
import {
  assignRoomPlayerToTeamSlotHandler,
  assignTeamsToPlayersHandler,
  clearTeamAssignmentsForRoomHandler,
  movePlayerToTeamHandler,
  moveRoomPlayerToReserveHandler,
} from "./playersRosterAssignmentHandlers";

export { normalizeAdminManualPlayerInput } from "./playersInput";

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

// Legacy: lists every player (no room filter). Kept for backward compat.
export const listPlayers = query({
  args: {},
  handler: listPlayersHandler,
});

// Room-scoped list. Use this everywhere new — admin selects a room and we
// fetch only that room's submissions.
//
// Resolves the room by roomCode first, then queries players by roomId.
// This guards against orphan player rows whose roomCode still matches a
// previously-deleted room — they would otherwise leak into the new room
// when a custom slug is reused.
export const listPlayersByRoom = query({
  args: { roomCode: v.string() },
  handler: listPlayersByRoomHandler,
});

// ---------------------------------------------------------------------------
// listEligibleSubstitutes
// ---------------------------------------------------------------------------
//
// Returns every player in the same room as `outgoingPlayerId` who is
// eligible to step in as their substitute. Eligibility:
//
//   - is_valid: true
//   - status NOT in {Batal, No-show}     (active-eligible)
//   - id !== outgoingPlayerId
//   - EITHER team_name is empty (true reserve)
//     OR team_name belongs to a team that has zero remaining
//        Upcoming bracket matches (= eliminated)
//
// Doing this server-side eliminates the prior client-side fetch
// dependency and ensures the dropdown reflects exactly what the
// `substitutePlayer` mutation will accept.
// ---------------------------------------------------------------------------
export const listEligibleSubstitutes = query({
  args: { outgoingPlayerId: v.id("players") },
  handler: listEligibleSubstitutesHandler,
});

// Legacy global count.
export const getValidPlayerCount = query({
  args: {},
  handler: getValidPlayerCountHandler,
});

// Room-scoped valid count. Same orphan-safe lookup as listPlayersByRoom.
export const getValidPlayerCountByRoom = query({
  args: { roomCode: v.string() },
  handler: getValidPlayerCountByRoomHandler,
});

export const adminSearchManualRoomPlayerCandidates = query({
  args: {
    adminToken: v.string(),
    search: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: adminSearchManualRoomPlayerCandidatesHandler,
});

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

const PLAYER_FIELDS = {
  name: v.string(),
  nickname: v.string(),
  mainRole: v.string(),
  secondaryRole: v.string(),
  rank: v.string(),
  rankStars: v.optional(v.number()),
  status: v.string(),
  // Optional. Validated server-side via isValidMood — empty/undefined
  // accepted (form left blank), known controlled-vocab entries
  // accepted, anything else rejected.
  mood: v.optional(v.string()),
};

export const addManualPlayerToRoom = mutation({
  args: {
    adminToken: v.string(),
    roomId: v.id("rooms"),
    source: v.union(v.literal("profile"), v.literal("member_database"), v.literal("admin_manual")),
    profileId: v.optional(v.id("profiles")),
    memberRowId: v.optional(v.id("memberDatabaseRows")),
    manual: v.optional(
      v.object({
        displayName: v.string(),
        nickname: v.string(),
        mlbbId: v.optional(v.string()),
        rank: v.optional(v.string()),
        rankStars: v.optional(v.number()),
        mainRole: v.optional(v.string()),
        secondaryRole: v.optional(v.string()),
      }),
    ),
    status: v.optional(v.union(v.literal("Ready"), v.literal("Tentative"), v.literal("Cadangan"))),
    roleOverride: v.optional(v.string()),
    note: v.optional(v.string()),
    allowQuotaOverride: v.optional(v.boolean()),
  },
  handler: addManualPlayerToRoomHandler,
});

// Legacy endpoint name retained temporarily for installed clients that still
// call the pre-room contract. Missing room context is a no-write upgrade
// signal, never a fallback to the former roomless registration behavior.
export const submitPlayer = mutation({
  args: { roomCode: v.optional(v.string()), ...PLAYER_FIELDS },
  handler: submitPlayerHandler,
});

// Room-scoped public submit. The canonical assertion owns persisted room
// status, deadline, capacity, and duplicate checks before the first write.
export const submitPlayerToRoom = mutation({
  args: {
    roomCode: v.string(),
    ...PLAYER_FIELDS,
  },
  handler: submitPlayerToRoomHandler,
});

export const updatePlayer = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("players"),
    patch: v.object({
      name: v.optional(v.string()),
      nickname: v.optional(v.string()),
      mainRole: v.optional(v.string()),
      secondaryRole: v.optional(v.string()),
      rank: v.optional(v.string()),
      status: v.optional(v.string()),
      isValid: v.optional(v.boolean()),
      mood: v.optional(v.string()),
    }),
  },
  handler: updatePlayerHandler,
});

export const deletePlayer = mutation({
  args: { adminToken: v.string(), id: v.id("players") },
  handler: deletePlayerHandler,
});

/**
 * Promote a Cadangan / Batal-restored player into a team that has an
 * open slot. Used by admin's "Promote cadangan" flow when an active
 * player is marked Batal/No-show after Split Team has run.
 *
 * Effects (atomic per player):
 *   - status      → "Ready"
 *   - teamName    → <target team>
 *   - assignedRole → caller-derived role (or kept blank → fallback)
 *   - updatedAt   → now
 *
 * Validates:
 *   - player exists and belongs to the given room
 *   - teamName is non-empty
 *
 * Does NOT enforce a 5-player cap server-side — that invariant is
 * the caller's responsibility (admin UI checks team size before
 * showing the promote action). Render-time clampActiveRoster is the
 * fallback safety net.
 */
export const promotePlayerToTeam = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.string(),
    playerId: v.id("players"),
    teamName: v.string(),
    assignedRole: v.optional(v.string()),
  },
  handler: promotePlayerToTeamHandler,
});

export const markPlayerValid = mutation({
  args: { adminToken: v.string(), id: v.id("players"), isValid: v.boolean() },
  handler: markPlayerValidHandler,
});

/**
 * Admin Ganti Pemain (substitute) flow — replaces an active team
 * player with a reserve in one transactional patch. Preserves:
 *   - team_name (incoming inherits outgoing's team)
 *   - assigned_role (incoming inherits outgoing's role)
 *   - bracket structure (no match rows touched)
 *
 * Outgoing player's team_name + assigned_role are CLEARED so the
 * data is clean (Room Health's `excluded-with-team` warning won't
 * fire) and the substitution is unambiguous.
 *
 * Validation lives in `canSubstitutePlayer` (12 specs). Server-side
 * computes `outgoingTeamHasUpcomingMatch` by querying bracketMatches.
 */
export const substitutePlayer = mutation({
  args: {
    adminToken: v.string(),
    outgoingPlayerId: v.id("players"),
    incomingPlayerId: v.id("players"),
    outgoingStatus: v.string(), // "Batal" | "No-show"
  },
  handler: substitutePlayerHandler,
});

/**
 * Persist branded-team assignments for an entire room. Called from the
 * admin dashboard's Split Team button. Additive only — leaves player rows
 * that aren't in the assignments list (e.g. unassigned reserves) untouched.
 *
 * Validates:
 *   - the room exists
 *   - each player belongs to that room (silent skip if not — never throws
 *     mid-batch so a stale player id can't fail the whole operation)
 */
export const assignTeamsToPlayers = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.string(),
    assignments: v.array(
      v.object({
        playerId: v.id("players"),
        teamName: v.string(),
        // Optional final role assigned by Split Team. When absent we
        // leave whatever was previously stored (or undefined for
        // first-time assignments) — the display layer falls back to
        // main_role.
        assignedRole: v.optional(v.string()),
      }),
    ),
  },
  handler: assignTeamsToPlayersHandler,
});

/**
 * Clear team assignments for every player in a room. Used by Reset Teams
 * so a re-split doesn't leave stale teamName values on players that are
 * no longer in any team. Same room-scope safety as assignTeamsToPlayers.
 */
export const clearTeamAssignmentsForRoom = mutation({
  args: { adminToken: v.string(), roomCode: v.string() },
  handler: clearTeamAssignmentsForRoomHandler,
});

/**
 * Admin Pindah Team — manually move a player to a different team
 * without regenerating the bracket.
 *
 * - Validates via canMovePlayer (9 specs in move_player_guard.test.ts).
 * - Server-side computes target team's active count and finished-
 *   match flag so the validator can run.
 * - On success: patches player.teamName and (optionally)
 *   assignedRole. status stays as-is.
 *
 * Bracket rows are NEVER touched.
 */
export const movePlayerToTeam = mutation({
  args: {
    adminToken: v.string(),
    playerId: v.id("players"),
    targetTeamName: v.string(),
    assignedRole: v.optional(v.string()),
  },
  handler: movePlayerToTeamHandler,
});

export const assignRoomPlayerToTeamSlot = mutation({
  args: {
    adminToken: v.string(),
    roomId: v.id("rooms"),
    playerId: v.id("players"),
    teamName: v.string(),
    assignedRole: v.string(),
    knownTeamNames: v.optional(v.array(v.string())),
  },
  handler: assignRoomPlayerToTeamSlotHandler,
});

export const moveRoomPlayerToReserve = mutation({
  args: {
    adminToken: v.string(),
    roomId: v.id("rooms"),
    playerId: v.id("players"),
  },
  handler: moveRoomPlayerToReserveHandler,
});

// ---------------------------------------------------------------------------
// Team registration (Phase 7.2)
//
// A captain registers a whole squad in one atomic submission. Creates one
// `players` row per member, all sharing `registeredTeamName`. Mains are
// status "Ready"; reserves reuse the existing "Cadangan" status (NO second
// reserve system). Convex mutations are transactional: any validation throw
// rolls back every insert, so a rejected team never half-writes.
// ---------------------------------------------------------------------------

const TEAM_MEMBER = {
  name: v.string(),
  nickname: v.string(),
  mainRole: v.string(),
  secondaryRole: v.optional(v.string()),
  rank: v.string(),
  rankStars: v.optional(v.number()),
};

export const submitTeamToRoom = mutation({
  args: {
    roomCode: v.string(),
    teamName: v.string(),
    mains: v.array(v.object({ ...TEAM_MEMBER, isCaptain: v.boolean() })),
    reserves: v.array(v.object(TEAM_MEMBER)),
  },
  handler: submitTeamToRoomHandler,
});

// Admin: dissolve a registered team (deletes its player rows). Used by the
// "Bubarkan" action on a Team Card. Logged as team.removed.
export const removeTeamFromRoom = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.string(),
    teamName: v.string(),
    actorLabel: v.optional(v.string()),
  },
  handler: removeTeamFromRoomHandler,
});

// Admin: change a registered team's branded identity. Renames
// registeredTeamName on all of the team's rows. The new identity must not
// already be claimed in the room; the previous identity is freed automatically.
export const renameRegisteredTeam = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.string(),
    fromName: v.string(),
    toName: v.string(),
    actorLabel: v.optional(v.string()),
  },
  handler: renameRegisteredTeamHandler,
});
