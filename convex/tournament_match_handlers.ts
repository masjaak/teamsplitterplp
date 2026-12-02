import { notifyEventCompleted } from "./tournament_lifecycle_notifications";
import {
  grandFinalCorrectionPlan,
  applyGrandFinalCorrection,
} from "./tournament_correction_preview";
import { ConvexError, type ObjectType } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { manualScheduleConflicts } from "./tournament_manual_schedule";
import { requireAdminAnyCapability } from "./admin_auth";
import {
  canonicalActor,
  getTournament,
  listStageMatches,
  listStages,
  parseConfig,
  stageParticipantRows,
  writeAudit,
} from "./tournament_api_db";
import {
  resolveMatchScheduleEditPolicy,
  resolveMatchScoreCapability,
} from "./tournament_management_core";
import { resolveRoundRobinChampion } from "./tournamentChampion";
import {
  correctMatchResultArgs,
  setTournamentMatchBroadcastArgs,
  setTournamentMatchScheduleArgs,
  updateMatchResultArgs,
} from "./tournament_match_args";

type UpdateMatchResultArgs = ObjectType<typeof updateMatchResultArgs>;
type SetTournamentMatchBroadcastArgs = ObjectType<typeof setTournamentMatchBroadcastArgs>;
type SetTournamentMatchScheduleArgs = ObjectType<typeof setTournamentMatchScheduleArgs>;
type CorrectMatchResultArgs = ObjectType<typeof correctMatchResultArgs>;

async function inspectManualSchedule(
  ctx: QueryCtx | MutationCtx,
  match: Doc<"tournamentMatches">,
  scheduledAt: number | null,
) {
  const stage = await ctx.db.get(match.stageId);
  if (!stage || stage.tournamentId !== match.tournamentId)
    throw new ConvexError("Stage match tidak ditemukan.");
  const matches = await ctx.db
    .query("tournamentMatches")
    .withIndex("by_stageId", (q) => q.eq("stageId", stage._id))
    .take(4097);
  if (matches.length > 4096)
    throw new ConvexError("Stage terlalu besar untuk validasi jadwal terkontrol.");
  let settings;
  try {
    settings = stage.schedulePlanningConfig ? JSON.parse(stage.schedulePlanningConfig) : undefined;
  } catch {
    throw new ConvexError("Konfigurasi schedule stage rusak.");
  }
  return manualScheduleConflicts(
    matches.map((row) => ({
      id: String(row._id),
      key: row.matchKey,
      round: row.round,
      matchNumber: row.matchNumber,
      status: row.status,
      bestOf: row.bestOf,
      scheduledAt: row.scheduledAt,
      participantAId: row.participantAId ? String(row.participantAId) : undefined,
      participantBId: row.participantBId ? String(row.participantBId) : undefined,
      nextMatchKey: row.nextMatchKey,
      loserNextMatchKey: row.loserNextMatchKey,
    })),
    String(match._id),
    scheduledAt,
    settings,
  );
}

export async function previewTournamentMatchScheduleHandler(
  ctx: QueryCtx,
  args: SetTournamentMatchScheduleArgs,
) {
  await requireAdminAnyCapability(ctx, args.adminToken, ["tournament_management", "bracket_match"]);
  const match = await ctx.db.get(args.matchId);
  if (!match || match.tournamentId !== args.tournamentId)
    throw new ConvexError("Match tidak ditemukan.");
  const tournament = await getTournament(ctx, match.tournamentId);
  if (["completed", "archived"].includes(tournament.status))
    throw new ConvexError("Tournament sudah selesai atau diarsipkan.");
  const scheduleRevision = match.scheduleRevision ?? 0;
  if (
    args.expectedScheduleRevision !== undefined &&
    args.expectedScheduleRevision !== scheduleRevision
  )
    throw new ConvexError("Jadwal berubah. Muat ulang sebelum preview.");
  const verdict = resolveMatchScheduleEditPolicy({
    matchStatus: match.status,
    requestedScheduledAt: args.scheduledAt,
    currentScheduledAt: match.scheduledAt,
    now: Date.now(),
  });
  if (!verdict.ok) throw new ConvexError(verdict.reason);
  return {
    ...(await inspectManualSchedule(ctx, match, args.scheduledAt)),
    scheduleRevision,
    scheduledAt: args.scheduledAt,
    requiresPastConfirmation: verdict.requiresPastConfirmation,
  };
}
export async function propagateResolvedMatches(ctx: MutationCtx, stageId: Id<"tournamentStages">) {
  const matches = await listStageMatches(ctx, stageId);
  const byKey = new Map(matches.map((match) => [match.matchKey, match] as const));
  let changed = true;
  while (changed) {
    changed = false;
    for (const match of matches) {
      if (!["finished", "bye"].includes(match.status)) continue;
      for (const edge of [
        {
          key: match.nextMatchKey,
          slot: match.nextSlot,
          participantId: match.winnerParticipantId,
        },
        {
          key: match.loserNextMatchKey,
          slot: match.loserNextSlot,
          participantId: match.loserParticipantId,
        },
      ]) {
        if (!edge.key || !edge.participantId) continue;
        const target = byKey.get(edge.key);
        if (!target) throw new ConvexError("Bracket link tidak konsisten.");
        const field = edge.slot === "B" ? "participantBId" : "participantAId";
        if (target[field] && target[field] !== edge.participantId) {
          throw new ConvexError("Participant bracket terduplikasi pada slot tujuan.");
        }
        if (!target[field]) {
          target[field] = edge.participantId;
          await ctx.db.patch(target._id, { [field]: edge.participantId, updatedAt: Date.now() });
          changed = true;
        }
      }
    }
    for (const match of matches) {
      if (match.status !== "scheduled") continue;
      const incoming = matches.filter(
        (source) =>
          source.nextMatchKey === match.matchKey || source.loserNextMatchKey === match.matchKey,
      );
      if (
        incoming.length === 0 ||
        !incoming.every((source) => ["finished", "bye"].includes(source.status))
      ) {
        continue;
      }
      const participantIds = [match.participantAId, match.participantBId].filter(Boolean);
      if (participantIds.length > 1) continue;
      match.status = "bye";
      match.winnerParticipantId = participantIds[0];
      await ctx.db.patch(match._id, {
        status: "bye",
        winnerParticipantId: participantIds[0],
        updatedAt: Date.now(),
      });
      changed = true;
    }
  }
}

export async function finishStageWhenSettled(ctx: MutationCtx, stage: Doc<"tournamentStages">) {
  const matches = await listStageMatches(ctx, stage._id);
  if (
    matches.length > 0 &&
    matches.every(
      (match) =>
        match.status === "finished" || match.status === "bye" || match.status === "not_required",
    )
  ) {
    await ctx.db.patch(stage._id, { status: "completed", updatedAt: Date.now() });
    return true;
  }
  return false;
}

async function resolveGrandFinalReset(
  ctx: MutationCtx,
  stage: Doc<"tournamentStages">,
  match: Doc<"tournamentMatches">,
  winnerParticipantId: Id<"tournamentParticipants">,
  now: number,
) {
  if (stage.type !== "double_elimination" || parseConfig(stage.config).grandFinalReset !== true) {
    return undefined;
  }
  if (match.bracketSection !== "grand_final" || match.round !== 1) return undefined;
  if (!match.nextMatchKey) throw new ConvexError("Grand Final Reset graph tidak tersedia.");
  const reset = await ctx.db
    .query("tournamentMatches")
    .withIndex("by_stageId_matchKey", (q) =>
      q.eq("stageId", stage._id).eq("matchKey", match.nextMatchKey!),
    )
    .unique();
  if (!reset || reset.matchKey !== "de-gf-reset" || reset.status !== "conditional") {
    throw new ConvexError("Grand Final Reset graph tidak konsisten.");
  }
  if (winnerParticipantId === match.participantAId) {
    await ctx.db.patch(reset._id, { status: "not_required", updatedAt: now });
    return "not_required" as const;
  }
  if (winnerParticipantId === match.participantBId) {
    await ctx.db.patch(reset._id, { status: "scheduled", updatedAt: now });
    return "activated" as const;
  }
  throw new ConvexError("Pemenang Grand Final 1 tidak cocok dengan finalist.");
}

export async function finishTournamentWhenSettled(
  ctx: MutationCtx,
  tournament: Doc<"tournaments">,
  stage: Doc<"tournamentStages">,
) {
  const stages = await listStages(ctx, tournament._id);
  if (stages.at(-1)?._id !== stage._id) return false;
  const matches = await listStageMatches(ctx, stage._id);
  let championParticipantId: Id<"tournamentParticipants"> | undefined;
  if (stage.type === "round_robin") {
    const config = parseConfig(stage.config);
    const participants = await stageParticipantRows(ctx, tournament._id, stage);
    const resolution = resolveRoundRobinChampion({
      groupCount: config.groupCount,
      pointsWin: config.pointsWin,
      pointsLoss: config.pointsLoss,
      participants: participants.map((participant) => ({
        id: String(participant._id),
        group: participant.group,
      })),
      matches: matches.map((match) => ({
        status: match.status,
        participantAId: match.participantAId ? String(match.participantAId) : undefined,
        participantBId: match.participantBId ? String(match.participantBId) : undefined,
        scoreA: match.scoreA,
        scoreB: match.scoreB,
      })),
    });
    if (resolution.status !== "winner") return false;
    championParticipantId = resolution.participantId as Id<"tournamentParticipants">;
  } else {
    const matchesByKey = new Map(matches.map((match) => [match.matchKey, match]));
    const finalMatch = [...matches]
      .filter(
        (match) =>
          (!match.nextMatchKey ||
            matchesByKey.get(match.nextMatchKey)?.status === "not_required") &&
          match.bracketSection !== "third_place" &&
          match.winnerParticipantId,
      )
      .sort((a, b) => b.round - a.round || b.matchNumber - a.matchNumber)[0];
    championParticipantId = finalMatch?.winnerParticipantId;
  }
  if (!championParticipantId) return false;
  const now = Date.now();
  await ctx.db.patch(tournament._id, {
    status: "completed",
    completedAt: now,
    championParticipantId,
    updatedAt: now,
  });
  await notifyEventCompleted(ctx, tournament, championParticipantId);
  return true;
}

export async function updateMatchResultHandler(ctx: MutationCtx, args: UpdateMatchResultArgs) {
  const access = await requireAdminAnyCapability(ctx, args.adminToken, [
    "tournament_management",
    "bracket_match",
  ]);
  const session = access.session;
  const match = await ctx.db.get(args.matchId);
  if (!match) throw new ConvexError("Match tidak ditemukan.");
  const tournament = await getTournament(ctx, match.tournamentId);
  const stage = await ctx.db.get(match.stageId);
  if (match.status === "finished" && match.scoreA === args.scoreA && match.scoreB === args.scoreB) {
    return {
      completed: stage?.status === "completed",
      idempotent: true,
      winnerParticipantId: match.winnerParticipantId,
    };
  }
  const resultRevision = match.resultRevision ?? 0;
  if (tournament.registrationPolicy === "solo_v2" && args.expectedResultRevision === undefined)
    throw new ConvexError("Revision hasil match wajib disertakan untuk event Tournament V2.");
  if (args.expectedResultRevision !== undefined && args.expectedResultRevision !== resultRevision)
    throw new ConvexError("Hasil match berubah. Muat ulang sebelum menyimpan score.");
  if (!stage) throw new ConvexError("Stage match tidak ditemukan.");
  if (match.status === "conditional") throw new ConvexError("Grand Final Reset belum diaktifkan.");
  if (match.status === "not_required") throw new ConvexError("Grand Final Reset tidak diperlukan.");
  if (
    typeof match.scheduledAt === "number" &&
    match.scheduledAt > Date.now() &&
    !args.confirmEarlyStart
  ) {
    throw new ConvexError("Jadwal match belum tiba. Konfirmasi untuk memasukkan hasil lebih awal.");
  }
  const capability = resolveMatchScoreCapability(tournament.status, stage.status, match);
  if (!capability.canEditScore) {
    throw new ConvexError(capability.reason ?? "Score match belum dapat diubah.");
  }
  if (!match.participantAId || !match.participantBId) {
    throw new ConvexError("Participant match belum lengkap.");
  }
  if (
    !Number.isInteger(args.scoreA) ||
    !Number.isInteger(args.scoreB) ||
    args.scoreA < 0 ||
    args.scoreB < 0 ||
    args.scoreA === args.scoreB
  ) {
    throw new ConvexError("Score harus bilangan non-negatif dan tidak boleh seri.");
  }
  const winsNeeded = Math.ceil(match.bestOf / 2);
  if (Math.max(args.scoreA, args.scoreB) !== winsNeeded) {
    throw new ConvexError(`Pemenang best-of-${match.bestOf} harus mencapai ${winsNeeded}.`);
  }
  const winnerParticipantId =
    args.scoreA > args.scoreB ? match.participantAId : match.participantBId;
  const loserParticipantId =
    args.scoreA > args.scoreB ? match.participantBId : match.participantAId;
  const now = Date.now();
  await ctx.db.patch(match._id, {
    scoreA: args.scoreA,
    scoreB: args.scoreB,
    winnerParticipantId,
    loserParticipantId,
    resultRevision: resultRevision + 1,
    status: "finished",
    updatedAt: now,
  });
  if (stage.type === "single_elimination") {
    await ctx.db.patch(winnerParticipantId, { eliminatedAt: undefined, updatedAt: now });
    await ctx.db.patch(loserParticipantId, { eliminatedAt: now, updatedAt: now });
  }
  await propagateResolvedMatches(ctx, stage._id);
  const grandFinalResetStatus = await resolveGrandFinalReset(
    ctx,
    stage,
    match,
    winnerParticipantId,
    now,
  );
  const completed = await finishStageWhenSettled(ctx, stage);
  const tournamentCompleted = completed
    ? await finishTournamentWhenSettled(ctx, tournament, stage)
    : false;
  const actor = await canonicalActor(ctx, session);
  await writeAudit(ctx, {
    roomId: tournament.roomId,
    tournamentId: tournament._id,
    actor,
    action: "tournament.match.result",
    after: JSON.stringify({
      matchId: String(match._id),
      matchKey: match.matchKey,
      scoreA: args.scoreA,
      scoreB: args.scoreB,
      grandFinalResetStatus,
    }),
  });
  return {
    completed,
    tournamentCompleted,
    idempotent: false,
    winnerParticipantId,
  };
}

export async function setTournamentMatchScheduleHandler(
  ctx: MutationCtx,
  args: SetTournamentMatchScheduleArgs,
) {
  const access = await requireAdminAnyCapability(ctx, args.adminToken, [
    "tournament_management",
    "bracket_match",
  ]);
  const session = access.session;
  const match = await ctx.db.get(args.matchId);
  if (!match || match.tournamentId !== args.tournamentId) {
    throw new ConvexError("Match tidak ditemukan.");
  }
  const tournament = await getTournament(ctx, match.tournamentId);
  if (!tournament) throw new ConvexError("Tournament tidak ditemukan.");
  if (["completed", "archived"].includes(tournament.status)) {
    throw new ConvexError("Jadwal tournament selesai atau arsip tidak dapat diubah.");
  }
  const scheduleRevision = match.scheduleRevision ?? 0;
  if (
    ["solo_v2", "squad_v1"].includes(tournament.registrationPolicy ?? "") &&
    args.expectedScheduleRevision === undefined
  ) {
    throw new ConvexError("Revision jadwal wajib disertakan untuk event Tournament V2.");
  }
  if (
    args.expectedScheduleRevision !== undefined &&
    args.expectedScheduleRevision !== scheduleRevision
  ) {
    throw new ConvexError("Jadwal berubah. Muat ulang sebelum menyimpan.");
  }
  const reason = args.reason?.trim();
  if (reason && reason.length > 200)
    throw new ConvexError("Alasan perubahan jadwal maksimal 200 karakter.");
  const verdict = resolveMatchScheduleEditPolicy({
    matchStatus: match.status,
    requestedScheduledAt: args.scheduledAt,
    currentScheduledAt: match.scheduledAt,
    now: Date.now(),
  });
  if (!verdict.ok) throw new ConvexError(verdict.reason);
  if (verdict.requiresPastConfirmation && !args.confirmPast) {
    throw new ConvexError("Waktu yang dipilih sudah lewat. Konfirmasi untuk melanjutkan.");
  }
  if (args.expectedScheduleRevision !== undefined) {
    const preview = await inspectManualSchedule(ctx, match, args.scheduledAt);
    if (preview.conflicts.length)
      throw new ConvexError(`Konflik jadwal: ${preview.conflicts.join(" ")}`);
  }
  const markManual =
    verdict.action === "noop" &&
    args.expectedScheduleRevision !== undefined &&
    match.scheduleSource !== "manual";
  if (verdict.action === "noop" && !markManual) {
    return { updated: false, match: false, action: verdict.action };
  }
  const before = match.scheduledAt;
  const after =
    verdict.action === "clear" || args.scheduledAt === null ? undefined : args.scheduledAt;
  const now = Date.now();
  await ctx.db.patch(match._id, {
    scheduledAt: after as number | undefined,
    isBroadcast: undefined, // the new session needs its own explicit broadcast choice
    scheduleSource: "manual",
    scheduleRevision: scheduleRevision + 1,
    updatedAt: now,
  });
  await ctx.db.patch(tournament._id, { revision: tournament.revision + 1, updatedAt: now });
  const actor = await canonicalActor(ctx, session);
  await writeAudit(ctx, {
    roomId: tournament.roomId,
    tournamentId: tournament._id,
    actor,
    action: "tournament.match_schedule.update",
    before: JSON.stringify({
      scheduledAt: before ?? null,
      source: match.scheduleSource ?? "unknown",
      scheduleRevision,
    }),
    after: JSON.stringify({
      matchId: String(match._id),
      scheduledAt: after ?? null,
      source: "manual",
      scheduleRevision: scheduleRevision + 1,
      ...(reason ? { reason } : {}),
    }),
  });
  return {
    updated: true,
    match: match._id,
    action: verdict.action,
    scheduleRevision: scheduleRevision + 1,
    broadcastCleared: Boolean(match.isBroadcast) && after !== before,
  };
}

export async function setTournamentMatchBroadcastHandler(
  ctx: MutationCtx,
  args: SetTournamentMatchBroadcastArgs,
) {
  const { session } = await requireAdminAnyCapability(ctx, args.adminToken, [
    "tournament_management",
    "bracket_match",
  ]);
  const match = await ctx.db.get(args.matchId);
  if (!match || match.tournamentId !== args.tournamentId)
    throw new ConvexError("Match tidak ditemukan.");
  const tournament = await getTournament(ctx, match.tournamentId);
  if (["completed", "archived"].includes(tournament.status))
    throw new ConvexError("Tournament selesai atau arsip tidak dapat diubah.");
  if (!["scheduled", "conditional"].includes(match.status))
    throw new ConvexError("Siaran hanya dapat diatur untuk match yang belum selesai.");
  if (match.scheduledAt === undefined)
    throw new ConvexError("Jadwalkan match sebelum memilih match siaran.");
  if (Boolean(match.isBroadcast) === args.isBroadcast) return { updated: false };
  const now = Date.now();
  // One broadcast per session: choosing a match moves the selection from its simultaneous sibling.
  const released: string[] = [];
  if (args.isBroadcast) {
    const stageMatches = await ctx.db
      .query("tournamentMatches")
      .withIndex("by_stageId", (q) => q.eq("stageId", match.stageId))
      .take(4097);
    for (const other of stageMatches) {
      if (other._id === match._id || !other.isBroadcast || other.scheduledAt !== match.scheduledAt)
        continue;
      await ctx.db.patch(other._id, { isBroadcast: undefined, updatedAt: now });
      released.push(String(other._id));
    }
  }
  await ctx.db.patch(match._id, { isBroadcast: args.isBroadcast || undefined, updatedAt: now });
  await writeAudit(ctx, {
    roomId: tournament.roomId,
    tournamentId: tournament._id,
    actor: await canonicalActor(ctx, session),
    action: "tournament.match_broadcast.update",
    after: JSON.stringify({
      matchId: String(match._id),
      isBroadcast: args.isBroadcast,
      released,
    }),
  });
  return { updated: true, released };
}

export async function correctMatchResultHandler(ctx: MutationCtx, args: CorrectMatchResultArgs) {
  const { session } = await requireAdminAnyCapability(ctx, args.adminToken, [
    "tournament_management",
    "bracket_match",
  ]);
  const reason = args.reason.trim();
  if (!reason) throw new ConvexError("Alasan koreksi wajib diisi.");
  const match = await ctx.db.get(args.matchId);
  if (!match) throw new ConvexError("Match tidak ditemukan.");
  if (match.status !== "finished")
    throw new ConvexError("Hanya match selesai yang dapat dikoreksi.");
  const tournament = await getTournament(ctx, match.tournamentId);
  const resultRevision = match.resultRevision ?? 0;
  const stage = await ctx.db.get(match.stageId);
  const stages = await listStages(ctx, tournament._id);
  const isFinalStage = stages.at(-1)?._id === stage?._id;
  if (
    !stage ||
    stage.tournamentId !== tournament._id ||
    !["active", "completed"].includes(stage.status) ||
    !(tournament.status === "ongoing" || (tournament.status === "completed" && isFinalStage))
  ) {
    throw new ConvexError(
      tournament.status === "completed"
        ? "Tournament sudah selesai dan hasil stage ini sudah memiliki dampak lanjutan."
        : "Match hanya dapat dikoreksi pada stage aktif atau stage yang baru selesai.",
    );
  }
  if (
    !match.participantAId ||
    !match.participantBId ||
    !match.winnerParticipantId ||
    !match.loserParticipantId
  ) {
    throw new ConvexError("Result match tidak memiliki participant lengkap.");
  }
  if (
    !Number.isInteger(args.scoreA) ||
    !Number.isInteger(args.scoreB) ||
    args.scoreA < 0 ||
    args.scoreB < 0 ||
    args.scoreA === args.scoreB
  ) {
    throw new ConvexError("Score harus bilangan non-negatif dan tidak boleh seri.");
  }
  const winsNeeded = Math.ceil(match.bestOf / 2);
  if (Math.max(args.scoreA, args.scoreB) !== winsNeeded) {
    throw new ConvexError(`Pemenang best-of-${match.bestOf} harus mencapai ${winsNeeded}.`);
  }
  const newWinnerId = args.scoreA > args.scoreB ? match.participantAId : match.participantBId;
  const newLoserId = args.scoreA > args.scoreB ? match.participantBId : match.participantAId;
  if (
    match.scoreA === args.scoreA &&
    match.scoreB === args.scoreB &&
    match.winnerParticipantId === newWinnerId &&
    match.loserParticipantId === newLoserId
  ) {
    return {
      completed: stage.status === "completed",
      idempotent: true,
      winnerParticipantId: newWinnerId,
    };
  }
  if (tournament.registrationPolicy === "solo_v2" && args.expectedResultRevision === undefined)
    throw new ConvexError("Revision hasil match wajib disertakan untuk event Tournament V2.");
  if (args.expectedResultRevision !== undefined && args.expectedResultRevision !== resultRevision)
    throw new ConvexError("Hasil match berubah. Muat ulang sebelum menyimpan koreksi.");
  if (match.nextMatchKey === "de-gf-reset" && newWinnerId !== match.winnerParticipantId) {
    if (
      !args.confirmResetImpact ||
      args.expectedRevision === undefined ||
      !args.previewFingerprint
    ) {
      throw new ConvexError("Grand Final Reset result correction memerlukan preview dampak.");
    }
    const plan = await grandFinalCorrectionPlan(ctx, match, args.scoreA, args.scoreB);
    if (
      plan.expectedRevision !== args.expectedRevision ||
      plan.fingerprint !== args.previewFingerprint
    )
      throw new ConvexError("Preview dampak sudah berubah. Muat ulang dan konfirmasi kembali.");
    if (!plan.canApply) throw new ConvexError(plan.reason ?? "Koreksi reset diblokir.");
    return await applyGrandFinalCorrection(ctx, plan, args, await canonicalActor(ctx, session));
  }
  const downstreamMatches = await ctx.db
    .query("tournamentMatches")
    .withIndex("by_stageId", (q) => q.eq("stageId", stage._id))
    .collect();
  const downstreamConflict =
    stage.type === "round_robin" ||
    (newWinnerId === match.winnerParticipantId && newLoserId === match.loserParticipantId)
      ? []
      : downstreamMatches.filter(
          (dm) =>
            dm.status === "finished" &&
            [match.nextMatchKey, match.loserNextMatchKey].includes(dm.matchKey),
        );
  if (downstreamConflict.length > 0) {
    throw new ConvexError(
      "Hasil ini sudah digunakan oleh pertandingan berikutnya yang memiliki skor. Reset hasil pertandingan lanjutan terlebih dahulu sebelum mengubah pemenang.",
    );
  }
  if (stage.type === "round_robin") {
    const nextStage = stages.find((candidate) => candidate.order === stage.order + 1);
    if (nextStage) {
      const nextMatches = await listStageMatches(ctx, nextStage._id);
      if (
        ["ready", "published", "active", "completed", "locked"].includes(nextStage.status) ||
        nextMatches.length > 0 ||
        (nextStage.participantIds?.length ?? 0) > 0
      ) {
        throw new ConvexError(
          "Klasemen sudah digunakan untuk stage berikutnya. Reset stage berikutnya terlebih dahulu sebelum mengoreksi hasil.",
        );
      }
    }
  }
  const before = {
    matchId: String(match._id),
    matchKey: match.matchKey,
    scoreA: match.scoreA,
    scoreB: match.scoreB,
    winnerParticipantId: match.winnerParticipantId,
  };
  const now = Date.now();
  for (const edge of [
    {
      key: match.nextMatchKey,
      slot: match.nextSlot,
      previousParticipantId: match.winnerParticipantId,
      participantId: newWinnerId,
    },
    {
      key: match.loserNextMatchKey,
      slot: match.loserNextSlot,
      previousParticipantId: match.loserParticipantId,
      participantId: newLoserId,
    },
  ]) {
    if (!edge.key || edge.previousParticipantId === edge.participantId) continue;
    const target = downstreamMatches.find((candidate) => candidate.matchKey === edge.key);
    if (!target || target.status !== "scheduled") {
      throw new ConvexError("Koreksi winner diblokir karena advancement sudah berjalan.");
    }
    const field = edge.slot === "B" ? "participantBId" : "participantAId";
    if (target[field] !== edge.previousParticipantId) {
      throw new ConvexError("Slot advancement tidak lagi cocok dengan result lama.");
    }
    await ctx.db.patch(target._id, { [field]: edge.participantId, updatedAt: now });
  }
  await ctx.db.patch(match._id, {
    scoreA: args.scoreA,
    scoreB: args.scoreB,
    winnerParticipantId: newWinnerId,
    loserParticipantId: newLoserId,
    resultRevision: resultRevision + 1,
    updatedAt: now,
  });
  if (stage.type === "single_elimination") {
    await ctx.db.patch(newWinnerId, { eliminatedAt: undefined, updatedAt: now });
    await ctx.db.patch(newLoserId, { eliminatedAt: now, updatedAt: now });
  }
  if (tournament.status === "completed" && isFinalStage) {
    await ctx.db.patch(tournament._id, {
      championParticipantId: newWinnerId,
      updatedAt: now,
    });
  }
  await propagateResolvedMatches(ctx, stage._id);
  const completed = await finishStageWhenSettled(ctx, stage);
  const actor = await canonicalActor(ctx, session);
  await writeAudit(ctx, {
    roomId: tournament.roomId,
    tournamentId: tournament._id,
    actor,
    action: "tournament.match.correct",
    before: JSON.stringify(before),
    after: JSON.stringify({
      matchId: String(match._id),
      matchKey: match.matchKey,
      scoreA: args.scoreA,
      scoreB: args.scoreB,
      winnerParticipantId: newWinnerId,
      loserParticipantId: newLoserId,
      reason,
    }),
  });
  return { completed, idempotent: false, winnerParticipantId: newWinnerId };
}
