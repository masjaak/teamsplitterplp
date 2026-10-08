import { ConvexError, type ObjectType } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import {
  canonicalActor,
  getTournament,
  listStageMatches,
  listStages,
  writeAudit,
  type DbCtx,
} from "./tournament_api_db";
import {
  resolveMatchScheduleEditPolicy,
  resolveMatchScoreCapability,
} from "./tournament_management_core";
import {
  correctMatchResultArgs,
  setTournamentMatchScheduleArgs,
  updateMatchResultArgs,
} from "./tournament_match_args";

type UpdateMatchResultArgs = ObjectType<typeof updateMatchResultArgs>;
type SetTournamentMatchScheduleArgs = ObjectType<typeof setTournamentMatchScheduleArgs>;
type CorrectMatchResultArgs = ObjectType<typeof correctMatchResultArgs>;
export async function propagateResolvedMatches(ctx: DbCtx, stageId: any) {
  const matches = await listStageMatches(ctx, stageId);
  const byKey = new Map<string, any>(matches.map((match: any) => [match.matchKey, match]));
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
        (source: any) =>
          source.nextMatchKey === match.matchKey || source.loserNextMatchKey === match.matchKey,
      );
      if (
        incoming.length === 0 ||
        !incoming.every((source: any) => ["finished", "bye"].includes(source.status))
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

export async function finishStageWhenSettled(ctx: DbCtx, stage: any) {
  const matches = await listStageMatches(ctx, stage._id);
  if (
    matches.length > 0 &&
    matches.every((match: any) => match.status === "finished" || match.status === "bye")
  ) {
    await ctx.db.patch(stage._id, { status: "completed", updatedAt: Date.now() });
    return true;
  }
  return false;
}

export async function finishTournamentWhenSettled(
  ctx: DbCtx,
  tournament: Doc<"tournaments">,
  stage: Doc<"tournamentStages">,
) {
  const stages = await listStages(ctx, tournament._id);
  if (stages.at(-1)?._id !== stage._id) return false;
  const matches = await listStageMatches(ctx, stage._id);
  const finalMatch = [...matches]
    .filter(
      (match) =>
        !match.nextMatchKey && match.bracketSection !== "third_place" && match.winnerParticipantId,
    )
    .sort((a, b) => b.round - a.round || b.matchNumber - a.matchNumber)[0];
  await ctx.db.patch(tournament._id, {
    status: "completed",
    completedAt: Date.now(),
    championParticipantId: finalMatch?.winnerParticipantId,
    updatedAt: Date.now(),
  });
  return true;
}

export async function updateMatchResultHandler(ctx: MutationCtx, args: UpdateMatchResultArgs) {
  const access = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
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
  if (!stage) throw new ConvexError("Stage match tidak ditemukan.");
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
    status: "finished",
    updatedAt: now,
  });
  if (stage.type === "single_elimination") {
    await ctx.db.patch(winnerParticipantId, { eliminatedAt: undefined, updatedAt: now });
    await ctx.db.patch(loserParticipantId, { eliminatedAt: now, updatedAt: now });
  }
  await propagateResolvedMatches(ctx, stage._id);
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
      matchKey: match.matchKey,
      scoreA: args.scoreA,
      scoreB: args.scoreB,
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
  const access = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const session = access.session;
  const match = await ctx.db.get(args.matchId);
  if (!match || match.tournamentId !== args.tournamentId) {
    throw new ConvexError("Match tidak ditemukan.");
  }
  const tournament = await getTournament(ctx, match.tournamentId);
  if (!tournament) throw new ConvexError("Tournament tidak ditemukan.");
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
  if (verdict.action === "noop") {
    return { updated: false, match: false, action: verdict.action };
  }
  const before = match.scheduledAt;
  const after = verdict.action === "clear" ? undefined : args.scheduledAt;
  const now = Date.now();
  await ctx.db.patch(match._id, {
    scheduledAt: after as number | undefined,
    updatedAt: now,
  });
  const actor = await canonicalActor(ctx, session);
  await writeAudit(ctx, {
    roomId: tournament.roomId,
    tournamentId: tournament._id,
    actor,
    action: "tournament.match_schedule.update",
    before: before !== undefined ? String(before) : undefined,
    after: after !== undefined ? String(after) : undefined,
  });
  return { updated: true, match: match._id, action: verdict.action };
}

export async function correctMatchResultHandler(ctx: MutationCtx, args: CorrectMatchResultArgs) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const reason = args.reason.trim();
  if (!reason) throw new ConvexError("Alasan koreksi wajib diisi.");
  const match = await ctx.db.get(args.matchId);
  if (!match) throw new ConvexError("Match tidak ditemukan.");
  if (match.status !== "finished")
    throw new ConvexError("Hanya match selesai yang dapat dikoreksi.");
  const tournament = await getTournament(ctx, match.tournamentId);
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
  const downstreamMatches = await ctx.db
    .query("tournamentMatches")
    .withIndex("by_stageId", (q: any) => q.eq("stageId", stage._id))
    .collect();
  const downstreamConflict =
    stage.type === "round_robin" ||
    (newWinnerId === match.winnerParticipantId && newLoserId === match.loserParticipantId)
      ? []
      : downstreamMatches.filter(
          (dm: any) =>
            dm.status === "finished" &&
            [match.nextMatchKey, match.loserNextMatchKey].includes(dm.matchKey),
        );
  if (downstreamConflict.length > 0) {
    throw new ConvexError(
      "Hasil ini sudah digunakan oleh pertandingan berikutnya yang memiliki skor. Reset hasil pertandingan lanjutan terlebih dahulu sebelum mengubah pemenang.",
    );
  }
  if (stage.type === "round_robin") {
    const nextStage = stages.find((candidate: any) => candidate.order === stage.order + 1);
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
