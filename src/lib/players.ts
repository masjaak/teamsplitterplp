// Player data layer. Backed by Convex.
// We keep the existing snake_case `Player` shape so the team-splitter and
// existing route code don't need to change beyond the call signatures.

import { getConvexClient, getConvexHttpClient } from "./convex";
import { AdminSessionExpiredError, adminMutation, getAdminToken } from "./admin-auth";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { getDomainErrorCode } from "./errors";
import { requestPwaUpdateForRegistration } from "./pwa-update-manager";
import {
  listSupabaseDevRoomPlayers,
  submitSupabaseDevPlayerToRoom,
  useSupabaseDevRoomRegistration,
  type SupabaseDevRoomsEnv,
} from "./plp-supabase-public-rooms";

export const ROLES = ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner", "Flex"] as const;
export const CORE_ROLES = ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner"] as const;
// Mobile Legends rank ladder. Ordered LOWEST → HIGHEST so the
// splitter's `rankWeight = RANKS.indexOf(r)` reads naturally:
// index 0 is the weakest, last index is the strongest. Adding new
// low-end ranks at the START preserves the relative ordering of
// every previously-saved row (Epic still ranks below Legend, etc.).
//
// No Roman-numeral divisions / star points by design — keeps the
// dropdown short and the splitter's averaging stable.
export const RANKS = [
  "Unranked / Classic Player",
  "Warrior",
  "Elite",
  "Master",
  "Grandmaster",
  "Epic",
  "Legend",
  "Mythic",
  "Mythical Honor",
  "Mythical Glory",
  "Mythical Immortal",
] as const;

/**
 * Defensive ladder lookup. Returns a finite number for ANY input
 * — including legacy/unknown values from old saved rows. The
 * splitter averages this across teammates so a sneaky `-1` from
 * `RANKS.indexOf` would skew the team-balance arithmetic.
 *
 * Unknown / empty / null / undefined → middle of the ladder (a
 * neutral pull rather than a 'free buff' or 'free debuff').
 */
export function rankWeight(r: Rank | string | null | undefined): number {
  if (typeof r !== "string" || !r) return Math.floor(RANKS.length / 2);
  const i = (RANKS as readonly string[]).indexOf(r);
  return i >= 0 ? i : Math.floor(RANKS.length / 2);
}
// Public form statuses — what a player picks when they register.
// Stays exactly 3 to keep the form simple and the radio buttons tight.
export const STATUSES = ["Ready", "Tentative", "Cadangan"] as const;

// Admin-only operational statuses — used in the admin dashboard once
// the room is split. Active-eligible: Ready / Tentative / Cadangan.
// Excluded from the active roster on the public page: Batal / No-show.
//
// Schema column is v.string() so adding statuses is non-breaking —
// existing rows still validate, no migration needed.
export const ADMIN_STATUS_OPTIONS = ["Ready", "Tentative", "Cadangan", "Batal", "No-show"] as const;

export type Role = (typeof ROLES)[number];
export type CoreRole = (typeof CORE_ROLES)[number];
export type Rank = (typeof RANKS)[number];
export type Status = (typeof ADMIN_STATUS_OPTIONS)[number];

export type Player = {
  id: string;
  name: string;
  nickname: string;
  main_role: Role;
  secondary_role: Role | null;
  rank: Rank;
  rank_stars?: number;
  status: Status;
  is_valid: boolean;
  created_at: string;
  updated_at: string;
  /** Branded team this player was assigned to. Empty when not yet split. */
  team_name: string;
  /**
   * Final role assigned by Split Team. Empty when not yet split or the
   * splitter didn't tag this player. Display layer falls back to
   * `main_role` then `secondary_role`.
   */
  assigned_role: string;
  /**
   * Optional "Mood malam ini" — display-only flavor for the Player
   * Card. Empty / undefined for players who skipped the field.
   * Never read by split / balance / Room Health Check.
   */
  mood?: string;
  /** Squad this player self-registered with (Team mode). Empty for solo. */
  registered_team_name?: string;
  /** True only for the captain row of a registered squad. */
  is_captain?: boolean;
  /** Safe public profile/avatar URL for individual tournament entries. */
  avatar_url?: string;
};

export type NewPlayer = Omit<
  Player,
  "id" | "created_at" | "updated_at" | "is_valid" | "team_name" | "assigned_role"
>;

// ---------------------------------------------------------------------------
// Convex row → snake_case Player adapter
// ---------------------------------------------------------------------------

export type ConvexPlayerRow = {
  _id: string;
  name: string;
  nickname: string;
  mainRole: string;
  secondaryRole: string;
  rank: string;
  rankStars?: number;
  status: string;
  isValid: boolean;
  createdAt: number;
  updatedAt: number;
  teamName?: string;
  assignedRole?: string;
  mood?: string;
  registeredTeamName?: string;
  isCaptain?: boolean;
  clerkUserId?: string;
  participationMode?: string;
  preferredTeammateProfileIds?: string[];
  profileId?: string;
  memberRowId?: string;
  mlbbId?: string;
  manualEntrySource?: string;
  manualNote?: string;
};

export type ManualRoomPlayerCandidate = {
  id: string;
  source: "profile" | "member_database";
  displayName: string;
  nickname: string;
  mlbbId: string | null;
  role: string | null;
  rank: string | null;
  matchedProfileId?: string | null;
};

export function rowToPlayer(row: ConvexPlayerRow): Player {
  return {
    id: row._id,
    name: row.name,
    nickname: row.nickname,
    main_role: row.mainRole as Role,
    secondary_role: (row.secondaryRole || null) as Role | null,
    rank: row.rank as Rank,
    rank_stars: row.rankStars ?? 0,
    status: row.status as Status,
    is_valid: row.isValid,
    created_at: new Date(row.createdAt).toISOString(),
    updated_at: new Date(row.updatedAt).toISOString(),
    team_name: row.teamName ?? "",
    assigned_role: row.assignedRole ?? "",
    mood: row.mood,
    registered_team_name: row.registeredTeamName ?? "",
    is_captain: row.isCaptain ?? false,
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function client() {
  const c = getConvexClient();
  if (!c) {
    throw new Error("Missing Convex environment variable: VITE_CONVEX_URL");
  }
  return c;
}

function httpClient() {
  const c = getConvexHttpClient();
  if (!c) {
    throw new Error("Missing Convex environment variable: VITE_CONVEX_URL");
  }
  return c;
}

function supabaseRoomEnv(): SupabaseDevRoomsEnv {
  return {
    VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT as string | undefined,
    VITE_PLP_BACKEND_SOURCE: import.meta.env.VITE_PLP_BACKEND_SOURCE as string | undefined,
    VITE_PLP_SUPABASE_ROOM_REGISTRATION: import.meta.env.VITE_PLP_SUPABASE_ROOM_REGISTRATION as string | undefined,
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
    VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined,
  };
}

// ---------------------------------------------------------------------------
// Public API (same shape as before so routes keep working)
// ---------------------------------------------------------------------------

export async function fetchPlayers(): Promise<Player[]> {
  const rows = (await client().query(api.players.listPlayers, {})) as ConvexPlayerRow[] | null;
  return (rows ?? []).map(rowToPlayer);
}

export async function fetchPlayersByRoom(roomCode: string): Promise<Player[]> {
  const env = supabaseRoomEnv();
  if (useSupabaseDevRoomRegistration(env)) {
    return (await listSupabaseDevRoomPlayers(env, roomCode)).map((row) => rowToPlayer(row));
  }
  const rows = (await client().query(api.players.listPlayersByRoom, {
    roomCode,
  })) as ConvexPlayerRow[] | null;
  return (rows ?? []).map(rowToPlayer);
}

export async function fetchPlayersByRoomHttp(roomCode: string): Promise<Player[]> {
  const env = supabaseRoomEnv();
  if (useSupabaseDevRoomRegistration(env)) {
    return (await listSupabaseDevRoomPlayers(env, roomCode)).map((row) => rowToPlayer(row));
  }
  const rows = (await httpClient().query(api.players.listPlayersByRoom, {
    roomCode,
  })) as ConvexPlayerRow[] | null;
  return (rows ?? []).map(rowToPlayer);
}

/**
 * Returns the eligible substitutes for a given outgoing player.
 * Server-side eligibility logic — eliminates the prior client-side
 * bracket-fetch dependency and ensures the dropdown reflects exactly
 * what `substitutePlayer` will accept.
 */
export async function listEligibleSubstitutes(outgoingPlayerId: string): Promise<Player[]> {
  const rows = (await client().query(api.players.listEligibleSubstitutes, {
    outgoingPlayerId: outgoingPlayerId as Id<"players">,
  })) as ConvexPlayerRow[] | null;
  return (rows ?? []).map(rowToPlayer);
}

/** Legacy public registration wrapper. The backend now requires a room code
 * so this path cannot bypass persisted room eligibility. */
export async function insertPlayer(roomCode: string, p: NewPlayer): Promise<void> {
  await client().mutation(api.players.submitPlayer, {
    roomCode,
    name: p.name,
    nickname: p.nickname,
    mainRole: p.main_role,
    secondaryRole: p.secondary_role ?? "",
    rank: p.rank,
    rankStars: p.rank_stars,
    status: p.status,
  });
}

export async function insertPlayerToRoom(
  roomCode: string,
  p: NewPlayer,
  getAccessToken?: () => Promise<string | null>,
): Promise<void> {
  const env = supabaseRoomEnv();
  if (useSupabaseDevRoomRegistration(env)) {
    const accessToken = await getAccessToken?.() ?? null;
    await submitSupabaseDevPlayerToRoom(env, {
      roomCode,
      name: p.name,
      nickname: p.nickname,
      mainRole: p.main_role,
      secondaryRole: p.secondary_role ?? "",
      rank: p.rank,
      rankStars: p.rank_stars,
      status: p.status,
      mood: p.mood,
    }, accessToken);
    return;
  }
  try {
    await client().mutation(api.players.submitPlayerToRoom, {
      roomCode,
      name: p.name,
      nickname: p.nickname,
      mainRole: p.main_role,
      secondaryRole: p.secondary_role ?? "",
      rank: p.rank,
      rankStars: p.rank_stars,
      status: p.status,
      mood: p.mood ? p.mood : undefined,
    });
  } catch (error) {
    if (getDomainErrorCode(error) === "CLIENT_UPDATE_REQUIRED") {
      void requestPwaUpdateForRegistration();
    }
    throw error;
  }
}

export async function countValidPlayersByRoom(roomCode: string): Promise<number> {
  const env = supabaseRoomEnv();
  if (useSupabaseDevRoomRegistration(env)) {
    return (await listSupabaseDevRoomPlayers(env, roomCode)).filter((row) => row.isValid).length;
  }
  const n = (await client().query(api.players.getValidPlayerCountByRoom, {
    roomCode,
  })) as number | null;
  return n ?? 0;
}

export async function countValidPlayersByRoomHttp(roomCode: string): Promise<number> {
  const env = supabaseRoomEnv();
  if (useSupabaseDevRoomRegistration(env)) {
    return (await listSupabaseDevRoomPlayers(env, roomCode)).filter((row) => row.isValid).length;
  }
  const n = (await httpClient().query(api.players.getValidPlayerCountByRoom, {
    roomCode,
  })) as number | null;
  return n ?? 0;
}

export async function searchManualRoomPlayerCandidates(
  search: string,
): Promise<ManualRoomPlayerCandidate[]> {
  const token = getAdminToken();
  if (!token) throw new AdminSessionExpiredError();
  const result = (await client().query(api.players.adminSearchManualRoomPlayerCandidates, {
    adminToken: token,
    search,
    limit: 20,
  })) as { rows: ManualRoomPlayerCandidate[] };
  return result.rows;
}

export async function addManualPlayerToRoom(input: {
  roomId: string;
  source: "profile" | "member_database" | "admin_manual";
  profileId?: string;
  memberRowId?: string;
  manual?: {
    displayName: string;
    nickname: string;
    mlbbId?: string;
    rank?: string;
    rankStars?: number;
    mainRole?: string;
    secondaryRole?: string;
  };
  status?: "Ready" | "Tentative" | "Cadangan";
  roleOverride?: string;
  note?: string;
  allowQuotaOverride?: boolean;
}): Promise<{ playerId: string }> {
  return await adminMutation<typeof input, { playerId: string }>(
    api.players.addManualPlayerToRoom,
    input,
  );
}

export async function updatePlayer(id: string, patch: Partial<Player>): Promise<void> {
  // Map snake_case → camelCase, drop anything not whitelisted server-side.
  const next: Record<string, unknown> = {};
  if (patch.name !== undefined) next.name = patch.name;
  if (patch.nickname !== undefined) next.nickname = patch.nickname;
  if (patch.main_role !== undefined) next.mainRole = patch.main_role;
  if (patch.secondary_role !== undefined) next.secondaryRole = patch.secondary_role ?? "";
  if (patch.rank !== undefined) next.rank = patch.rank;
  if (patch.status !== undefined) next.status = patch.status;
  if (patch.is_valid !== undefined) next.isValid = patch.is_valid;
  if (patch.mood !== undefined) next.mood = patch.mood;

  // is_valid uses a dedicated mutation for clarity (no other fields).
  if (Object.keys(next).length === 1 && Object.prototype.hasOwnProperty.call(next, "isValid")) {
    await adminMutation(api.players.markPlayerValid, {
      id,
      isValid: next.isValid as boolean,
    });
    return;
  }

  await adminMutation(api.players.updatePlayer, {
    id,
    patch: next,
  });
}

export async function deletePlayer(id: string): Promise<void> {
  await adminMutation(api.players.deletePlayer, { id });
}

export async function nicknameExists(nickname: string): Promise<boolean> {
  // Cheap client-side check used by the public form pre-flight; the mutation
  // also enforces uniqueness server-side.
  const target = nickname.trim().toLowerCase();
  if (!target) return false;
  const rows = (await client().query(api.players.listPlayers, {})) as ConvexPlayerRow[] | null;
  return (rows ?? []).some((r) => r.nickname.trim().toLowerCase() === target);
}

/**
 * Persist branded-team assignments for a room. Called from the admin
 * dashboard after splitTeams() runs. Best-effort: never throws to the
 * caller — admin's local split result is still valid even if persistence
 * fails (e.g., transient Convex outage).
 */
export async function assignTeamsToPlayers(
  roomCode: string,
  assignments: Array<{
    playerId: string;
    teamName: string;
    /** Final role this player will play in the assigned team. */
    assignedRole?: string;
  }>,
): Promise<{ assigned: number }> {
  if (assignments.length === 0) return { assigned: 0 };
  return await adminMutation<
    { roomCode: string; assignments: typeof assignments },
    { assigned: number }
  >(api.players.assignTeamsToPlayers, { roomCode, assignments });
}

/**
 * Clear every player's teamName for a room. Used by Reset Teams so a
 * subsequent split doesn't show stale assignments on players who were
 * dropped from the new lineup.
 */
export async function clearTeamAssignmentsForRoom(roomCode: string): Promise<{ cleared: number }> {
  return (await adminMutation(api.players.clearTeamAssignmentsForRoom, {
    roomCode,
  })) as { cleared: number };
}

/**
 * Promote a Cadangan player into a team with an open slot. Used by
 * admin when a player is marked Batal/No-show after Split Team has
 * run — keeps match pairings stable and only swaps roster members.
 */
export async function promotePlayerToTeam(opts: {
  roomCode: string;
  playerId: string;
  teamName: string;
  assignedRole?: string;
}): Promise<void> {
  await adminMutation(api.players.promotePlayerToTeam, opts);
}

/**
 * Admin Ganti Pemain (substitute) — replaces an active team player
 * with a reserve in one server-side patch. Outgoing's `team_name` and
 * `assigned_role` are CLEARED on the server; incoming inherits both.
 *
 * Validation lives in `convex/substitute_guard.ts` (12 specs). The
 * mutation also blocks substitution when the outgoing's team has a
 * Finished match in the bracket — preserves recorded results.
 */
export async function substitutePlayer(opts: {
  outgoingPlayerId: string;
  incomingPlayerId: string;
  outgoingStatus: "Batal" | "No-show";
}): Promise<void> {
  await adminMutation(api.players.substitutePlayer, opts);
}

/**
 * Admin Pindah Team — manually move a player to a different team
 * without regenerating the bracket. Validation in
 * `convex/move_player_guard.ts` (9 specs).
 */
export async function movePlayerToTeam(opts: {
  playerId: string;
  targetTeamName: string;
  assignedRole?: string;
}): Promise<void> {
  await adminMutation(api.players.movePlayerToTeam, opts);
}

export async function assignRoomPlayerToTeamSlot(opts: {
  roomId: string;
  playerId: string;
  teamName: string;
  assignedRole: CoreRole;
  knownTeamNames?: string[];
}): Promise<{ assigned: boolean }> {
  return (await adminMutation(api.players.assignRoomPlayerToTeamSlot, opts)) as {
    assigned: boolean;
  };
}

export async function moveRoomPlayerToReserve(opts: {
  roomId: string;
  playerId: string;
}): Promise<{ moved: boolean }> {
  return (await adminMutation(api.players.moveRoomPlayerToReserve, opts)) as {
    moved: boolean;
  };
}

// ---------------------------------------------------------------------------
// Team registration (Phase 7.2)
// ---------------------------------------------------------------------------

export type TeamMemberInput = {
  name: string;
  nickname: string;
  mainRole: Role;
  secondaryRole?: Role | null;
  rank: Rank;
  rankStars?: number;
};

/**
 * Register a full squad in one atomic submission. Mains become status
 * "Ready", reserves reuse the existing "Cadangan" status. Exactly one main
 * must be flagged captain. Validation + audit happen server-side.
 */
export async function submitTeamToRoom(input: {
  roomCode: string;
  teamName: string;
  mains: Array<TeamMemberInput & { isCaptain: boolean }>;
  reserves: TeamMemberInput[];
}): Promise<{ teamName: string; inserted: number }> {
  const mapMember = (m: TeamMemberInput) => ({
    name: m.name,
    nickname: m.nickname,
    mainRole: m.mainRole,
    secondaryRole: m.secondaryRole ?? "",
    rank: m.rank,
    rankStars: m.rankStars,
  });
  return (await client().mutation(api.players.submitTeamToRoom, {
    roomCode: input.roomCode,
    teamName: input.teamName,
    mains: input.mains.map((m) => ({ ...mapMember(m), isCaptain: m.isCaptain })),
    reserves: input.reserves.map(mapMember),
  })) as { teamName: string; inserted: number };
}

/** Admin: dissolve a registered team (deletes its rows). */
export async function removeTeamFromRoom(
  roomCode: string,
  teamName: string,
  actorLabel?: string,
): Promise<{ removed: number }> {
  return (await adminMutation(api.players.removeTeamFromRoom, {
    roomCode,
    teamName,
    actorLabel,
  })) as { removed: number };
}

/** Admin: change a registered team's branded identity (frees the old one). */
export async function renameRegisteredTeam(
  roomCode: string,
  fromName: string,
  toName: string,
  actorLabel?: string,
): Promise<{ updated: number }> {
  return (await adminMutation(api.players.renameRegisteredTeam, {
    roomCode,
    fromName,
    toName,
    actorLabel,
  })) as { updated: number };
}
