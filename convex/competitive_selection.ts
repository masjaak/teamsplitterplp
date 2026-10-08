import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { requireAdminCapability } from "./admin_auth";
import { loadActiveTeamCatalog } from "./teams";
import { cleanText, uniqueWarnings } from "./competitiveSelectionModel";
import {
  planApplyCompetitiveTeamsToSplit,
  competitiveApplyPlanMatchesCurrent,
  competitiveGenerationRosterKey,
} from "./competitiveTeamApply";
import {
  buildCompetitiveTeamInputFromSavedSelection,
  generateBalancedCompetitiveTeams,
} from "./competitiveTeamGeneration";
import {
  getCompetitiveSelectionPatch,
  previewCompetitiveSelection,
} from "./competitiveSelectionPreview";
import {
  getSavedSelectionInsertPayload,
  mapSavedSelectionRowForDisplay,
} from "./competitiveSelectionStorage";

export * from "./competitiveSelectionModel";
export * from "./competitiveTeamApply";
export * from "./competitiveTeamGeneration";
export * from "./competitiveSelectionPreview";
export * from "./competitiveSelectionStorage";

export const previewByRoom = query({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
    topNPerRole: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "tournament_management");
    const room = args.roomId
      ? await ctx.db.get(args.roomId)
      : args.roomCode
        ? await ctx.db
            .query("rooms")
            .withIndex("by_roomCode", (q) => q.eq("roomCode", args.roomCode as string))
            .unique()
        : null;

    if (!room) throw new ConvexError("Room tidak ditemukan.");

    const rows = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();

    return previewCompetitiveSelection(rows, { topNPerRole: args.topNPerRole });
  },
});

async function getRoomByArgs(
  ctx: QueryCtx | MutationCtx,
  args: { roomCode?: string; roomId?: Id<"rooms"> },
) {
  const room = args.roomId
    ? await ctx.db.get(args.roomId)
    : args.roomCode
      ? await ctx.db
          .query("rooms")
          .withIndex("by_roomCode", (q) => q.eq("roomCode", args.roomCode as string))
          .unique()
      : null;
  if (!room) throw new ConvexError("Room tidak ditemukan.");
  return room;
}

function toSavedSelectionRow(row: Doc<"roomCompetitiveSelections">, player: Doc<"players"> | null) {
  return mapSavedSelectionRowForDisplay(row, player);
}

export const runSelectionByRoom = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
    topNPerRole: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const { session: admin } = await requireAdminCapability(
      ctx,
      args.adminToken,
      "tournament_management",
    );
    const room = await getRoomByArgs(ctx, args);
    const topNPerRole = Math.max(1, Math.floor(args.topNPerRole ?? 3));
    const players = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    const preview = previewCompetitiveSelection(players, { topNPerRole });
    const existing = await ctx.db
      .query("roomCompetitiveSelections")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    for (const row of existing) await ctx.db.delete(row._id);

    const now = Date.now();
    for (const row of preview) {
      await ctx.db.insert(
        "roomCompetitiveSelections",
        getSavedSelectionInsertPayload({
          roomId: room._id,
          roomCode: room.roomCode,
          row,
          topNPerRole,
          generatedByAdmin: admin.label ?? "Admin",
          generatedAt: now,
        }),
      );
    }
    return { rows: preview.length };
  },
});

export const getSavedSelectionByRoom = query({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "tournament_management");
    const room = await getRoomByArgs(ctx, args);
    const saved = await ctx.db
      .query("roomCompetitiveSelections")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    const rows = [];
    for (const row of saved) {
      rows.push(toSavedSelectionRow(row, await ctx.db.get(row.playerId)));
    }
    return rows.sort((a, b) => {
      const role = String(a.mainRole ?? "").localeCompare(String(b.mainRole ?? ""));
      if (role !== 0) return role;
      const aPos = typeof a.rankPositionInRole === "number" ? a.rankPositionInRole : 9999;
      const bPos = typeof b.rankPositionInRole === "number" ? b.rankPositionInRole : 9999;
      if (aPos !== bPos) return aPos - bPos;
      return a.playerId.localeCompare(b.playerId);
    });
  },
});

export const resetSelectionByRoom = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "tournament_management");
    const room = await getRoomByArgs(ctx, args);
    const saved = await ctx.db
      .query("roomCompetitiveSelections")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    for (const row of saved) await ctx.db.delete(row._id);
    return { deleted: saved.length };
  },
});

export const overridePlayerSelection = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
    playerId: v.id("players"),
    selectionStatus: v.union(
      v.literal("Selected"),
      v.literal("Waitlist"),
      v.literal("Needs Review"),
      v.literal("Eliminated"),
    ),
    overrideReason: v.optional(v.string()),
    resetOverride: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "tournament_management");
    const room = await getRoomByArgs(ctx, args);
    const saved = await ctx.db
      .query("roomCompetitiveSelections")
      .withIndex("by_roomId_playerId", (q) =>
        q.eq("roomId", room._id).eq("playerId", args.playerId),
      )
      .unique();
    if (!saved) throw new ConvexError("Hasil seleksi player belum tersimpan.");
    await ctx.db.patch(
      saved._id,
      getCompetitiveSelectionPatch({
        selectionStatus: args.selectionStatus,
        overrideReason: args.overrideReason,
        resetOverride: args.resetOverride,
        now: Date.now(),
      }),
    );
    return { id: saved._id };
  },
});

function toSavedCompetitiveTeamGeneration(row: Doc<"roomCompetitiveTeamGenerations">) {
  return {
    generationId: row.generationId,
    roomId: String(row.roomId),
    roomCode: row.roomCode,
    teamCount: row.teamCount,
    teamSize: row.teamSize,
    includeFlex: row.includeFlex,
    includeWaitlist: row.includeWaitlist,
    generatedAt: row.generatedAt,
    generatedByAdmin: row.generatedByAdmin,
    sourceSelectionGeneratedAt: row.sourceSelectionGeneratedAt ?? null,
    teams: row.teams.map((team) => ({
      teamName: team.teamName,
      teamIndex: team.teamIndex,
      totalScore: team.totalScore,
      averageScore: team.averageScore,
      scoreGapFromAverage: team.scoreGapFromAverage,
      roleCoverage: team.roleCoverage,
      players: team.players.map((player) => ({
        playerId: String(player.playerId),
        name: player.name,
        nickname: player.nickname,
        mainRole: player.mainRole,
        rank: player.rank,
        rankStars: player.rankStars,
        rankScore: player.rankScore,
        assignedCompetitiveRole: player.assignedCompetitiveRole,
        competitiveRole: player.competitiveRole ?? player.assignedCompetitiveRole,
        fallbackUsed: player.fallbackUsed === true,
        mainRoleSnapshot: player.mainRoleSnapshot ?? player.mainRole,
        secondaryRoleSnapshot: player.secondaryRoleSnapshot ?? null,
      })),
    })),
    warnings: row.warnings,
    averageScore: row.averageScore,
    scoreGap: row.scoreGap,
    isActive: row.isActive,
  };
}

export const generateBalancedTeamsByRoom = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
    teamCount: v.optional(v.number()),
    teamSize: v.optional(v.number()),
    includeFlex: v.optional(v.boolean()),
    includeWaitlist: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { session: admin } = await requireAdminCapability(
      ctx,
      args.adminToken,
      "tournament_management",
    );
    const room = await getRoomByArgs(ctx, args);
    const savedSelections = await ctx.db
      .query("roomCompetitiveSelections")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    const players = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();

    const source = buildCompetitiveTeamInputFromSavedSelection({
      roomId: String(room._id),
      savedSelections: savedSelections.map((row) => ({
        playerId: String(row.playerId),
        selectionStatus: row.selectionStatus,
        roleUsed: row.roleUsed ?? null,
        fallbackUsed: row.fallbackUsed ?? false,
        mainRoleSnapshot: row.mainRoleSnapshot ?? null,
        secondaryRoleSnapshot: row.secondaryRoleSnapshot ?? null,
        rankScore: row.rankScore ?? null,
        generatedAt: row.generatedAt,
      })),
      players: players.map((player) => ({
        _id: String(player._id),
        name: player.name,
        nickname: player.nickname,
        mainRole: player.mainRole,
        secondaryRole: player.secondaryRole,
        rank: player.rank,
        rankStars: player.rankStars,
        status: player.status,
        isValid: player.isValid,
        createdAt: player.createdAt,
        roomId: String(player.roomId ?? ""),
      })),
    });
    const generated = generateBalancedCompetitiveTeams(source.players, {
      teamCount: args.teamCount,
      teamSize: args.teamSize ?? 5,
      includeFlex: args.includeFlex !== false,
      includeWaitlist: args.includeWaitlist === true,
      catalog: await loadActiveTeamCatalog(ctx),
    });
    const warnings = uniqueWarnings([
      ...source.warnings,
      ...generated.warnings,
      ...(args.includeWaitlist === true
        ? ["Waitlist belum dipakai di C3; hanya Selected yang digenerate."]
        : []),
    ]);

    const activeRows = await ctx.db
      .query("roomCompetitiveTeamGenerations")
      .withIndex("by_roomId_active", (q) => q.eq("roomId", room._id).eq("isActive", true))
      .collect();
    const latestActive = activeRows.sort((a, b) => b.generatedAt - a.generatedAt)[0] ?? null;
    const requestedTeamSize = Math.max(1, Math.floor(args.teamSize ?? 5));
    if (
      latestActive &&
      latestActive.teamSize === requestedTeamSize &&
      latestActive.includeFlex === (args.includeFlex !== false) &&
      latestActive.includeWaitlist === (args.includeWaitlist === true) &&
      competitiveGenerationRosterKey(
        latestActive.teams.map((team) => ({
          teamName: team.teamName,
          players: team.players.map((player) => ({
            playerId: String(player.playerId),
            assignedCompetitiveRole: player.assignedCompetitiveRole,
          })),
        })),
      ) === competitiveGenerationRosterKey(generated.teams)
    ) {
      return toSavedCompetitiveTeamGeneration(latestActive);
    }
    const now = Date.now();
    for (const row of activeRows) {
      await ctx.db.patch(row._id, {
        isActive: false,
        resetAt: now,
        resetByAdmin: admin.label ?? "Admin",
      });
    }

    const generationId = `${String(room._id)}:${now}`;
    const id = await ctx.db.insert("roomCompetitiveTeamGenerations", {
      roomId: room._id,
      roomCode: room.roomCode,
      generationId,
      teamCount: generated.teams.length,
      teamSize: requestedTeamSize,
      includeFlex: args.includeFlex !== false,
      includeWaitlist: args.includeWaitlist === true,
      generatedAt: now,
      generatedByAdmin: admin.label ?? "Admin",
      sourceSelectionGeneratedAt: source.sourceSelectionGeneratedAt,
      teams: generated.teams.map((team) => ({
        ...team,
        players: team.players.map((player) => ({
          ...player,
          playerId: player.playerId as Id<"players">,
          mainRoleSnapshot: player.mainRoleSnapshot ?? undefined,
          secondaryRoleSnapshot: player.secondaryRoleSnapshot ?? undefined,
        })),
      })),
      warnings,
      averageScore: generated.averageScore,
      scoreGap: generated.scoreGap,
      isActive: true,
    });

    await ctx.db.insert("auditLogs", {
      roomId: room._id,
      actorLabel: admin.label ?? "Admin",
      action: "competitive_team_generation_reconciled",
      targetType: "roomCompetitiveTeamGeneration",
      targetId: String(id),
      targetLabel: room.roomCode,
      before: JSON.stringify({
        generationId: latestActive?.generationId ?? null,
        teamCount: latestActive?.teams.length ?? 0,
        assignedPlayerCount:
          latestActive?.teams.reduce((sum, team) => sum + team.players.length, 0) ?? 0,
      }),
      after: JSON.stringify({
        generationId,
        teamCount: generated.teams.length,
        assignedPlayerCount: generated.teams.reduce((sum, team) => sum + team.players.length, 0),
      }),
      createdAt: now,
    });

    const row = await ctx.db.get(id);
    if (!row) throw new ConvexError("Gagal menyimpan team kompetitif.");
    return toSavedCompetitiveTeamGeneration(row);
  },
});

export const getBalancedTeamsByRoom = query({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "tournament_management");
    const room = await getRoomByArgs(ctx, args);
    const activeRows = await ctx.db
      .query("roomCompetitiveTeamGenerations")
      .withIndex("by_roomId_active", (q) => q.eq("roomId", room._id).eq("isActive", true))
      .collect();
    const latest = activeRows.sort((a, b) => b.generatedAt - a.generatedAt)[0] ?? null;
    return latest ? toSavedCompetitiveTeamGeneration(latest) : null;
  },
});

export const getApplyPreviewByRoom = query({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "tournament_management");
    const room = await getRoomByArgs(ctx, args);
    const activeRows = await ctx.db
      .query("roomCompetitiveTeamGenerations")
      .withIndex("by_roomId_active", (q) => q.eq("roomId", room._id).eq("isActive", true))
      .collect();
    const latest = activeRows.sort((a, b) => b.generatedAt - a.generatedAt)[0] ?? null;
    const players = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    const existingAssignments = players.filter(
      (player) => cleanText(player.teamName) || cleanText(player.assignedRole),
    ).length;

    if (!latest) {
      return {
        hasActiveGeneration: false,
        existingAssignments,
        appliedPlayerCount: 0,
        teamCount: 0,
        warnings: [] as string[],
      };
    }

    const plan = planApplyCompetitiveTeamsToSplit({
      roomId: String(room._id),
      generation: {
        teams: latest.teams.map((team) => ({
          teamName: team.teamName,
          players: team.players.map((player) => ({
            playerId: String(player.playerId),
            assignedCompetitiveRole: player.assignedCompetitiveRole,
            mainRole: player.mainRole,
          })),
        })),
      },
      roomPlayers: players.map((player) => ({
        _id: String(player._id),
        roomId: String(player.roomId ?? ""),
        teamName: player.teamName,
        assignedRole: player.assignedRole,
        status: player.status,
      })),
    });

    return {
      hasActiveGeneration: true,
      existingAssignments,
      appliedPlayerCount: plan.assignments.length,
      teamCount: plan.teamCount,
      warnings: plan.warnings,
    };
  },
});

export const applyBalancedTeamsToSplit = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
    confirmReplaceExisting: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const { session: admin } = await requireAdminCapability(
      ctx,
      args.adminToken,
      "tournament_management",
    );
    const room = await getRoomByArgs(ctx, args);
    const activeRows = await ctx.db
      .query("roomCompetitiveTeamGenerations")
      .withIndex("by_roomId_active", (q) => q.eq("roomId", room._id).eq("isActive", true))
      .collect();
    const latest = activeRows.sort((a, b) => b.generatedAt - a.generatedAt)[0] ?? null;
    const players = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
      .collect();
    const plan = planApplyCompetitiveTeamsToSplit({
      roomId: String(room._id),
      generation: latest
        ? {
            teams: latest.teams.map((team) => ({
              teamName: team.teamName,
              players: team.players.map((player) => ({
                playerId: String(player.playerId),
                assignedCompetitiveRole: player.assignedCompetitiveRole,
                mainRole: player.mainRole,
              })),
            })),
          }
        : null,
      roomPlayers: players.map((player) => ({
        _id: String(player._id),
        roomId: String(player.roomId ?? ""),
        teamName: player.teamName,
        assignedRole: player.assignedRole,
        status: player.status,
      })),
    });

    if (competitiveApplyPlanMatchesCurrent(plan, players)) {
      return {
        appliedPlayerCount: plan.assignments.length,
        clearedPreviousAssignmentCount: 0,
        teamCount: plan.teamCount,
        warnings: plan.warnings,
        changed: false,
      };
    }

    if (plan.clearedPreviousAssignmentCount > 0 && args.confirmReplaceExisting !== true) {
      throw new ConvexError("Konfirmasi diperlukan untuk mengganti Hasil Split Team utama.");
    }

    const now = Date.now();
    for (const playerId of plan.clearPlayerIds) {
      await ctx.db.patch(playerId as Id<"players">, {
        teamName: undefined,
        assignedRole: undefined,
      });
    }
    for (const assignment of plan.assignments) {
      await ctx.db.patch(assignment.playerId as Id<"players">, {
        teamName: assignment.teamName,
        assignedRole: assignment.assignedRole,
      });
    }

    await ctx.db.insert("auditLogs", {
      roomId: room._id,
      actorLabel: admin.label ?? "Admin",
      action: "competitive_team_generation_applied",
      targetType: "roomCompetitiveTeamGeneration",
      targetId: latest?.generationId,
      targetLabel: room.roomCode,
      before: JSON.stringify({ assignedPlayerCount: plan.clearedPreviousAssignmentCount }),
      after: JSON.stringify({
        assignedPlayerCount: plan.assignments.length,
        teamCount: plan.teamCount,
      }),
      createdAt: now,
    });

    return {
      appliedPlayerCount: plan.assignments.length,
      clearedPreviousAssignmentCount: plan.clearedPreviousAssignmentCount,
      teamCount: plan.teamCount,
      warnings: plan.warnings,
      appliedAt: now,
      changed: true,
    };
  },
});

export const resetBalancedTeamsByRoom = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.optional(v.string()),
    roomId: v.optional(v.id("rooms")),
  },
  handler: async (ctx, args) => {
    const { session: admin } = await requireAdminCapability(
      ctx,
      args.adminToken,
      "tournament_management",
    );
    const room = await getRoomByArgs(ctx, args);
    const activeRows = await ctx.db
      .query("roomCompetitiveTeamGenerations")
      .withIndex("by_roomId_active", (q) => q.eq("roomId", room._id).eq("isActive", true))
      .collect();
    const now = Date.now();
    for (const row of activeRows) {
      await ctx.db.patch(row._id, {
        isActive: false,
        resetAt: now,
        resetByAdmin: admin.label ?? "Admin",
      });
    }
    return { reset: activeRows.length };
  },
});
