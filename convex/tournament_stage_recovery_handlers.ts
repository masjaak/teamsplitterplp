import { ConvexError, type ObjectType } from "convex/values";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import {
  canonicalActor,
  getTournament,
  listParticipants,
  listStageMatches,
  listStages,
  parseConfig,
  writeAudit,
} from "./tournament_api_db";
import {
  assertTeamRosterRevision,
  resolveTeamReadiness,
  startReadiness,
} from "./tournament_lifecycle_helpers";
import { healthCheckArgs, repairStageArgs } from "./tournament_stage_recovery_args";

type HealthCheckArgs = ObjectType<typeof healthCheckArgs>;
type RepairStageArgs = ObjectType<typeof repairStageArgs>;

export async function healthCheckHandler(ctx: QueryCtx, args: HealthCheckArgs) {
  await requireAdminCapability(ctx, args.adminToken, "tournament_management");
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
            error instanceof Error ? error.message : "Roster team berubah setelah bracket dibuat.",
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
    const stageMatches = allMatches.filter((match: any) => match.stageId === stage._id);
    if (stage.order > 1 && stage.status === "ready") {
      const previous = stages.find((candidate: any) => candidate.order === stage.order - 1);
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
      (stage: any) =>
        stage.order === 1 && ["ready", "published", "active", "completed"].includes(stage.status),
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
}

export async function repairStageHandler(ctx: MutationCtx, args: RepairStageArgs) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const tournament = await getTournament(ctx, args.tournamentId);
  const stage = await ctx.db.get(args.stageId);
  if (!stage || stage.tournamentId !== tournament._id) {
    throw new ConvexError("Stage tidak ditemukan.");
  }
  if (stage.order <= 1) {
    throw new ConvexError("Hanya stage lanjutan yang dapat direpair.");
  }
  const previous = (await listStages(ctx, tournament._id)).find(
    (candidate: any) => candidate.order === stage.order - 1,
  );
  const stageMatches = await listStageMatches(ctx, stage._id);
  const completedMatches = stageMatches.filter((match: any) => match.status === "finished");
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
    scheduledMatchCount: stageMatches.filter((match: any) => match.scheduledAt !== undefined)
      .length,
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
}
