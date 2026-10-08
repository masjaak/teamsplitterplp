import { ConvexError, v } from "convex/values";
import { startStageArgs, transitionArgs } from "./tournament_lifecycle_args";
import { startStageHandler, transitionHandler } from "./tournament_lifecycle_handlers";
import {
  assertTeamRosterRevision,
  resolveTeamReadiness,
  startReadiness,
} from "./tournament_lifecycle_helpers";

import { createArgs, syncParticipantsArgs } from "./tournament_registration_args";
import { createHandler, syncParticipantsHandler } from "./tournament_registration_handlers";
import { generateTeamsArgs } from "./tournament_team_generation_args";
import { generateTeamsHandler } from "./tournament_team_generation_handler";

import {
  correctMatchResultArgs,
  setTournamentMatchScheduleArgs,
  updateMatchResultArgs,
} from "./tournament_match_args";
import {
  correctMatchResultHandler,
  setTournamentMatchScheduleHandler,
  updateMatchResultHandler,
} from "./tournament_match_handlers";
import {
  confirmAdvancementArgs,
  previewAdvancementArgs,
  publishStageArgs,
} from "./tournament_stage_args";
import {
  confirmAdvancementHandler,
  previewAdvancementHandler,
  publishStageHandler,
} from "./tournament_stage_handlers";

import {
  canonicalActor,
  getTournament,
  listParticipants,
  listStageMatches,
  listStages,
  parseConfig,
  writeAudit,
} from "./tournament_api_db";
import { mutation, query } from "./_generated/server";
import { requireAdmin, requireAdminCapability, requireAdminAnyCapability } from "./admin_auth";
import { deletePermanentArgs, previewPermanentDeleteArgs } from "./tournament_delete_args";
import {
  deletePermanentHandler,
  previewPermanentDeleteHandler,
} from "./tournament_delete_handlers";
import { repairFutureArchivedRoomArgs, updateSettingsArgs } from "./tournament_room_admin_args";
import {
  repairFutureArchivedRoomHandler,
  updateSettingsHandler,
} from "./tournament_room_admin_handlers";
import {
  repairParticipantIdentitiesArgs,
  teamNameRegenerationArgs,
} from "./tournament_identity_admin_args";
import {
  previewTeamNameRegenerationHandler,
  regenerateTeamNamesHandler,
  repairParticipantIdentitiesHandler,
} from "./tournament_identity_admin_handlers";
import { adminQueryArgs, adminTournamentQueryArgs } from "./tournament_admin_query_args";
import {
  dashboardSummaryHandler,
  getAdminTournamentHandler,
  listAdminTournamentsHandler,
  roomOptionsHandler,
} from "./tournament_admin_query_handlers";
import {
  getPublicArgs,
  getPublishedBracketArgs,
  getPublishedBracketForRoomArgs,
  listTournamentBracketsForRoomArgs,
} from "./tournament_public_query_args";
import {
  getPublicTournamentHandler,
  getPublishedBracketForRoomHandler,
  getPublishedBracketHandler,
  listTournamentBracketsForRoomHandler,
} from "./tournament_public_query_handlers";
import {
  applyStageArgs,
  previewStageArgs,
  saveFormatArgs,
  updateGroupAssignmentsArgs,
} from "./tournament_stage_management_args";
import {
  applyStageHandler,
  previewStageHandler,
  saveFormatHandler,
  updateGroupAssignmentsHandler,
} from "./tournament_stage_management_handlers";

export const list = query({
  args: adminQueryArgs,
  handler: listAdminTournamentsHandler,
});

export const dashboardSummary = query({
  args: adminQueryArgs,
  handler: dashboardSummaryHandler,
});

export const roomOptions = query({
  args: adminQueryArgs,
  handler: roomOptionsHandler,
});

export const getAdmin = query({
  args: adminTournamentQueryArgs,
  handler: getAdminTournamentHandler,
});

export const getRuntimeCapabilities = query({
  args: {},
  handler: async () => {
    return {
      tournamentBackendAvailable: true,
      contractVersion: 1,
      supportedParticipantModes: ["individual", "team"],
      supportedStageTypes: ["round_robin", "single_elimination", "double_elimination"],
      supportedFormatPresets: [
        "single_elimination",
        "double_elimination",
        "round_robin",
        "round_robin_to_single",
        "round_robin_to_double",
        "group_to_single",
        "group_to_double",
        "custom",
      ],
    };
  },
});

export const previewPermanentDelete = query({
  args: previewPermanentDeleteArgs,
  handler: previewPermanentDeleteHandler,
});

export const deletePermanent = mutation({
  args: deletePermanentArgs,
  handler: deletePermanentHandler,
});

export const updateSettings = mutation({
  args: updateSettingsArgs,
  handler: updateSettingsHandler,
});

export const repairFutureArchivedRoom = mutation({
  args: repairFutureArchivedRoomArgs,
  handler: repairFutureArchivedRoomHandler,
});

export const previewTeamNameRegeneration = query({
  args: teamNameRegenerationArgs,
  handler: previewTeamNameRegenerationHandler,
});

export const regenerateTeamNames = mutation({
  args: teamNameRegenerationArgs,
  handler: regenerateTeamNamesHandler,
});

export const repairParticipantIdentities = mutation({
  args: repairParticipantIdentitiesArgs,
  handler: repairParticipantIdentitiesHandler,
});

export const getPublic = query({
  args: getPublicArgs,
  handler: getPublicTournamentHandler,
});

export const create = mutation({
  args: createArgs,
  handler: createHandler,
});

export const syncParticipants = mutation({
  args: syncParticipantsArgs,
  handler: syncParticipantsHandler,
});

export const generateTeams = mutation({
  args: generateTeamsArgs,
  handler: generateTeamsHandler,
});

export const saveFormat = mutation({
  args: saveFormatArgs,
  handler: saveFormatHandler,
});

export const previewStage = query({
  args: previewStageArgs,
  handler: previewStageHandler,
});

export const updateGroupAssignments = mutation({
  args: updateGroupAssignmentsArgs,
  handler: updateGroupAssignmentsHandler,
});

export const applyStage = mutation({
  args: applyStageArgs,
  handler: applyStageHandler,
});

export const transition = mutation({
  args: transitionArgs,
  handler: transitionHandler,
});

export const startStage = mutation({
  args: startStageArgs,
  handler: startStageHandler,
});

export const updateMatchResult = mutation({
  args: updateMatchResultArgs,
  handler: updateMatchResultHandler,
});

export const setTournamentMatchSchedule = mutation({
  args: setTournamentMatchScheduleArgs,
  handler: setTournamentMatchScheduleHandler,
});

export const correctMatchResult = mutation({
  args: correctMatchResultArgs,
  handler: correctMatchResultHandler,
});

export const previewAdvancement = query({
  args: previewAdvancementArgs,
  handler: previewAdvancementHandler,
});

export const confirmAdvancement = mutation({
  args: confirmAdvancementArgs,
  handler: confirmAdvancementHandler,
});

export const publishStage = mutation({
  args: publishStageArgs,
  handler: publishStageHandler,
});

export const getPublishedBracket = query({
  args: getPublishedBracketArgs,
  handler: getPublishedBracketHandler,
});

export const getPublishedBracketForRoom = query({
  args: getPublishedBracketForRoomArgs,
  handler: getPublishedBracketForRoomHandler,
});

export const listTournamentBracketsForRoom = query({
  args: listTournamentBracketsForRoomArgs,
  handler: listTournamentBracketsForRoomHandler,
});

export const healthCheck = query({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const tournament = await getTournament(ctx, args.tournamentId);
    if (!tournament) throw new ConvexError("Tournament tidak ditemukan.");
    const stages = await listStages(ctx, tournament._id);
    const participants = await listParticipants(ctx, tournament._id);
    const allMatches = await ctx.db
      .query("tournamentMatches")
      .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id))
      .collect();
    const issues: Array<{
      severity: "critical" | "warning";
      message: string;
      stage?: string;
      action: string;
    }> = [];
    const room = await ctx.db.get(tournament.roomId);
    if (!room) throw new ConvexError("Room tournament tidak ditemukan.");
    const readiness = startReadiness(tournament, room, stages, participants, allMatches);
    const rosterReadiness = await resolveTeamReadiness(ctx, tournament, participants);
    if (rosterReadiness) {
      for (const message of rosterReadiness.blockers) {
        issues.push({
          severity: "critical",
          message,
          stage: stages[0]?.name,
          action: "Periksa Team Setup sebelum membuat atau menjalankan bracket.",
        });
      }
      if (stages[0]?.teamRosterFingerprint !== undefined) {
        try {
          assertTeamRosterRevision(stages[0], rosterReadiness);
        } catch (error) {
          issues.push({
            severity: "critical",
            message:
              error instanceof Error
                ? error.message
                : "Roster team berubah setelah bracket dibuat.",
            stage: stages[0]?.name,
            action: "Review roster lalu generate bracket ulang.",
          });
        }
      }
    }
    if (tournament.status === "ready") {
      for (const message of readiness.blockers) {
        issues.push({
          severity: "critical",
          message,
          stage: stages[0]?.name,
          action: "Periksa readiness tournament sebelum memulai.",
        });
      }
      for (const message of readiness.warnings) {
        issues.push({
          severity: "warning",
          message,
          action: "Konfirmasi saat memulai tournament.",
        });
      }
    }

    for (const stage of stages) {
      const stageMatches = allMatches.filter((m: any) => m.stageId === stage._id);
      if (stage.order > 1 && stage.status === "ready") {
        const previous = stages.find((s: any) => s.order === stage.order - 1);
        if (!previous || previous.status !== "completed") {
          issues.push({
            severity: "critical",
            message:
              "Stage ini sudah digenerate tetapi stage sebelumnya belum selesai. Kualifikasi belum tersedia.",
            stage: stage.name,
            action: "Periksa stage sebelumnya dan selesaikan pertandingan yang berjalan.",
          });
        }
      }
      if (stage.order > 1 && stage.participantIds && stageMatches.length > 0) {
        if (stageMatches.length > stage.participantIds.length * 2) {
          issues.push({
            severity: "critical",
            message: `Jumlah match (${stageMatches.length}) tidak sesuai dengan participant count (${stage.participantIds.length}). Indikasi premature generation.`,
            stage: stage.name,
            action: "Lakukan repair stage dan generate ulang setelah kualifikasi tersedia.",
          });
        }
      }
    }

    if (tournament.status === "draft" && stages.length > 0) {
      const firstGenerated = stages.find(
        (s: any) =>
          s.order === 1 && ["ready", "published", "active", "completed"].includes(s.status),
      );
      if (firstGenerated && firstGenerated.status === "ready") {
        issues.push({
          severity: "warning",
          message:
            "Stage pertama sudah siap tetapi tournament masih draft. Publikasikan stage untuk melanjutkan.",
          stage: firstGenerated.name,
          action: "Buka Format & Bracket dan publikasikan stage.",
        });
      }
    }

    if (issues.length === 0) {
      issues.push({
        severity: "warning",
        message: "Tidak ada critical blocker yang terdeteksi.",
        action: "",
      });
    }

    return {
      tournament: tournament._id,
      status: tournament.status,
      startReadiness: readiness,
      issues,
    };
  },
});

export const repairStage = mutation({
  args: {
    adminToken: v.string(),
    tournamentId: v.id("tournaments"),
    stageId: v.id("tournamentStages"),
    dryRun: v.boolean(),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const tournament = await getTournament(ctx, args.tournamentId);
    const stage = await ctx.db.get(args.stageId);
    if (!stage || stage.tournamentId !== tournament._id) {
      throw new ConvexError("Stage tidak ditemukan.");
    }
    if (stage.order <= 1) {
      throw new ConvexError("Hanya stage lanjutan yang dapat direpair.");
    }
    const previous = (await listStages(ctx, tournament._id)).find(
      (s: any) => s.order === stage.order - 1,
    );
    const stageMatches = await listStageMatches(ctx, stage._id);
    const completedMatches = stageMatches.filter((m: any) => m.status === "finished");
    const config = parseConfig(stage.config);

    const report = {
      tournamentId: tournament._id,
      stageId: stage._id,
      stageOrder: stage.order,
      stageName: stage.name,
      stageStatus: stage.status,
      previousStageCompleted: previous?.status === "completed",
      participantIds: stage.participantIds?.length ?? 0,
      matchCount: stageMatches.length,
      completedMatchCount: completedMatches.length,
      scheduledMatchCount: stageMatches.filter((m: any) => m.scheduledAt !== undefined).length,
      configuredQualifierCount: config.advancement?.topN ?? 0,
      repairAction: "none" as string,
    };

    if (completedMatches.length > 0) {
      report.repairAction = "blocked";
      if (args.dryRun) return { dryRun: true, ...report };
      throw new ConvexError(
        "Stage memiliki hasil pertandingan yang sudah selesai. Repair otomatis tidak aman.",
      );
    }

    const premature =
      !previous || previous.status !== "completed" || stage.participantIds?.length === 0;
    if (!premature && stageMatches.length > 0) {
      const expectedMaxMatches =
        (stage.participantIds?.length ?? 0) > 0
          ? (stage.participantIds?.length ?? 0) - 1
          : Number.MAX_SAFE_INTEGER;
      if (stageMatches.length <= expectedMaxMatches) {
        report.repairAction = "skipped";
        if (args.dryRun) return { dryRun: true, ...report };
        return { dryRun: false, ...report, repaired: false };
      }
    }

    report.repairAction = "repair";
    if (args.dryRun) return { dryRun: true, ...report };

    const now = Date.now();
    for (const match of stageMatches) {
      await ctx.db.delete(match._id);
    }
    await ctx.db.patch(stage._id, {
      participantIds: undefined,
      status: "configured",
      appliedRevision: undefined,
      previewToken: undefined,
      updatedAt: now,
    });
    const actor = await canonicalActor(ctx, session);
    await writeAudit(ctx, {
      roomId: tournament.roomId,
      tournamentId: tournament._id,
      actor,
      action: "tournament.stage.repair",
      after: JSON.stringify({
        stage: stage.order,
        removedMatches: stageMatches.length,
        reason: "premature_generation",
      }),
    });
    return { dryRun: false, ...report, repaired: true };
  },
});
