import { ConvexError } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import {
  ACTIVE_TEAM_EXCLUDED_STATUSES,
  canPromoteToTeam,
  canRestoreToActive,
} from "./active_team_guard";
import { isValidMood } from "./mood";
import { canSubstitutePlayer } from "./substitute_guard";
import { requireAdmin, requireAdminCapability } from "./admin_auth";
import { resolvePublicDisplayName } from "./dataStrip";
import { notifyMemberProfile } from "./notificationModel";
import { findDup } from "./playersSharedHandlers";
import type {
  DeletePlayerArgs,
  MarkPlayerValidArgs,
  PromotePlayerToTeamArgs,
  SubstitutePlayerArgs,
  UpdatePlayerArgs,
} from "./playersHandlerTypes";

export const updatePlayerHandler = async (
  ctx: MutationCtx,
  { adminToken, id, patch }: UpdatePlayerArgs,
) => {
  await requireAdminCapability(ctx, adminToken, "tournament_management");
  const existing = await ctx.db.get(id);
  if (!existing) throw new ConvexError("Player tidak ditemukan.");
  if (patch.mood !== undefined && !isValidMood(patch.mood)) {
    throw new ConvexError("Mood tidak valid.");
  }

  const next: Record<string, unknown> = { ...patch, updatedAt: Date.now() };

  if (patch.name !== undefined || patch.nickname !== undefined) {
    const submittedName = (patch.name ?? existing.name).trim();
    const submittedNickname = (patch.nickname ?? existing.nickname).trim();
    if (!submittedName) throw new ConvexError("Nama tidak boleh kosong.");
    if (!submittedNickname) throw new ConvexError("Nickname tidak boleh kosong.");
    const nickname = resolvePublicDisplayName({
      approvedNickname: submittedNickname,
      plpUsername: existing.nickname,
      displayName: submittedName,
      legacyDisplayName: existing.name,
    });
    const name = resolvePublicDisplayName({
      displayName: submittedName,
      legacyDisplayName: nickname,
    });
    next.name = name;
    next.nickname = nickname;

    if (patch.nickname !== undefined) {
      // Dup check scoped to the player's own room (by roomId, not roomCode,
      // so orphan players from a deleted room can't cause false matches).
      const dup = await findDup(ctx, nickname, (existing as { roomId?: string }).roomId);
      if (dup && (dup as { _id: unknown })._id !== id) {
        throw new ConvexError("Nickname ini sudah dipakai player lain.");
      }
    }
  }

  // Active-team capacity guard.
  //
  // When admin restores a Batal/No-show player back to an active-
  // eligible status (Ready / Tentative / Cadangan), check whether
  // their existing teamName already has 5 active players. If so,
  // reject with a clear message — a Cadangan likely already filled
  // their slot via promotePlayerToTeam.
  //
  // See `convex/active-team-guard.ts` (12 specs).
  if (patch.status !== undefined) {
    const fromStatus = (existing as { status?: string }).status ?? "";
    const toStatus = patch.status.trim();
    const teamName = ((existing as { teamName?: string }).teamName ?? "").trim();
    const fromExcluded = ACTIVE_TEAM_EXCLUDED_STATUSES.has(fromStatus);
    const toExcluded = ACTIVE_TEAM_EXCLUDED_STATUSES.has(toStatus);
    if (teamName && fromExcluded && !toExcluded) {
      // Count active-eligible OTHER players on this team in the
      // same room. Skip the guard for legacy players without a
      // roomId (room-less rows pre-date the rooms feature).
      const roomId = (existing as { roomId?: string }).roomId;
      if (roomId) {
        const teammates = await ctx.db
          .query("players")
          .withIndex("by_roomId", (q: any) => q.eq("roomId", roomId))
          .collect();
        const teamActiveCount = teammates.filter((m) => {
          const mm = m as {
            _id: unknown;
            teamName?: string;
            status?: string;
            isValid?: boolean;
          };
          if (mm._id === id) return false;
          if (mm.isValid === false) return false;
          if ((mm.teamName ?? "").trim() !== teamName) return false;
          if (ACTIVE_TEAM_EXCLUDED_STATUSES.has(mm.status ?? "")) return false;
          return true;
        }).length;
        const check = canRestoreToActive({
          fromStatus,
          toStatus,
          teamName,
          teamActiveCount,
        });
        if (!check.allowed) throw new ConvexError(check.reason);
      }
    }
  }

  await ctx.db.patch(id, next);
  return null;
};

export const deletePlayerHandler = async (
  ctx: MutationCtx,
  { adminToken, id }: DeletePlayerArgs,
) => {
  await requireAdminCapability(ctx, adminToken, "tournament_management");
  await ctx.db.delete(id);
  return null;
};

export const promotePlayerToTeamHandler = async (
  ctx: MutationCtx,
  { adminToken, roomCode, playerId, teamName, assignedRole }: PromotePlayerToTeamArgs,
) => {
  await requireAdminCapability(ctx, adminToken, "tournament_management");
  const room = await ctx.db
    .query("rooms")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
    .unique();
  if (!room) throw new ConvexError("Room tidak ditemukan.");

  const player = await ctx.db.get(playerId);
  if (!player) throw new ConvexError("Player tidak ditemukan.");
  const p = player as { roomId?: string };
  if (p.roomId !== room._id) {
    throw new ConvexError("Player bukan dari room ini.");
  }

  const team = teamName.trim();
  if (!team) throw new ConvexError("Nama team tidak boleh kosong.");

  // Capacity guard — count active-eligible OTHER players already on
  // this target team. Reject when the team is full so the data
  // layer never holds a 6-player team. Mirrors the restore-side
  // guard in updatePlayer; same shared helper. See
  // `convex/active_team_guard.ts` (18 specs).
  const teammates = await ctx.db
    .query("players")
    .withIndex("by_roomId", (q: any) => q.eq("roomId", room._id))
    .collect();
  const teamActiveCount = teammates.filter((m) => {
    const mm = m as {
      _id: unknown;
      teamName?: string;
      status?: string;
      isValid?: boolean;
    };
    if (mm._id === playerId) return false; // exclude self
    if (mm.isValid === false) return false;
    if ((mm.teamName ?? "").trim() !== team) return false;
    if (ACTIVE_TEAM_EXCLUDED_STATUSES.has(mm.status ?? "")) return false;
    return true;
  }).length;
  const check = canPromoteToTeam({
    teamName: team,
    teamActiveCount,
  });
  if (!check.allowed) throw new ConvexError(check.reason);

  const now = Date.now();
  const patch: {
    status: string;
    teamName: string;
    updatedAt: number;
    assignedRole?: string;
  } = { status: "Ready", teamName: team, updatedAt: now };
  const role = assignedRole?.trim();
  if (role) patch.assignedRole = role;
  await ctx.db.patch(playerId, patch);
  return null;
};

export const markPlayerValidHandler = async (
  ctx: MutationCtx,
  { adminToken, id, isValid }: MarkPlayerValidArgs,
) => {
  await requireAdminCapability(ctx, adminToken, "tournament_management");
  const player = await ctx.db.get(id);
  if (!player) throw new ConvexError("Pemain tidak ditemukan.");
  const now = Date.now();
  await ctx.db.patch(id, { isValid, updatedAt: now });
  // Only a real valid ⇄ excluded change reaches the linked member.
  if (player.isValid === isValid || !player.profileId || !player.roomId) return null;
  const room = await ctx.db.get(player.roomId);
  if (!room) return null;
  await notifyMemberProfile(ctx, player.profileId, {
    title: isValid ? "Kamu diterima di room" : "Kamu dikeluarkan dari room",
    body: isValid
      ? `Pendaftaranmu di ${room.title} diterima admin.`
      : `Pendaftaranmu di ${room.title} tidak diikutkan oleh admin.`,
    actionType: "open_room",
    actionReference: room.roomCode,
    sourceType: "room_player",
    sourceReference: String(id),
    dedupeKey: `room-player:${id}:${isValid ? "valid" : "excluded"}:${now}`,
  });
  return null;
};

export const substitutePlayerHandler = async (ctx: MutationCtx, args: SubstitutePlayerArgs) => {
  await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const outgoing = await ctx.db.get(args.outgoingPlayerId);
  const incoming = await ctx.db.get(args.incomingPlayerId);
  if (!outgoing) throw new ConvexError("Pemain lama tidak ditemukan.");
  if (!incoming) throw new ConvexError("Pemain pengganti tidak ditemukan.");

  const out = outgoing as {
    _id: unknown;
    isValid: boolean;
    teamName?: string;
    status: string;
    roomId?: string;
    assignedRole?: string;
  };
  const inc = incoming as {
    _id: unknown;
    isValid: boolean;
    teamName?: string;
    status: string;
    roomId?: string;
  };

  // Compute whether the outgoing's team has any Upcoming match
  // remaining + whether incoming's team is eliminated. Both are
  // derived from one bracketMatches query.
  let outgoingTeamHasUpcomingMatch = false;
  let incomingTeamEliminated = false;
  if (out.roomId && out.teamName) {
    // Look up the room by id (we have roomId on the player).
    const room = await ctx.db.get(out.roomId as never);
    const roomCode = (room as { roomCode?: string } | null)?.roomCode;
    if (roomCode) {
      const matches = await ctx.db
        .query("bracketMatches")
        .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
        .collect();
      outgoingTeamHasUpcomingMatch = matches.some((m) => {
        const mm = m as {
          status: string;
          teamAName?: string;
          teamBName?: string;
        };
        if (mm.status !== "Upcoming") return false;
        return mm.teamAName === out.teamName || mm.teamBName === out.teamName;
      });

      // Compute incomingTeamEliminated: incoming has a team_name AND
      // that team has zero Upcoming matches (= already done / lost).
      if (inc.teamName && inc.teamName.trim()) {
        const incTeam = inc.teamName.trim();
        const hasUpcoming = matches.some((m) => {
          const mm = m as {
            status: string;
            teamAName?: string;
            teamBName?: string;
          };
          if (mm.status !== "Upcoming") return false;
          return mm.teamAName === incTeam || mm.teamBName === incTeam;
        });
        incomingTeamEliminated = !hasUpcoming;
      }
    }
  } else if (!out.teamName) {
    // No team yet (e.g. pre-bracket admin actions): allow.
    outgoingTeamHasUpcomingMatch = true;
  }

  const check = canSubstitutePlayer({
    outgoing: {
      isValid: out.isValid,
      teamName: out.teamName,
      status: out.status,
      roomId: out.roomId as string | undefined,
    },
    incoming: {
      isValid: inc.isValid,
      teamName: inc.teamName,
      status: inc.status,
      roomId: inc.roomId as string | undefined,
    },
    outgoingStatus: args.outgoingStatus,
    outgoingTeamHasUpcomingMatch,
    incomingTeamEliminated,
  });
  if (!check.allowed) {
    throw new ConvexError(check.reason);
  }

  const now = Date.now();
  const targetTeamName = out.teamName as string;
  const inheritedRole = out.assignedRole;

  // Patch outgoing — flip status, clear team data so the substitution
  // is unambiguous (no Room Health "excluded-with-team" warning).
  await ctx.db.patch(args.outgoingPlayerId, {
    status: args.outgoingStatus,
    teamName: undefined,
    assignedRole: undefined,
    updatedAt: now,
  });

  // Patch incoming — Ready + inherit team + role.
  const incomingPatch: {
    status: string;
    teamName: string;
    updatedAt: number;
    assignedRole?: string;
  } = {
    status: "Ready",
    teamName: targetTeamName,
    updatedAt: now,
  };
  if (inheritedRole && inheritedRole.trim()) {
    incomingPatch.assignedRole = inheritedRole;
  }
  await ctx.db.patch(args.incomingPlayerId, incomingPatch);

  return null;
};
