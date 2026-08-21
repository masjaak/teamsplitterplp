import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { anyApi } from "convex/server";
import { adminMutation, getAdminToken } from "./admin-auth";
import { getConvexClient } from "./convex";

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
        | Id<"tournamentParticipants">
        | undefined,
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

export async function generateTournamentTeams(tournamentId: string, regenerate = false) {
  return await adminMutation(api.tournaments.generateTeams, {
    tournamentId: tournamentId as Id<"tournaments">,
    regenerate,
  });
}

export async function previewTournamentRoomDelete(tournamentId: string) {
  const { client, adminToken } = queryContext();
  return await client.query(anyApi.tournaments.previewPermanentDelete, {
    adminToken,
    tournamentId: tournamentId as Id<"tournaments">,
  });
}

export async function deleteTournamentRoom(tournamentId: string, previewToken: string) {
  return await adminMutation(anyApi.tournaments.deletePermanent, {
    tournamentId: tournamentId as Id<"tournaments">,
    previewToken,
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
) {
  return await adminMutation(api.tournaments.updateMatchResult, {
    matchId: matchId as Id<"tournamentMatches">,
    scoreA,
    scoreB,
    confirmEarlyStart,
  });
}

export async function correctTournamentMatchResult(
  matchId: string,
  scoreA: number,
  scoreB: number,
) {
  return await adminMutation(api.tournaments.correctMatchResult, {
    matchId: matchId as Id<"tournamentMatches">,
    scoreA,
    scoreB,
    reason: "Koreksi hasil dari Matches",
  });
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

export async function setTournamentMatchSchedule(input: {
  tournamentId: string;
  matchId: string;
  scheduledAt: number | null;
  confirmPast?: boolean;
}) {
  return await adminMutation(anyApi.tournaments.setTournamentMatchSchedule, {
    tournamentId: input.tournamentId as Id<"tournaments">,
    matchId: input.matchId as Id<"tournamentMatches">,
    scheduledAt: input.scheduledAt,
    confirmPast: input.confirmPast,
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
