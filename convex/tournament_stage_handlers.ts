import { ConvexError, type ObjectType } from "convex/values";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { requireAdminAnyCapability, requireAdminCapability } from "./admin_auth";
import {
  canonicalActor,
  coreParticipant,
  getTournament,
  listParticipants,
  listStageMatches,
  listStages,
  parseConfig,
  rankMatchInput,
  stageParticipantRows,
  writeAudit,
  type DbCtx,
} from "./tournament_api_db";
import {
  assertTeamReadiness,
  assertTeamRosterRevision,
  resolveTeamReadiness,
  startReadiness,
} from "./tournament_lifecycle_helpers";
import {
  orderQualifierIds,
  rankRoundRobin,
  resolveQualifierSlots,
  stablePreviewToken,
} from "./tournament_management_core";
import {
  confirmAdvancementArgs,
  previewAdvancementArgs,
  publishStageArgs,
} from "./tournament_stage_args";

type PreviewAdvancementArgs = ObjectType<typeof previewAdvancementArgs>;
type ConfirmAdvancementArgs = ObjectType<typeof confirmAdvancementArgs>;
type PublishStageArgs = ObjectType<typeof publishStageArgs>;

async function advancementPreview(ctx: DbCtx, tournament: any, stage: any) {
  if (stage.type !== "round_robin" || stage.status !== "completed") {
    throw new ConvexError("Advancement hanya tersedia setelah Round Robin selesai.");
  }
  const config = parseConfig(stage.config);
  if (!config.advancement) throw new ConvexError("Advancement rule belum dikonfigurasi.");
  const participants = await stageParticipantRows(ctx, tournament._id, stage);
  const matches = (await listStageMatches(ctx, stage._id)).filter(
    (match: any) => match.status === "finished",
  );
  const displayNameById = new Map(
    participants.map((participant: any) => [String(participant._id), participant.displayName]),
  );
  const groups =
    config.advancement.mode === "per_group" || config.balanced
      ? [...new Set(participants.map((participant: any) => participant.group ?? "A"))]
      : ["overall"];
  const perGroup = groups[0] !== "overall";
  const groupSizes = groups.map(
    (group) =>
      participants.filter((participant: any) => (participant.group ?? "A") === group).length,
  );
  const finalStageSize = config.advancement.finalStageSize;
  const qualifierSlots = perGroup
    ? finalStageSize !== undefined
      ? resolveQualifierSlots(groupSizes, finalStageSize)
      : groups.map(() => config.advancement!.topN)
    : [config.advancement.topN];
  const standings: Array<any> = [];
  const qualifierIds: string[] = [];
  const unresolvedParticipantIds: string[] = [];
  for (const [groupIndex, group] of groups.entries()) {
    const groupParticipants =
      group === "overall"
        ? participants
        : participants.filter((participant: any) => (participant.group ?? "A") === group);
    const groupIds = new Set(groupParticipants.map((participant: any) => String(participant._id)));
    const ranked = rankRoundRobin({
      participants: groupParticipants.map(coreParticipant),
      matches: matches
        .filter(
          (match: any) =>
            groupIds.has(String(match.participantAId)) &&
            groupIds.has(String(match.participantBId)),
        )
        .map(rankMatchInput),
      pointsWin: config.pointsWin,
      pointsLoss: config.pointsLoss,
      topN: qualifierSlots[groupIndex],
    });
    standings.push(
      ...ranked.standings.map((row) => ({
        ...row,
        group: group === "overall" ? undefined : group,
        displayName: displayNameById.get(row.participantId) ?? "Participant",
      })),
    );
    qualifierIds.push(...ranked.qualifierIds);
    unresolvedParticipantIds.push(...ranked.unresolvedParticipantIds);
  }
  // Squad Clash ranks ties by Kill Diff, so every official Stage 1 result needs one.
  const missingKillDiffMatches =
    tournament.registrationPolicy === "squad_v1"
      ? matches
          .filter((match: any) => match.killDiffA === undefined || match.killDiffB === undefined)
          .sort((a: any, b: any) => a.matchNumber - b.matchNumber)
          .map((match: any) => ({
            matchId: String(match._id),
            matchKey: match.matchKey,
            matchNumber: match.matchNumber,
            group: match.group,
          }))
      : [];
  const canAdvance = unresolvedParticipantIds.length === 0 && missingKillDiffMatches.length === 0;
  return {
    standings,
    qualifierIds,
    unresolvedParticipantIds: [...new Set(unresolvedParticipantIds)],
    missingKillDiffMatches,
    canAdvance,
    previewToken: stablePreviewToken({ standings, qualifierIds, missingKillDiffMatches }),
    requiredQualifierCount: finalStageSize ?? qualifierSlots.reduce((sum, slots) => sum + slots, 0),
    qualifierSlots,
    qualifierSlotsByGroup: groups.map((group, index) => ({
      group: group === "overall" ? undefined : group,
      slots: qualifierSlots[index],
    })),
  };
}

export async function previewAdvancementHandler(ctx: QueryCtx, args: PreviewAdvancementArgs) {
  await requireAdminAnyCapability(ctx, args.adminToken, ["tournament_management", "bracket_match"]);
  const tournament = await getTournament(ctx, args.tournamentId);
  if (tournament.revision !== args.expectedRevision) {
    throw new ConvexError("Standings stale. Muat ulang data terbaru.");
  }
  const stage = await ctx.db.get(args.stageId);
  if (!stage || stage.tournamentId !== tournament._id) {
    throw new ConvexError("Stage tidak ditemukan.");
  }
  return await advancementPreview(ctx, tournament, stage);
}

export async function confirmAdvancementHandler(ctx: MutationCtx, args: ConfirmAdvancementArgs) {
  const { session } = await requireAdminAnyCapability(ctx, args.adminToken, [
    "tournament_management",
    "bracket_match",
  ]);
  const tournament = await getTournament(ctx, args.tournamentId);
  if (tournament.revision !== args.expectedRevision) {
    throw new ConvexError("Standings stale. Muat ulang sebelum confirm.");
  }
  const stage = await ctx.db.get(args.stageId);
  if (!stage || stage.tournamentId !== tournament._id) {
    throw new ConvexError("Stage tidak ditemukan.");
  }
  const preview = await advancementPreview(ctx, tournament, stage);
  if (args.previewToken !== undefined && args.previewToken !== preview.previewToken) {
    throw new ConvexError(
      "Preview qualifier sudah berubah karena skor atau Kill Diff dikoreksi. Hitung ulang qualifier sebelum konfirmasi.",
    );
  }
  if (preview.missingKillDiffMatches.length > 0) {
    throw new ConvexError(
      `Kill Diff belum lengkap: ${preview.missingKillDiffMatches.map((match: any) => match.matchKey).join(", ")}.`,
    );
  }
  const manualQualifierIds = args.manualQualifierIds?.map(String);
  const manualSeedOrder = args.manualSeedOrder?.map(String);
  if (!preview.canAdvance && !args.manualQualifierIds) {
    throw new ConvexError("Tie belum terselesaikan. Pilih qualifier manual terlebih dahulu.");
  }
  const stages = await listStages(ctx, tournament._id);
  const nextStage = stages.find((candidate: any) => candidate.order === stage.order + 1);
  if (!nextStage) throw new ConvexError("Stage lanjutan tidak ditemukan.");
  const seedingMethod = parseConfig(nextStage.config).seedingMethod ?? "standings";
  if (seedingMethod === "manual" && !manualSeedOrder && !manualQualifierIds) {
    throw new ConvexError("Urutan seed manual belum dikonfirmasi.");
  }
  let chosen = manualQualifierIds ?? preview.qualifierIds;
  if (chosen.length !== preview.requiredQualifierCount || new Set(chosen).size !== chosen.length) {
    throw new ConvexError("Jumlah qualifier manual tidak sesuai advancement rule.");
  }
  const sourceParticipants = await stageParticipantRows(ctx, tournament._id, stage);
  const sourceIds = new Set(sourceParticipants.map((participant: any) => String(participant._id)));
  if (chosen.some((id) => !sourceIds.has(id))) {
    throw new ConvexError("Qualifier bukan participant stage sumber.");
  }
  if (preview.qualifierSlotsByGroup.some((entry: any) => entry.group !== undefined)) {
    const groupById = new Map(
      sourceParticipants.map((participant: any) => [
        String(participant._id),
        participant.group ?? "A",
      ]),
    );
    const counts = new Map<string, number>();
    for (const id of chosen) {
      const group = groupById.get(id);
      counts.set(group ?? "", (counts.get(group ?? "") ?? 0) + 1);
    }
    if (
      preview.qualifierSlotsByGroup.some(
        (entry: any) => (counts.get(entry.group) ?? 0) !== entry.slots,
      )
    ) {
      throw new ConvexError("Qualifier manual harus mengikuti jumlah Top N setiap group.");
    }
  }
  if (manualSeedOrder) {
    if (
      manualSeedOrder.length !== chosen.length ||
      new Set(manualSeedOrder).size !== manualSeedOrder.length ||
      manualSeedOrder.some((id) => !chosen.includes(id))
    ) {
      throw new ConvexError("Urutan seed manual harus memakai qualifier yang sudah dipilih.");
    }
    chosen = manualSeedOrder;
  } else if (seedingMethod === "manual") {
    chosen = manualQualifierIds!;
  } else {
    chosen = orderQualifierIds(chosen, preview.standings, seedingMethod);
  }
  const existingMatches = await listStageMatches(ctx, nextStage._id);
  if (existingMatches.length > 0 || ["active", "completed", "locked"].includes(nextStage.status)) {
    throw new ConvexError("Stage lanjutan sudah diterapkan dan tidak boleh ditimpa.");
  }
  const now = Date.now();
  for (let index = 0; index < chosen.length; index++) {
    await ctx.db.patch(chosen[index] as any, {
      seed: index + 1,
      qualifyingRank: index + 1,
      updatedAt: now,
    });
  }
  const revision = tournament.revision + 1;
  await ctx.db.patch(nextStage._id, {
    participantIds: chosen as any,
    status: "configured",
    revision,
    updatedAt: now,
  });
  const actor = await canonicalActor(ctx, session);
  await ctx.db.patch(tournament._id, { revision, updatedAt: now, updatedBy: actor });
  await writeAudit(ctx, {
    roomId: tournament.roomId,
    tournamentId: tournament._id,
    actor,
    action: "tournament.advancement.confirm",
    after: JSON.stringify({
      sourceStage: stage.order,
      qualifierCount: chosen.length,
      manual: Boolean(args.manualQualifierIds),
      seedingMethod,
    }),
  });
  return { revision, qualifierIds: chosen };
}

export async function publishStageHandler(ctx: MutationCtx, args: PublishStageArgs) {
  const { session } = await requireAdminAnyCapability(ctx, args.adminToken, [
    "tournament_management",
    "bracket_match",
  ]);
  const tournament = await getTournament(ctx, args.tournamentId);
  if (tournament.revision !== args.expectedRevision) {
    throw new ConvexError("Tournament sudah diubah pihak lain. Muat ulang.");
  }
  const stage = await ctx.db.get(args.stageId);
  if (!stage || stage.tournamentId !== tournament._id) {
    throw new ConvexError("Stage tidak ditemukan.");
  }
  if (stage.status !== "ready") {
    throw new ConvexError("Stage harus dalam status siap sebelum dipublikasikan.");
  }
  const existing = await listStageMatches(ctx, stage._id);
  if (existing.length === 0) throw new ConvexError("Bracket stage belum digenerate.");
  const room = await ctx.db.get(tournament.roomId);
  if (!room) throw new ConvexError("Tournament belum terhubung ke room yang valid.");
  if (stage.order === 1) {
    const participants = await listParticipants(ctx, tournament._id);
    const rosterReadiness = await resolveTeamReadiness(ctx, tournament, participants);
    assertTeamReadiness(rosterReadiness);
    assertTeamRosterRevision(stage, rosterReadiness);
    const publicationReadiness = startReadiness(
      { ...tournament, status: "ready" },
      { ...room, registrationState: "closed", registrationClosedReason: "manual" },
      [{ ...stage, status: "published" }],
      participants,
      existing,
    );
    if (!publicationReadiness.canStart) {
      throw new ConvexError(publicationReadiness.blockers[0]);
    }
    await ctx.db.patch(stage._id, {
      teamRosterFingerprint: rosterReadiness?.rosterFingerprint,
    });
  }
  const actor = await canonicalActor(ctx, session);
  const now = Date.now();
  await ctx.db.patch(stage._id, { status: "published", updatedAt: now });
  const patch: Record<string, any> = {
    revision: tournament.revision + 1,
    updatedAt: now,
    updatedBy: actor,
  };
  if (stage.order === 1 && tournament.status === "draft") patch.status = "ready";
  await ctx.db.patch(tournament._id, patch);
  await writeAudit(ctx, {
    roomId: tournament.roomId,
    tournamentId: tournament._id,
    actor,
    action: "tournament.stage.publish",
    after: String(stage.order),
  });
  return { status: "published" };
}
