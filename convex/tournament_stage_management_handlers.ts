import { notifyGroupsAssigned } from "./tournament_lifecycle_notifications";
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
  rowToPlan,
  stageParticipantRows,
  writeAudit,
  type DbCtx,
} from "./tournament_api_db";
import { parsePreset } from "./tournament_api_validation";
import { assertTeamReadiness, resolveTeamReadiness } from "./tournament_lifecycle_helpers";
import {
  buildStagePreview,
  createPresetStages,
  decideStageApply,
  groupLabel,
  hasCompetitiveResult,
  stablePreviewToken,
  validateParticipantSources,
  validateStagePlan,
  type FormatPreset,
  type ParticipantMode,
  type StageConfig,
  type TournamentStagePlan,
} from "./tournament_management_core";
import { resolveBalancedGroupSizes } from "./round_robin_grouped";
import { propagateResolvedMatches } from "./tournament_match_handlers";
import {
  applyStageArgs,
  previewStageArgs,
  saveFormatArgs,
  updateGroupAssignmentsArgs,
} from "./tournament_stage_management_args";

type SaveFormatArgs = ObjectType<typeof saveFormatArgs>;
type PreviewStageArgs = ObjectType<typeof previewStageArgs>;
type UpdateGroupAssignmentsArgs = ObjectType<typeof updateGroupAssignmentsArgs>;
type ApplyStageArgs = ObjectType<typeof applyStageArgs>;

function safeBuildPreview(stage: any, participants: any[]) {
  try {
    return buildStagePreview(rowToPlan(stage), participants.map(coreParticipant));
  } catch (error) {
    const message = error instanceof Error ? error.message : "Konfigurasi stage tidak valid.";
    throw new ConvexError(message);
  }
}

async function computePreview(ctx: DbCtx, tournament: any, stage: any) {
  if (stage.order > 1) {
    const stages = await listStages(ctx, tournament._id);
    const previous = stages.find((candidate: any) => candidate.order === stage.order - 1);
    if (!previous || previous.status !== "completed") {
      throw new ConvexError("Stage sebelumnya harus selesai sebelum membuat bracket stage ini.");
    }
  }
  const participants = await stageParticipantRows(ctx, tournament._id, stage);
  const teamReadiness =
    stage.order === 1 ? await resolveTeamReadiness(ctx, tournament, participants) : undefined;
  assertTeamReadiness(teamReadiness);
  const sourceValidation = validateParticipantSources(
    tournament.participantMode as ParticipantMode,
    participants.map(coreParticipant),
  );
  if (!sourceValidation.ok) throw new ConvexError(sourceValidation.reason);
  const preview = safeBuildPreview(stage, participants);
  const previewToken = stablePreviewToken({
    tournamentId: String(tournament._id),
    stageId: String(stage._id),
    revision: tournament.revision,
    config: stage.config,
    participantIds: participants.map((participant: any) => String(participant._id)),
    teamRosterFingerprint: teamReadiness?.rosterFingerprint,
    preview,
  });
  return { participants, preview, previewToken, teamReadiness };
}

export async function saveFormatHandler(ctx: MutationCtx, args: SaveFormatArgs) {
  const access = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const session = access.session;
  const tournament = await getTournament(ctx, args.tournamentId);
  if (!["draft", "registration_open", "registration_closed", "ready"].includes(tournament.status)) {
    throw new ConvexError("Format terkunci setelah tournament siap dimulai.");
  }
  const currentStages = await listStages(ctx, tournament._id);
  const currentMatches = await ctx.db
    .query("tournamentMatches")
    .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id))
    .collect();
  if (
    currentMatches.some((match: any) => match.status === "finished") ||
    currentStages.some((stage: any) => ["active", "completed", "locked"].includes(stage.status))
  ) {
    throw new ConvexError(
      "Struktur tidak dapat diubah karena sudah ada pertandingan berjalan atau hasil match.",
    );
  }
  const participants = (await listParticipants(ctx, tournament._id)).filter(
    (participant: any) => participant.status === "selected",
  );
  const formatPreset = parsePreset(args.formatPreset);
  const seedingMethod = args.seedingMethod ?? "standings";
  for (const value of [args.bestOf, args.playoffBestOf, args.finalBestOf]) {
    if (value !== undefined && ![1, 3, 5].includes(value)) {
      throw new ConvexError("Best-of harus BO1, BO3, atau BO5.");
    }
  }
  if (!["standings", "snake", "manual"].includes(seedingMethod)) {
    throw new ConvexError("Seeding method tidak valid.");
  }
  const balancedPreset =
    participants.length >= 2 &&
    ["round_robin", "round_robin_to_single", "round_robin_to_double"].includes(formatPreset);
  const advancementMode = balancedPreset
    ? "per_group"
    : (args.advancementMode ?? (args.groupCount > 1 ? "per_group" : "overall"));
  if (!["overall", "per_group"].includes(advancementMode)) {
    throw new ConvexError("Qualification mode tidak valid.");
  }
  let plans = createPresetStages(formatPreset, {
    groupCount: balancedPreset ? undefined : args.groupCount,
    topN: args.topN,
    bestOf: args.bestOf,
    advancementMode: advancementMode as "overall" | "per_group",
    finalStageSize: args.finalStageSize,
    balanced: balancedPreset ? true : undefined,
    maxTeamsPerGroup: args.maxTeamsPerGroup,
  });
  if (formatPreset === "custom") {
    if (!args.customStages?.length) throw new ConvexError("Custom stages belum diisi.");
    plans = args.customStages.map((input, index) => {
      if (!["round_robin", "single_elimination", "double_elimination"].includes(input.type)) {
        throw new ConvexError("Custom stage type belum didukung.");
      }
      const config: StageConfig = {
        groupCount: input.type === "round_robin" ? input.groupCount : 1,
        bestOf: input.bestOf,
        pointsWin: 3,
        pointsLoss: 0,
        advancement:
          index < args.customStages!.length - 1
            ? {
                mode: input.advancementMode === "per_group" ? "per_group" : "overall",
                topN: input.topN ?? 2,
                finalStageSize: input.finalStageSize,
              }
            : undefined,
        seedingMethod: input.type === "round_robin" ? undefined : "standings",
        grandFinalReset: input.type === "double_elimination" ? true : undefined,
      };
      return {
        order: index + 1,
        type: input.type,
        name:
          input.type === "round_robin"
            ? input.groupCount > 1
              ? "Group Stage"
              : "Round Robin"
            : input.type === "single_elimination"
              ? "Single Elimination"
              : "Double Elimination",
        status: "configured",
        source: index === 0 ? "tournament" : "previous_stage",
        config,
      } as TournamentStagePlan;
    });
  }
  plans = plans.map((plan) => {
    const config = {
      ...plan.config,
      groupCount:
        plan.type === "round_robin" && plan.config.balanced && participants.length >= 2
          ? resolveBalancedGroupSizes(
              participants.length,
              plan.config.maxTeamsPerGroup ?? args.maxTeamsPerGroup ?? 8,
            ).length
          : plan.config.groupCount,
      bestOf:
        plan.order > 1 && plan.type !== "round_robin" && args.playoffBestOf !== undefined
          ? args.playoffBestOf
          : plan.config.bestOf,
      seedingMethod: plan.type === "round_robin" ? undefined : (seedingMethod as any),
      thirdPlace: plan.type === "single_elimination" ? Boolean(args.thirdPlace) : undefined,
      finalBestOf:
        plan.type === "single_elimination" || plan.type === "double_elimination"
          ? args.finalBestOf
          : undefined,
    };
    return { ...plan, config };
  });
  const validation = validateStagePlan(plans, participants.length, {
    allowUnselectedParticipants: participants.length < 2,
  });
  if (!validation.ok) throw new ConvexError(validation.reason);
  const serialized = JSON.stringify(plans.map((plan) => ({ ...plan, status: undefined })));
  const currentSerialized = JSON.stringify(
    currentStages.map((current: any) => ({ ...rowToPlan(current), status: undefined })),
  );
  if (serialized === currentSerialized && tournament.formatPreset === formatPreset) {
    return { revision: tournament.revision, changed: false };
  }
  if (
    currentMatches.some((match: any) => match.scheduledAt !== undefined) &&
    !args.confirmScheduleLoss
  ) {
    throw new ConvexError(
      `Jadwal ${currentMatches.filter((match: any) => match.scheduledAt !== undefined).length} match akan hilang. Konfirmasi untuk ganti format.`,
    );
  }
  for (const match of currentMatches) await ctx.db.delete(match._id);
  for (const current of currentStages) await ctx.db.delete(current._id);
  const now = Date.now();
  const revision = tournament.revision + 1;
  let previousStageId: any;
  for (const plan of plans) {
    previousStageId = await ctx.db.insert("tournamentStages", {
      tournamentId: tournament._id,
      order: plan.order,
      type: plan.type,
      name: plan.name,
      status: "configured",
      config: JSON.stringify(plan.config),
      sourceStageId: plan.order > 1 ? previousStageId : undefined,
      revision,
      createdAt: now,
      updatedAt: now,
    });
  }
  const actor = await canonicalActor(ctx, session);
  await ctx.db.patch(tournament._id, {
    formatPreset,
    status: tournament.status === "ready" ? "draft" : tournament.status,
    activeStageId: undefined,
    revision,
    updatedAt: now,
    updatedBy: actor,
  });
  await writeAudit(ctx, {
    roomId: tournament.roomId,
    tournamentId: tournament._id,
    actor,
    action: "tournament.format.save",
    after: JSON.stringify({ formatPreset, stageCount: plans.length }),
  });
  return { revision, changed: true, bracketRegenerationRequired: currentMatches.length > 0 };
}

export async function previewStageHandler(ctx: QueryCtx, args: PreviewStageArgs) {
  await requireAdminAnyCapability(ctx, args.adminToken, ["tournament_management", "bracket_match"]);
  const tournament = await getTournament(ctx, args.tournamentId);
  if (tournament.revision !== args.expectedRevision) {
    throw new ConvexError("Preview stale. Muat ulang konfigurasi terbaru.");
  }
  const stage = await ctx.db.get(args.stageId);
  if (!stage || stage.tournamentId !== tournament._id) {
    throw new ConvexError("Stage tidak ditemukan.");
  }
  if (["active", "completed", "locked"].includes(stage.status)) {
    throw new ConvexError("Stage yang sudah dimulai tidak dapat dipreview ulang.");
  }
  const { preview, previewToken, teamReadiness } = await computePreview(ctx, tournament, stage);
  return { ...preview, previewToken, revision: tournament.revision, teamReadiness };
}

export async function updateGroupAssignmentsHandler(
  ctx: MutationCtx,
  args: UpdateGroupAssignmentsArgs,
) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const tournament = await getTournament(ctx, args.tournamentId);
  if (tournament.revision !== args.expectedRevision) {
    throw new ConvexError("Pembagian grup sudah berubah. Muat ulang sebelum menyimpan.");
  }
  const stage = await ctx.db.get(args.stageId);
  if (!stage || stage.tournamentId !== tournament._id || stage.type !== "round_robin") {
    throw new ConvexError("Stage group round robin tidak ditemukan.");
  }
  if (["active", "completed", "locked"].includes(stage.status)) {
    throw new ConvexError(
      "Team tidak dapat dipindahkan karena Stage 1 sudah memiliki hasil pertandingan.",
    );
  }
  const participants = (await stageParticipantRows(ctx, tournament._id, stage)).filter(
    (participant: any) => participant.status === "selected",
  );
  const expectedIds = new Set(participants.map((participant: any) => String(participant._id)));
  const assignedIds = args.assignments.map((assignment) => String(assignment.participantId));
  const config = parseConfig(stage.config);
  const groupCount =
    config.balanced && participants.length >= 2
      ? resolveBalancedGroupSizes(participants.length, config.maxTeamsPerGroup ?? 8).length
      : config.groupCount;
  const groupNames = new Set(Array.from({ length: groupCount }, (_, index) => groupLabel(index)));
  if (
    args.assignments.length !== participants.length ||
    new Set(assignedIds).size !== assignedIds.length ||
    assignedIds.some((participantId) => !expectedIds.has(participantId)) ||
    args.assignments.some((assignment) => !groupNames.has(assignment.group))
  ) {
    throw new ConvexError("Setiap team terpilih harus berada tepat satu kali di group yang valid.");
  }
  const counts = new Map<string, number>();
  for (const assignment of args.assignments) {
    counts.set(assignment.group, (counts.get(assignment.group) ?? 0) + 1);
  }
  if ([...groupNames].some((group) => (counts.get(group) ?? 0) < 2)) {
    throw new ConvexError("Setiap group membutuhkan minimal 2 team.");
  }
  if (
    config.balanced &&
    [...counts.values()].some((count) => count > (config.maxTeamsPerGroup ?? 8))
  ) {
    throw new ConvexError(`Group tidak boleh melebihi ${config.maxTeamsPerGroup ?? 8} team.`);
  }
  const assignmentById = new Map(
    args.assignments.map((assignment) => [String(assignment.participantId), assignment.group]),
  );
  const changed = participants.some(
    (participant: any) => participant.group !== assignmentById.get(String(participant._id)),
  );
  if (!changed) return { changed: false, revision: tournament.revision };

  const existingMatches = await listStageMatches(ctx, stage._id);
  if (existingMatches.some(hasCompetitiveResult)) {
    throw new ConvexError(
      "Team tidak dapat dipindahkan karena Stage 1 sudah memiliki hasil pertandingan.",
    );
  }
  const scheduledMatches = existingMatches.filter((match: any) => match.scheduledAt !== undefined);
  if (scheduledMatches.length > 0 && !args.confirmScheduleLoss) {
    throw new ConvexError(
      `Jadwal ${scheduledMatches.length} match akan hilang. Konfirmasi untuk ubah pembagian grup.`,
    );
  }
  const now = Date.now();
  for (const participant of participants) {
    await ctx.db.patch(participant._id, {
      group: assignmentById.get(String(participant._id)),
      updatedAt: now,
    });
  }
  for (const match of existingMatches) await ctx.db.delete(match._id);
  const revision = tournament.revision + 1;
  await ctx.db.patch(stage._id, {
    status: "configured",
    participantIds: undefined,
    groupAssignmentSource: "admin",
    appliedRevision: undefined,
    previewToken: undefined,
    teamRosterFingerprint: undefined,
    revision,
    updatedAt: now,
  });
  const actor = await canonicalActor(ctx, session);
  await ctx.db.patch(tournament._id, { revision, updatedAt: now, updatedBy: actor });
  await writeAudit(ctx, {
    roomId: tournament.roomId,
    tournamentId: tournament._id,
    actor,
    action: "tournament.groups.update",
    after: JSON.stringify({ stage: stage.order, assignments: args.assignments.length }),
  });
  return { changed: true, revision, resetMatchCount: existingMatches.length };
}

export async function applyStageHandler(ctx: MutationCtx, args: ApplyStageArgs) {
  const { session } = await requireAdminAnyCapability(ctx, args.adminToken, [
    "tournament_management",
    "bracket_match",
  ]);
  const tournament = await getTournament(ctx, args.tournamentId);
  const stage = await ctx.db.get(args.stageId);
  if (!stage || stage.tournamentId !== tournament._id) {
    throw new ConvexError("Stage tidak ditemukan.");
  }
  const existing = await listStageMatches(ctx, stage._id);
  const { preview, previewToken, teamReadiness } = await computePreview(ctx, tournament, stage);
  const decision = decideStageApply({
    tournamentRevision: tournament.revision,
    expectedRevision: args.expectedRevision,
    stageStatus: stage.status as any,
    appliedRevision: stage.appliedRevision,
    storedPreviewToken: stage.previewToken,
    inputPreviewToken: args.previewToken,
    recomputedPreviewToken: previewToken,
    existingMatchCount: existing.length,
  });
  if (decision.action === "idempotent") {
    return { applied: true, idempotent: true, matchCount: existing.length };
  }
  if (decision.action === "reject") throw new ConvexError(decision.reason);
  const now = Date.now();
  const stageConfig = parseConfig(stage.config);
  for (const group of preview.groups) {
    for (const participantId of group.participantIds) {
      await ctx.db.patch(participantId as any, { group: group.name, updatedAt: now });
    }
  }
  for (const match of preview.matches) {
    await ctx.db.insert("tournamentMatches", {
      tournamentId: tournament._id,
      stageId: stage._id,
      matchKey: match.key,
      group: match.group,
      bracketSection: match.section,
      round: match.round,
      matchNumber: match.matchNumber,
      participantAId: match.participantAId as any,
      participantBId: match.participantBId as any,
      winnerParticipantId: match.winnerParticipantId as any,
      status: match.status,
      nextMatchKey: match.nextMatchKey,
      nextSlot: match.nextSlot,
      loserNextMatchKey: match.loserNextMatchKey,
      loserNextSlot: match.loserNextSlot,
      bestOf:
        stageConfig.finalBestOf !== undefined &&
        (match.section === "grand_final" ||
          (stage.type === "single_elimination" &&
            !match.nextMatchKey &&
            match.section !== "third_place"))
          ? stageConfig.finalBestOf
          : stageConfig.bestOf,
      revision: tournament.revision,
      createdAt: now,
      updatedAt: now,
    });
  }
  await propagateResolvedMatches(ctx, stage._id);
  if (stage.type === "round_robin") await notifyGroupsAssigned(ctx, tournament, preview.groups);
  await ctx.db.patch(stage._id, {
    status: "ready",
    participantIds: (await stageParticipantRows(ctx, tournament._id, stage)).map(
      (participant: any) => participant._id,
    ),
    teamRosterFingerprint: teamReadiness?.rosterFingerprint,
    groupAssignmentSource: stage.groupAssignmentSource ?? "auto",
    appliedRevision: tournament.revision,
    previewToken,
    updatedAt: now,
  });
  const actor = await canonicalActor(ctx, session);
  await writeAudit(ctx, {
    roomId: tournament.roomId,
    tournamentId: tournament._id,
    actor,
    action: "tournament.stage.apply",
    after: JSON.stringify({ stage: stage.order, matchCount: preview.matches.length }),
  });
  return { applied: true, idempotent: false, matchCount: preview.matches.length };
}
