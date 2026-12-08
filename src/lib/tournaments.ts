import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { anyApi } from "convex/server";
import { adminMutation, getAdminToken } from "./admin-auth";
import { getConvexClient } from "./convex";
import type {
  SchedulePlanConfig,
  planTournamentSchedule,
} from "../../convex/tournament_schedule_planner";
export type TournamentSchedulePreview = ReturnType<typeof planTournamentSchedule> & {
  expectedRevision: number;
  stageName: string;
  config: SchedulePlanConfig;
};
export type ManualSchedulePreview = {
  conflicts: string[];
  warnings: string[];
  scheduleRevision: number;
  scheduledAt: number | null;
  requiresPastConfirmation: boolean;
};

function queryContext() {
  const client = getConvexClient();
  const adminToken = getAdminToken();
  if (!client || !adminToken) throw new Error("Sesi admin tidak valid.");
  return { client, adminToken };
}

export async function getRuntimeCapabilities() {
  const { client } = queryContext();
  return await client.query(api.tournaments.getRuntimeCapabilities, {});
}

export async function createTournament(input: {
  roomId: string;
  name: string;
  participantMode: "individual" | "team";
  teamSize: number;
  formatPreset: string;
}): Promise<{ tournamentId: string }> {
  return await adminMutation(api.tournaments.create, {
    ...input,
    roomId: input.roomId as Id<"rooms">,
  });
}

export async function createTournamentEvent(input: {
  idempotencyKey: string;
  name: string;
  competitionType: "5v5" | "1vs1";
  capacity: number;
  formatPreset:
    | "round_robin"
    | "single_elimination"
    | "double_elimination"
    | "round_robin_to_single"
    | "round_robin_to_double"
    | "group_to_single";
  matchAt: string;
  registrationStartsAt: string;
  registrationDeadlineAt: string;
  timezoneLabel: "WIB" | "WITA" | "WIT";
  openRegistration: boolean;
  testEvent?: boolean;
  registrationMode?: "squad";
  squadMaxSubstitutes?: number;
  bestOf: number;
  playoffBestOf?: number;
  finalBestOf: number;
  customRoomCode?: string;
}): Promise<{
  roomId: string;
  tournamentId: string;
  roomCode: string;
  quotaPlayers: number;
  idempotent: boolean;
}> {
  return (await adminMutation(anyApi.tournaments.createEvent, input)) as {
    roomId: string;
    tournamentId: string;
    roomCode: string;
    quotaPlayers: number;
    idempotent: boolean;
  };
}

export async function syncTournamentParticipants(
  tournamentId: string,
  entries: Array<{
    sourcePlayerId?: string;
    sourceTeamName?: string;
    tournamentParticipantId?: string;
    status: "selected" | "reserve" | "invalid";
  }>,
) {
  return await adminMutation(api.tournaments.syncParticipants, {
    tournamentId: tournamentId as Id<"tournaments">,
    entries: entries.map((entry) => ({
      ...entry,
      sourcePlayerId: entry.sourcePlayerId as Id<"players"> | undefined,
      tournamentParticipantId: entry.tournamentParticipantId as
        Id<"tournamentParticipants"> | undefined,
    })),
  });
}

export async function saveTournamentFormat(input: {
  tournamentId: string;
  formatPreset: string;
  groupCount: number;
  topN: number;
  advancementMode?: "overall" | "per_group";
  bestOf: number;
  seedingMethod?: "standings" | "snake" | "manual";
  thirdPlace?: boolean;
  finalBestOf?: number;
  playoffBestOf?: number;
  finalStageSize?: number;
  maxTeamsPerGroup?: number;
  customStages?: Array<{
    type: string;
    groupCount: number;
    topN?: number;
    advancementMode?: string;
    bestOf: number;
    finalStageSize?: number;
  }>;
}) {
  return await adminMutation(api.tournaments.saveFormat, {
    ...input,
    tournamentId: input.tournamentId as Id<"tournaments">,
  });
}

export async function updateTournamentSettings(input: {
  tournamentId: string;
  name: string;
  matchAt: string;
  registrationDeadlineAt: string;
  timezoneLabel: string;
}) {
  return await adminMutation(api.tournaments.updateSettings, {
    ...input,
    tournamentId: input.tournamentId as Id<"tournaments">,
  });
}

export async function previewTeamNameRegeneration(tournamentId: string) {
  const { client, adminToken } = queryContext();
  return await client.query(api.tournaments.previewTeamNameRegeneration, {
    adminToken,
    tournamentId: tournamentId as Id<"tournaments">,
  });
}

export async function regenerateTeamNames(tournamentId: string) {
  return await adminMutation(api.tournaments.regenerateTeamNames, {
    tournamentId: tournamentId as Id<"tournaments">,
  });
}

export async function previewTournamentTeamGeneration(
  tournamentId: string,
  regenerate = false,
  teamAssignments?: Array<{ teamIndex: number; playerIds: string[] }>,
) {
  const { client, adminToken } = queryContext();
  return await client.query(anyApi.tournaments.previewTeamGeneration, {
    adminToken,
    tournamentId: tournamentId as Id<"tournaments">,
    regenerate,
    teamAssignments: teamAssignments?.map((assignment) => ({
      teamIndex: assignment.teamIndex,
      playerIds: assignment.playerIds.map((playerId) => playerId as Id<"players">),
    })),
  });
}

export async function generateTournamentTeams(
  tournamentId: string,
  regenerate = false,
  preview?: {
    expectedRevision: number;
    fingerprint: string;
    teamAssignments?: Array<{ teamIndex: number; playerIds: string[] }>;
  },
) {
  return await adminMutation(api.tournaments.generateTeams, {
    tournamentId: tournamentId as Id<"tournaments">,
    regenerate,
    expectedRevision: preview?.expectedRevision,
    previewFingerprint: preview?.fingerprint,
    teamAssignments: preview?.teamAssignments?.map((assignment) => ({
      teamIndex: assignment.teamIndex,
      playerIds: assignment.playerIds.map((playerId) => playerId as Id<"players">),
    })),
  });
}

export async function lockTournamentRoster(tournamentId: string, expectedRevision: number) {
  return await adminMutation(anyApi.tournaments.lockRoster, {
    tournamentId: tournamentId as Id<"tournaments">,
    expectedRevision,
  });
}

export async function promoteTournamentWaitlistEntry(input: {
  tournamentId: string;
  playerId: string;
  expectedRevision: number;
  reason?: string;
}) {
  return await adminMutation(anyApi.tournaments.promoteWaitlistEntry, {
    ...input,
    tournamentId: input.tournamentId as Id<"tournaments">,
    playerId: input.playerId as Id<"players">,
  });
}

export async function saveTeamDraft(
  tournamentId: string,
  teams: Array<{
    teamIndex: number;
    name?: string;
    captainPlayerId?: string;
    logoStorageId?: string;
    playerIds: string[];
  }>,
) {
  return await adminMutation(anyApi.tournaments.saveTeamDraft, {
    tournamentId: tournamentId as Id<"tournaments">,
    teams: teams.map((team) => ({
      teamIndex: team.teamIndex,
      ...(team.name?.trim() ? { name: team.name.trim() } : {}),
      ...(team.captainPlayerId ? { captainPlayerId: team.captainPlayerId as Id<"players"> } : {}),
      ...(team.logoStorageId ? { logoStorageId: team.logoStorageId as Id<"_storage"> } : {}),
      playerIds: team.playerIds as Id<"players">[],
    })),
  });
}

export async function generateTeamLogoUploadUrl() {
  return (await adminMutation(anyApi.tournaments.generateTeamLogoUploadUrl, {})) as string;
}

export async function publishTeamDraft(tournamentId: string) {
  return await adminMutation(anyApi.tournaments.publishTeamDraft, {
    tournamentId: tournamentId as Id<"tournaments">,
  });
}

export async function trashEvent(roomId: string) {
  return await adminMutation(anyApi.tournaments.trashEvent, { roomId: roomId as Id<"rooms"> });
}

export type EventPurgePreview = {
  canPurge: boolean;
  blocker: string | null;
  room: { id: string; title: string; roomCode: string };
  counts: Record<string, number>;
  previewToken: string;
};

export async function previewEventPurge(roomId: string) {
  const { client, adminToken } = queryContext();
  return (await client.query(anyApi.tournaments.previewEventPurge, {
    adminToken,
    roomId: roomId as Id<"rooms">,
  })) as EventPurgePreview;
}

/** Permanently removes a trashed test event and everything it owns in one server transaction. */
export async function purgeEvent(roomId: string, previewToken: string) {
  return await adminMutation(anyApi.tournaments.purgeEvent, {
    roomId: roomId as Id<"rooms">,
    previewToken,
  });
}

export async function markLegacyTestEvent(roomId: string) {
  return await adminMutation(anyApi.tournaments.markLegacyTestEvent, {
    roomId: roomId as Id<"rooms">,
  });
}

export async function restoreEventFromTrash(roomId: string) {
  return await adminMutation(anyApi.tournaments.restoreEventFromTrash, {
    roomId: roomId as Id<"rooms">,
  });
}

export async function updateTournamentGroupAssignments(input: {
  tournamentId: string;
  stageId: string;
  expectedRevision: number;
  assignments: Array<{ participantId: string; group: string }>;
}) {
  return await adminMutation(anyApi.tournaments.updateGroupAssignments, {
    ...input,
    tournamentId: input.tournamentId as Id<"tournaments">,
    stageId: input.stageId as Id<"tournamentStages">,
    assignments: input.assignments.map((assignment) => ({
      participantId: assignment.participantId as Id<"tournamentParticipants">,
      group: assignment.group,
    })),
  });
}

export async function previewTournamentStage(input: {
  tournamentId: string;
  stageId: string;
  expectedRevision: number;
}) {
  const { client, adminToken } = queryContext();
  return await client.query(api.tournaments.previewStage, {
    adminToken,
    ...input,
    tournamentId: input.tournamentId as Id<"tournaments">,
    stageId: input.stageId as Id<"tournamentStages">,
  });
}

export async function applyTournamentStage(input: {
  tournamentId: string;
  stageId: string;
  expectedRevision: number;
  previewToken: string;
}) {
  return await adminMutation(api.tournaments.applyStage, {
    ...input,
    tournamentId: input.tournamentId as Id<"tournaments">,
    stageId: input.stageId as Id<"tournamentStages">,
  });
}

export async function transitionTournament(
  tournamentId: string,
  event: string,
  confirmEarlyStart?: boolean,
) {
  return await adminMutation(api.tournaments.transition, {
    tournamentId: tournamentId as Id<"tournaments">,
    event,
    confirmEarlyStart,
  });
}

export async function startTournamentStage(tournamentId: string, stageId: string) {
  return await adminMutation(api.tournaments.startStage, {
    tournamentId: tournamentId as Id<"tournaments">,
    stageId: stageId as Id<"tournamentStages">,
  });
}

export async function updateTournamentMatchResult(
  matchId: string,
  scoreA: number,
  scoreB: number,
  confirmEarlyStart?: boolean,
  expectedResultRevision?: number,
) {
  return await adminMutation(api.tournaments.updateMatchResult, {
    matchId: matchId as Id<"tournamentMatches">,
    scoreA,
    scoreB,
    confirmEarlyStart,
    expectedResultRevision,
  });
}

export async function correctTournamentMatchResult(
  matchId: string,
  scoreA: number,
  scoreB: number,
  options?: {
    reason?: string;
    expectedResultRevision?: number;
    expectedRevision?: number;
    previewFingerprint?: string;
    confirmResetImpact?: boolean;
  },
) {
  return await adminMutation(api.tournaments.correctMatchResult, {
    matchId: matchId as Id<"tournamentMatches">,
    scoreA,
    scoreB,
    reason: options?.reason ?? "",
    expectedResultRevision: options?.expectedResultRevision,
    expectedRevision: options?.expectedRevision,
    previewFingerprint: options?.previewFingerprint,
    confirmResetImpact: options?.confirmResetImpact,
  });
}

export async function saveTournamentKillRecap(input: {
  stageId: string;
  group: string;
  rows: Array<{ participantId: string; killsFor: number; killsAgainst: number }>;
  expectedRevision: number;
}) {
  return await adminMutation(api.tournaments.saveKillRecap, {
    ...input,
    stageId: input.stageId as Id<"tournamentStages">,
    rows: input.rows.map((row) => ({
      ...row,
      participantId: row.participantId as Id<"tournamentParticipants">,
    })),
  });
}

export type TournamentMatchCorrectionPreview = {
  canApply: boolean;
  reason?: string;
  expectedRevision: number;
  fingerprint: string;
  resetImpact: "activate" | "not_required" | "unchanged";
  tournamentStatusAfter: "ongoing" | "completed";
  resetMatchId: string;
  scheduledAt?: number;
  scheduleSource?: string;
  warning: string;
};
export async function previewTournamentMatchCorrection(input: {
  matchId: string;
  scoreA: number;
  scoreB: number;
}): Promise<TournamentMatchCorrectionPreview> {
  const { client, adminToken } = queryContext();
  return await client.query(anyApi.tournaments.previewMatchCorrection, { ...input, adminToken });
}

export async function previewTournamentAdvancement(input: {
  tournamentId: string;
  stageId: string;
  expectedRevision: number;
}) {
  const { client, adminToken } = queryContext();
  return await client.query(api.tournaments.previewAdvancement, {
    adminToken,
    ...input,
    tournamentId: input.tournamentId as Id<"tournaments">,
    stageId: input.stageId as Id<"tournamentStages">,
  });
}

export async function confirmTournamentAdvancement(input: {
  tournamentId: string;
  stageId: string;
  expectedRevision: number;
  manualQualifierIds?: string[];
  manualSeedOrder?: string[];
  previewToken?: string;
}) {
  return await adminMutation(api.tournaments.confirmAdvancement, {
    ...input,
    tournamentId: input.tournamentId as Id<"tournaments">,
    stageId: input.stageId as Id<"tournamentStages">,
    manualQualifierIds: input.manualQualifierIds as Id<"tournamentParticipants">[] | undefined,
    manualSeedOrder: input.manualSeedOrder as Id<"tournamentParticipants">[] | undefined,
  });
}

export async function publishTournamentStage(
  tournamentId: string,
  stageId: string,
  expectedRevision: number,
) {
  return await adminMutation(api.tournaments.publishStage, {
    tournamentId: tournamentId as Id<"tournaments">,
    stageId: stageId as Id<"tournamentStages">,
    expectedRevision,
  });
}

export async function getTournamentHealth(tournamentId: string) {
  const { client, adminToken } = queryContext();
  return await client.query(anyApi.tournaments.healthCheck, {
    adminToken,
    tournamentId: tournamentId as Id<"tournaments">,
  });
}

export async function repairTournamentStage(
  tournamentId: string,
  stageId: string,
  dryRun: boolean,
) {
  return await adminMutation(anyApi.tournaments.repairStage, {
    tournamentId: tournamentId as Id<"tournaments">,
    stageId: stageId as Id<"tournamentStages">,
    dryRun,
  });
}

export async function setTournamentMatchBroadcast(input: {
  tournamentId: string;
  matchId: string;
  isBroadcast: boolean;
}) {
  return await adminMutation(anyApi.tournaments.setTournamentMatchBroadcast, {
    tournamentId: input.tournamentId as Id<"tournaments">,
    matchId: input.matchId as Id<"tournamentMatches">,
    isBroadcast: input.isBroadcast,
  });
}

export async function setTournamentMatchSchedule(input: {
  tournamentId: string;
  matchId: string;
  scheduledAt: number | null;
  confirmPast?: boolean;
  expectedScheduleRevision?: number;
  reason?: string;
}) {
  return await adminMutation(anyApi.tournaments.setTournamentMatchSchedule, {
    tournamentId: input.tournamentId as Id<"tournaments">,
    matchId: input.matchId as Id<"tournamentMatches">,
    scheduledAt: input.scheduledAt,
    confirmPast: input.confirmPast,
    expectedScheduleRevision: input.expectedScheduleRevision,
    reason: input.reason,
  });
}

export async function previewTournamentSchedule(input: {
  tournamentId: string;
  stageId: string;
  expectedRevision: number;
  config: SchedulePlanConfig;
}): Promise<TournamentSchedulePreview> {
  const { client, adminToken } = queryContext();
  return await client.query(anyApi.tournaments.previewSchedule, {
    ...input,
    adminToken,
    tournamentId: input.tournamentId as Id<"tournaments">,
    stageId: input.stageId as Id<"tournamentStages">,
  });
}

export async function previewTournamentMatchSchedule(input: {
  tournamentId: string;
  matchId: string;
  scheduledAt: number | null;
  expectedScheduleRevision: number;
}): Promise<ManualSchedulePreview> {
  const { client, adminToken } = queryContext();
  return await client.query(anyApi.tournaments.previewMatchSchedule, {
    ...input,
    adminToken,
    tournamentId: input.tournamentId as Id<"tournaments">,
    matchId: input.matchId as Id<"tournamentMatches">,
  });
}

export async function applyTournamentSchedule(input: {
  tournamentId: string;
  stageId: string;
  expectedRevision: number;
  config: SchedulePlanConfig;
  fingerprint: string;
  confirm: boolean;
}) {
  return await adminMutation(anyApi.tournaments.applySchedule, {
    ...input,
    tournamentId: input.tournamentId as Id<"tournaments">,
    stageId: input.stageId as Id<"tournamentStages">,
  });
}

export async function updateTournamentMatchResultWithConfirm(
  matchId: string,
  scoreA: number,
  scoreB: number,
  confirmEarlyStart?: boolean,
) {
  return await adminMutation(api.tournaments.updateMatchResult, {
    matchId: matchId as Id<"tournamentMatches">,
    scoreA,
    scoreB,
    confirmEarlyStart,
  });
}

export type TournamentCapacityPreview = {
  canApply: boolean;
  blockers: string[];
  currentCapacity: number;
  nextCapacity: number;
  targetPlayers: number;
  mainRegistrationCount: number;
  eligibleMainCount: number;
  waitlistCount?: number;
  willRequireTeamRegeneration?: boolean;
  expectedRevision: number;
  fingerprint: string;
};

export async function previewTournamentCapacityChange(input: {
  tournamentId: string;
  capacity: number;
  expectedRevision: number;
}): Promise<TournamentCapacityPreview> {
  const { client, adminToken } = queryContext();
  return await client.query(anyApi.tournaments.previewCapacityChange, { ...input, adminToken });
}

export async function applyTournamentCapacityChange(input: {
  tournamentId: string;
  capacity: number;
  expectedRevision: number;
  fingerprint: string;
  confirm: boolean;
  reason: string;
}) {
  return await adminMutation(anyApi.tournaments.applyCapacityChange, input);
}

export type TournamentSubstitutionPreview = {
  expectedRevision: number;
  fingerprint: string;
  bypassesQueue: boolean;
  requiresReason: boolean;
  queueOrder: number;
  participantId: string;
  outgoingName: string;
  replacementName: string;
  assignedRole: string;
  rank: string;
  rankStars: number;
};
export async function previewTournamentSubstitution(input: {
  tournamentId: string;
  participantId: string;
  outgoingPlayerId: string;
  replacementPlayerId: string;
  expectedRevision: number;
  reason?: string;
}): Promise<TournamentSubstitutionPreview> {
  const { client, adminToken } = queryContext();
  return await client.query(anyApi.tournaments.previewSubstitution, {
    ...input,
    adminToken,
    tournamentId: input.tournamentId as Id<"tournaments">,
    participantId: input.participantId as Id<"tournamentParticipants">,
    outgoingPlayerId: input.outgoingPlayerId as Id<"players">,
    replacementPlayerId: input.replacementPlayerId as Id<"players">,
  });
}
export async function applyTournamentSubstitution(input: {
  tournamentId: string;
  participantId: string;
  outgoingPlayerId: string;
  replacementPlayerId: string;
  expectedRevision: number;
  reason: string;
  fingerprint: string;
  confirm: boolean;
}) {
  return await adminMutation(anyApi.tournaments.substituteRosterMember, {
    ...input,
    tournamentId: input.tournamentId as Id<"tournaments">,
    participantId: input.participantId as Id<"tournamentParticipants">,
    outgoingPlayerId: input.outgoingPlayerId as Id<"players">,
    replacementPlayerId: input.replacementPlayerId as Id<"players">,
  });
}
