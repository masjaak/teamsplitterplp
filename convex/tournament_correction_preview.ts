import { ConvexError, v, type ObjectType } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import type { QueryCtx, MutationCtx } from "./_generated/server";
import { requireAdminAnyCapability } from "./admin_auth";
import { getTournament, parseConfig, writeAudit, type DbCtx } from "./tournament_api_db";

export const previewMatchCorrectionArgs = {
  adminToken: v.string(),
  matchId: v.id("tournamentMatches"),
  scoreA: v.number(),
  scoreB: v.number(),
};

export async function grandFinalCorrectionPlan(
  ctx: Pick<QueryCtx, "db">,
  match: Doc<"tournamentMatches">,
  scoreA: number,
  scoreB: number,
) {
  const tournament = await getTournament(ctx, match.tournamentId);
  const stage = await ctx.db.get(match.stageId);
  if (
    !stage ||
    stage.type !== "double_elimination" ||
    parseConfig(stage.config).grandFinalReset !== true ||
    match.nextMatchKey !== "de-gf-reset"
  )
    throw new ConvexError("Match ini tidak mengubah Grand Final Reset.");
  if (match.status !== "finished" || !match.participantAId || !match.participantBId)
    throw new ConvexError("Grand Final 1 belum memiliki hasil lengkap.");
  if (
    !["ongoing", "completed"].includes(tournament.status) ||
    !["active", "completed"].includes(stage.status)
  )
    throw new ConvexError("Stage tidak dapat dikoreksi.");
  const wins = Math.ceil(match.bestOf / 2);
  if (
    ![scoreA, scoreB].every((value) => Number.isInteger(value) && value >= 0) ||
    scoreA === scoreB ||
    Math.max(scoreA, scoreB) !== wins
  )
    throw new ConvexError(`Score best-of-${match.bestOf} tidak valid.`);
  const reset = await ctx.db
    .query("tournamentMatches")
    .withIndex("by_stageId_matchKey", (q) =>
      q.eq("stageId", stage._id).eq("matchKey", "de-gf-reset"),
    )
    .unique();
  if (!reset) throw new ConvexError("Grand Final Reset graph tidak konsisten.");
  const winnerParticipantId = scoreA > scoreB ? match.participantAId : match.participantBId;
  const loserParticipantId = scoreA > scoreB ? match.participantBId : match.participantAId;
  const impact =
    winnerParticipantId === match.winnerParticipantId
      ? ("unchanged" as const)
      : winnerParticipantId === match.participantAId
        ? ("not_required" as const)
        : ("activate" as const);
  const canApply =
    impact !== "unchanged" &&
    ["scheduled", "not_required", "conditional"].includes(reset.status) &&
    reset.scoreA === undefined &&
    reset.scoreB === undefined;
  const reason =
    impact === "unchanged"
      ? "Pemenang Grand Final 1 tidak berubah."
      : !canApply
        ? "Reset sudah memiliki hasil atau sedang dimainkan. Koreksi diblokir untuk melindungi sejarah pertandingan."
        : undefined;
  const fingerprint = JSON.stringify({
    tournament: { id: tournament._id, revision: tournament.revision, status: tournament.status },
    stage: { id: stage._id, status: stage.status },
    match,
    reset,
    requested: { scoreA, scoreB },
  });
  return {
    tournament,
    stage,
    match,
    reset,
    winnerParticipantId,
    loserParticipantId,
    canApply,
    reason,
    expectedRevision: tournament.revision,
    fingerprint,
    resetImpact: impact,
    tournamentStatusAfter: impact === "activate" ? ("ongoing" as const) : ("completed" as const),
  };
}

export async function previewMatchCorrectionHandler(
  ctx: QueryCtx,
  args: ObjectType<typeof previewMatchCorrectionArgs>,
) {
  await requireAdminAnyCapability(ctx, args.adminToken, ["tournament_management", "bracket_match"]);
  const match = await ctx.db.get(args.matchId);
  if (!match) throw new ConvexError("Match tidak ditemukan.");
  const plan = await grandFinalCorrectionPlan(ctx, match, args.scoreA, args.scoreB);
  return {
    canApply: plan.canApply,
    reason: plan.reason,
    expectedRevision: plan.expectedRevision,
    fingerprint: plan.fingerprint,
    resetImpact: plan.resetImpact,
    tournamentStatusAfter: plan.tournamentStatusAfter,
    resetMatchId: String(plan.reset._id),
    scheduledAt: plan.reset.scheduledAt,
    scheduleSource: plan.reset.scheduleSource,
    warning:
      "Hasil Grand Final 1 disimpan sebagai koreksi dengan audit. Jadwal reset tetap dipertahankan.",
  };
}

export async function applyGrandFinalCorrection(
  ctx: MutationCtx,
  plan: Awaited<ReturnType<typeof grandFinalCorrectionPlan>>,
  args: { scoreA: number; scoreB: number; reason: string },
  actor: string,
) {
  const now = Date.now();
  const completed = plan.resetImpact === "not_required";
  await ctx.db.patch(plan.match._id, {
    scoreA: args.scoreA,
    scoreB: args.scoreB,
    winnerParticipantId: plan.winnerParticipantId,
    loserParticipantId: plan.loserParticipantId,
    resultRevision: (plan.match.resultRevision ?? 0) + 1,
    updatedAt: now,
  });
  await ctx.db.patch(plan.reset._id, {
    status: completed ? "not_required" : "scheduled",
    participantAId: plan.winnerParticipantId,
    participantBId: plan.loserParticipantId,
    updatedAt: now,
  });
  await ctx.db.patch(plan.stage._id, {
    status: completed ? "completed" : "active",
    updatedAt: now,
  });
  await ctx.db.patch(plan.tournament._id, {
    status: completed ? "completed" : "ongoing",
    championParticipantId: completed ? plan.winnerParticipantId : undefined,
    completedAt: completed ? now : undefined,
    revision: plan.tournament.revision + 1,
    updatedAt: now,
    updatedBy: actor,
  });
  await writeAudit(ctx, {
    roomId: plan.tournament.roomId,
    tournamentId: plan.tournament._id,
    actor,
    action: "tournament.match.correct",
    before: JSON.stringify({
      matchId: plan.match._id,
      scoreA: plan.match.scoreA,
      scoreB: plan.match.scoreB,
      resetStatus: plan.reset.status,
      championParticipantId: plan.tournament.championParticipantId,
    }),
    after: JSON.stringify({
      matchId: plan.match._id,
      scoreA: args.scoreA,
      scoreB: args.scoreB,
      resetStatus: completed ? "not_required" : "scheduled",
      reason: args.reason.trim(),
      confirmedResetImpact: true,
    }),
  });
  return { completed, idempotent: false, winnerParticipantId: plan.winnerParticipantId };
}
