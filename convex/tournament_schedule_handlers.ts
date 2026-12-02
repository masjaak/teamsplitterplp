import { ConvexError, type ObjectType } from "convex/values";
import type { QueryCtx, MutationCtx } from "./_generated/server";
import { requireAdminAnyCapability } from "./admin_auth";
import { canonicalActor, getTournament, writeAudit } from "./tournament_api_db";
import { planTournamentSchedule } from "./tournament_schedule_planner";
import { applyScheduleArgs, previewScheduleArgs } from "./tournament_schedule_args";

type PreviewArgs = ObjectType<typeof previewScheduleArgs>;
type ApplyArgs = ObjectType<typeof applyScheduleArgs>;
const CAPABILITIES = ["tournament_management", "bracket_match"] as const;

async function prepareSchedule(ctx: QueryCtx | MutationCtx, args: PreviewArgs) {
  const tournament = await getTournament(ctx, args.tournamentId);
  if (["completed", "archived"].includes(tournament.status)) {
    throw new ConvexError("Tournament selesai atau arsip tidak dapat dijadwalkan ulang.");
  }
  if (tournament.revision !== args.expectedRevision) {
    throw new ConvexError("Tournament berubah. Buat preview jadwal baru.");
  }
  const stage = await ctx.db.get(args.stageId);
  if (
    !stage ||
    stage.tournamentId !== tournament._id ||
    ["completed", "locked"].includes(stage.status)
  ) {
    throw new ConvexError("Stage tidak tersedia untuk perencanaan jadwal.");
  }
  const matches = await ctx.db
    .query("tournamentMatches")
    .withIndex("by_stageId", (q) => q.eq("stageId", stage._id))
    .take(4097);
  let plan;
  try {
    plan = planTournamentSchedule(
      matches.map((match) => ({
        id: String(match._id),
        key: match.matchKey,
        round: match.round,
        matchNumber: match.matchNumber,
        group: match.group,
        status: match.status,
        bestOf: match.bestOf,
        participantAId: match.participantAId ? String(match.participantAId) : undefined,
        participantBId: match.participantBId ? String(match.participantBId) : undefined,
        nextMatchKey: match.nextMatchKey,
        loserNextMatchKey: match.loserNextMatchKey,
        scheduledAt: match.scheduledAt,
        scheduleSource: match.scheduleSource,
        scheduleRevision: match.scheduleRevision,
        revision: match.revision,
      })),
      args.config,
    );
  } catch (error) {
    throw new ConvexError(
      error instanceof Error ? error.message : "Konfigurasi jadwal tidak valid.",
    );
  }
  if (
    plan.rows.some(
      (row) =>
        row.source === "auto" && row.scheduledAt !== undefined && row.scheduledAt < Date.now(),
    )
  ) {
    plan.conflicts.push(
      "Waktu hasil auto-schedule sudah lewat. Pilih tanggal mulai yang akan datang.",
    );
  }
  return {
    tournament,
    stage,
    matches,
    preview: {
      ...plan,
      expectedRevision: tournament.revision,
      stageName: stage.name,
      config: args.config,
      fingerprint: JSON.stringify([tournament.revision, stage.revision, plan.fingerprint]),
    },
  };
}

export async function previewScheduleHandler(ctx: QueryCtx, args: PreviewArgs) {
  await requireAdminAnyCapability(ctx, args.adminToken, CAPABILITIES);
  return (await prepareSchedule(ctx, args)).preview;
}

export async function applyScheduleHandler(ctx: MutationCtx, args: ApplyArgs) {
  const { session } = await requireAdminAnyCapability(ctx, args.adminToken, CAPABILITIES);
  if (!args.confirm) throw new ConvexError("Konfirmasi preview jadwal sebelum menyimpan.");
  const stage = await ctx.db.get(args.stageId);
  if (!stage || stage.tournamentId !== args.tournamentId)
    throw new ConvexError("Stage tidak ditemukan.");
  if (stage.lastSchedulePlanFingerprint === args.fingerprint) {
    return { updatedCount: 0, idempotent: true };
  }
  const plan = await prepareSchedule(ctx, args);
  if (plan.preview.fingerprint !== args.fingerprint) {
    throw new ConvexError("Preview jadwal berubah. Periksa ulang sebelum menerapkan.");
  }
  if (plan.preview.conflicts.length) throw new ConvexError(plan.preview.conflicts.join(" "));
  const matchById = new Map(plan.matches.map((match) => [String(match._id), match]));
  const now = Date.now();
  let updatedCount = 0;
  let broadcastClearedCount = 0;
  for (const row of plan.preview.rows) {
    if (
      row.source !== "auto" ||
      row.scheduledAt === undefined ||
      row.scheduledAt === row.previousScheduledAt
    )
      continue;
    const match = matchById.get(row.matchId)!;
    await ctx.db.patch(match._id, {
      scheduledAt: row.scheduledAt,
      scheduleSource: "auto",
      isBroadcast: undefined, // new session needs a fresh explicit broadcast choice
      scheduleRevision: (match.scheduleRevision ?? 0) + 1,
      updatedAt: now,
    });
    if (match.isBroadcast) broadcastClearedCount++;
    updatedCount++;
  }
  const actor = await canonicalActor(ctx, session);
  await ctx.db.patch(plan.stage._id, {
    lastSchedulePlanFingerprint: args.fingerprint,
    schedulePlanningConfig: JSON.stringify(args.config),
    updatedAt: now,
  });
  await ctx.db.patch(plan.tournament._id, {
    revision: plan.tournament.revision + 1,
    updatedAt: now,
    updatedBy: actor,
  });
  await writeAudit(ctx, {
    roomId: plan.tournament.roomId,
    tournamentId: plan.tournament._id,
    actor,
    action: "tournament.schedule.apply",
    after: JSON.stringify({
      stageId: String(plan.stage._id),
      updatedCount,
      timezone: args.config.timezone,
      startDate: args.config.startDate,
      replacementCount: args.config.replaceMatchIds?.length ?? 0,
    }),
  });
  return { updatedCount, broadcastClearedCount, idempotent: false };
}
