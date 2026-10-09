import { ConvexError } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { ACTIVE_TEAM_EXCLUDED_STATUSES } from "./active_team_guard";
import { canMovePlayer } from "./move_player_guard";
import {
  canAssignRoomPlayerToTeamSlot,
  canMoveRoomPlayerToReserve,
  isCoreTeamSlotRole,
  targetTeamExistsForSlotAssignment,
} from "./team_slot_assignment";
import { deriveRosterLockState, checkRosterOperation } from "../src/lib/roster-lock-state";
import { requireAdmin, requireAdminCapability } from "./admin_auth";
import type {
  AssignRoomPlayerToTeamSlotArgs,
  AssignTeamsToPlayersArgs,
  ClearTeamAssignmentsForRoomArgs,
  MovePlayerToTeamArgs,
  MoveRoomPlayerToReserveArgs,
} from "./playersHandlerTypes";

export const assignTeamsToPlayersHandler = async (
  ctx: MutationCtx,
  { adminToken, roomCode, assignments }: AssignTeamsToPlayersArgs,
) => {
  await requireAdminCapability(ctx, adminToken, "tournament_management");
  const room = await ctx.db
    .query("rooms")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
    .unique();
  if (!room) throw new ConvexError("Room tidak ditemukan.");

  // Phase 7 — roster lock guard. Reject split if bracket has
  // already started or is finished. Pure helper consults a
  // discriminated-union state machine (`roster-lock-state.ts`)
  // shared with the admin UI so we can never disagree.
  const bracket = await ctx.db
    .query("brackets")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
    .first();
  const lockState = deriveRosterLockState({
    roomStatus: room.status,
    bracketStatus: bracket?.status ?? null,
  });
  const rejection = checkRosterOperation(lockState, "split");
  if (rejection) throw new ConvexError(rejection);

  const now = Date.now();
  let assigned = 0;
  for (const a of assignments) {
    const p = await ctx.db.get(a.playerId);
    if (!p) continue;
    const player = p as { roomId?: string };
    if (player.roomId !== room._id) continue;
    const teamName = a.teamName.trim();
    if (!teamName) continue;
    const patch: {
      teamName: string;
      updatedAt: number;
      assignedRole?: string;
    } = { teamName, updatedAt: now };
    const role = a.assignedRole?.trim();
    if (role) patch.assignedRole = role;
    await ctx.db.patch(a.playerId, patch);
    assigned += 1;
  }
  return { assigned };
};

export const clearTeamAssignmentsForRoomHandler = async (
  ctx: MutationCtx,
  { adminToken, roomCode }: ClearTeamAssignmentsForRoomArgs,
) => {
  await requireAdminCapability(ctx, adminToken, "tournament_management");
  const room = await ctx.db
    .query("rooms")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
    .unique();
  if (!room) throw new ConvexError("Room tidak ditemukan.");

  // Phase 7 — roster lock guard. Reject reset if bracket is
  // active/finished or room is archived.
  const bracket = await ctx.db
    .query("brackets")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
    .first();
  const lockState = deriveRosterLockState({
    roomStatus: room.status,
    bracketStatus: bracket?.status ?? null,
  });
  const rejection = checkRosterOperation(lockState, "reset");
  if (rejection) throw new ConvexError(rejection);

  const players = await ctx.db
    .query("players")
    .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
    .collect();
  const now = Date.now();
  let cleared = 0;
  for (const p of players) {
    const player = p as { teamName?: string; assignedRole?: string };
    if (player.teamName || player.assignedRole) {
      await ctx.db.patch(p._id, {
        teamName: undefined,
        assignedRole: undefined,
        updatedAt: now,
      });
      cleared += 1;
    }
  }
  return { cleared };
};

export const movePlayerToTeamHandler = async (
  ctx: MutationCtx,
  { adminToken, playerId, targetTeamName, assignedRole }: MovePlayerToTeamArgs,
) => {
  await requireAdmin(ctx, adminToken);
  const player = await ctx.db.get(playerId);
  if (!player) throw new ConvexError("Player tidak ditemukan.");
  const p = player as {
    _id: unknown;
    isValid: boolean;
    teamName?: string;
    status: string;
    roomId?: string;
  };
  if (!p.roomId) {
    throw new ConvexError("Player tidak punya room.");
  }
  const room = await ctx.db.get(p.roomId as never);
  const roomCode = (room as { roomCode?: string } | null)?.roomCode;
  if (!roomCode) {
    throw new ConvexError("Room tidak ditemukan.");
  }
  const target = targetTeamName.trim();

  // Compute target team active count (excludes the moving player).
  const teammates = await ctx.db
    .query("players")
    .withIndex("by_roomId", (q: any) => q.eq("roomId", p.roomId))
    .collect();
  const targetTeamActiveCount = teammates.filter((m) => {
    const mm = m as {
      _id: unknown;
      teamName?: string;
      status?: string;
      isValid?: boolean;
    };
    if (mm._id === playerId) return false;
    if (mm.isValid === false) return false;
    if ((mm.teamName ?? "").trim() !== target) return false;
    if (ACTIVE_TEAM_EXCLUDED_STATUSES.has(mm.status ?? "")) return false;
    return true;
  }).length;

  // Compute "does target team have a Finished match?"
  const matches = await ctx.db
    .query("bracketMatches")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode))
    .collect();
  const targetTeamHasFinishedMatch = matches.some((m) => {
    const mm = m as {
      status: string;
      teamAName?: string;
      teamBName?: string;
    };
    if (mm.status !== "Finished") return false;
    return mm.teamAName === target || mm.teamBName === target;
  });

  const check = canMovePlayer({
    player: {
      isValid: p.isValid,
      teamName: p.teamName,
      status: p.status,
    },
    targetTeamName: target,
    targetTeamActiveCount,
    targetTeamHasFinishedMatch,
  });
  if (!check.allowed) {
    throw new ConvexError(check.reason);
  }

  const now = Date.now();
  const patch: {
    teamName: string;
    updatedAt: number;
    assignedRole?: string;
  } = { teamName: target, updatedAt: now };
  const role = assignedRole?.trim();
  if (role) patch.assignedRole = role;
  await ctx.db.patch(playerId, patch);
  return null;
};

export const assignRoomPlayerToTeamSlotHandler = async (
  ctx: MutationCtx,
  {
    adminToken,
    roomId,
    playerId,
    teamName,
    assignedRole,
    knownTeamNames,
  }: AssignRoomPlayerToTeamSlotArgs,
) => {
  await requireAdminCapability(ctx, adminToken, "tournament_management");
  const room = await ctx.db.get(roomId);
  if (!room) throw new ConvexError("Room tidak ditemukan.");

  const player = await ctx.db.get(playerId);
  if (!player) throw new ConvexError("Player tidak ditemukan.");
  const p = player as {
    roomId?: unknown;
    isValid: boolean;
    status?: string;
    teamName?: string;
    assignedRole?: string;
    nickname?: string;
  };
  if (p.roomId !== roomId) {
    throw new ConvexError("Player tidak ada di roster room ini.");
  }

  const targetTeamName = teamName.trim();
  const targetRole = assignedRole.trim();
  const roomPlayers = await ctx.db
    .query("players")
    .withIndex("by_roomId", (q) => q.eq("roomId", roomId))
    .collect();
  const targetTeamExists = targetTeamExistsForSlotAssignment({
    targetTeamName,
    playerTeamNames: roomPlayers.map((row) => (row.teamName ?? "").trim()),
    knownTeamNames,
  });
  const occupiedByOtherPlayer = roomPlayers.some((row) => {
    const other = row as {
      _id: unknown;
      teamName?: string;
      assignedRole?: string;
      isValid?: boolean;
    };
    if (other._id === playerId) return false;
    if (other.isValid === false) return false;
    return (
      (other.teamName ?? "").trim() === targetTeamName &&
      (other.assignedRole ?? "").trim() === targetRole
    );
  });

  const check = canAssignRoomPlayerToTeamSlot({
    player: {
      isValid: p.isValid,
      status: p.status,
      teamName: p.teamName,
      assignedRole: p.assignedRole,
    },
    targetTeamName,
    targetRole,
    targetTeamExists,
    occupiedByOtherPlayer,
  });
  if (!check.allowed) throw new ConvexError(check.reason);
  if (!isCoreTeamSlotRole(targetRole)) {
    throw new ConvexError("Role slot tidak valid.");
  }

  const now = Date.now();
  await ctx.db.patch(playerId, {
    teamName: targetTeamName,
    assignedRole: targetRole,
    updatedAt: now,
  });
  await ctx.db.insert("auditLogs", {
    roomId,
    action: "room_player.slot_assigned",
    actorLabel: "Admin",
    targetType: "player",
    targetId: String(playerId),
    targetLabel: `${p.nickname ?? "Player"} → ${targetTeamName} (${targetRole})`,
    after: `${targetTeamName}:${targetRole}`,
    createdAt: now,
  });
  return { assigned: true };
};

export const moveRoomPlayerToReserveHandler = async (
  ctx: MutationCtx,
  { adminToken, roomId, playerId }: MoveRoomPlayerToReserveArgs,
) => {
  await requireAdminCapability(ctx, adminToken, "tournament_management");
  const room = await ctx.db.get(roomId);
  if (!room) throw new ConvexError("Room tidak ditemukan.");

  const player = await ctx.db.get(playerId);
  if (!player) throw new ConvexError("Player tidak ditemukan.");
  const p = player as {
    roomId?: unknown;
    isValid: boolean;
    teamName?: string;
    assignedRole?: string;
    nickname?: string;
  };
  if (p.roomId !== roomId) {
    throw new ConvexError("Player tidak ada di roster room ini.");
  }

  const check = canMoveRoomPlayerToReserve({
    player: {
      isValid: p.isValid,
      teamName: p.teamName,
      assignedRole: p.assignedRole,
    },
  });
  if (!check.allowed) throw new ConvexError(check.reason);

  const now = Date.now();
  await ctx.db.patch(playerId, {
    status: "Cadangan",
    teamName: undefined,
    assignedRole: undefined,
    updatedAt: now,
  });
  await ctx.db.insert("auditLogs", {
    roomId,
    action: "room_player.moved_to_reserve",
    actorLabel: "Admin",
    targetType: "player",
    targetId: String(playerId),
    targetLabel: p.nickname ?? "Player",
    before: `${p.teamName ?? ""}:${p.assignedRole ?? ""}`,
    after: "Cadangan",
    createdAt: now,
  });
  return { moved: true };
};
