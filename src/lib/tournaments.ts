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
  return await client.query(anyApi.tournaments.getRuntimeCapabilities, {});
}

export async function createTournament(input: {
  roomId: string;
  name: string;
  participantMode: "individual" | "team";
  teamSize: number;
  formatPreset: string;
}): Promise<{ tournamentId: string }> {
  return await adminMutation(anyApi.tournaments.create, input);
}

export async function syncTournamentParticipants(
  tournamentId: string,
  entries: Array<{
    sourcePlayerId?: string;
    sourceTeamName?: string;
    status: "selected" | "reserve" | "invalid";
  }>,
) {
  return await adminMutation(anyApi.tournaments.syncParticipants, { tournamentId, entries });
}

export async function saveTournamentFormat(input: {
  tournamentId: string;
  formatPreset: string;
  groupCount: number;
  topN: number;
  bestOf: number;
  seedingMethod?: "standings" | "snake" | "manual";
  thirdPlace?: boolean;
  finalBestOf?: number;
  customStages?: Array<{
    type: string;
    groupCount: number;
    topN?: number;
    advancementMode?: string;
    bestOf: number;
  }>;
}) {
  return await adminMutation(anyApi.tournaments.saveFormat, input);
}

export async function updateTournamentSettings(input: {
  tournamentId: string;
  name: string;
  matchAt: string;
  registrationDeadlineAt: string;
  timezoneLabel: string;
}) {
  return await adminMutation(anyApi.tournaments.updateSettings, input);
}

export async function previewTeamNameRegeneration(tournamentId: string) {
  const { client, adminToken } = queryContext();
  return await client.query(anyApi.tournaments.previewTeamNameRegeneration, {
    adminToken,
    tournamentId,
  });
}

export async function regenerateTeamNames(tournamentId: string) {
  return await adminMutation(anyApi.tournaments.regenerateTeamNames, { tournamentId });
}

export async function previewTournamentStage(input: {
  tournamentId: string;
  stageId: string;
  expectedRevision: number;
}) {
  const { client, adminToken } = queryContext();
  return await client.query(anyApi.tournaments.previewStage, { adminToken, ...input });
}

export async function applyTournamentStage(input: {
  tournamentId: string;
  stageId: string;
  expectedRevision: number;
  previewToken: string;
}) {
  return await adminMutation(anyApi.tournaments.applyStage, input);
}

export async function transitionTournament(tournamentId: string, event: string) {
  return await adminMutation(anyApi.tournaments.transition, { tournamentId, event });
}

export async function startTournamentStage(tournamentId: string, stageId: string) {
  return await adminMutation(anyApi.tournaments.startStage, { tournamentId, stageId });
}

export async function updateTournamentMatchResult(matchId: string, scoreA: number, scoreB: number) {
  return await adminMutation(anyApi.tournaments.updateMatchResult, { matchId, scoreA, scoreB });
}

export async function previewTournamentAdvancement(input: {
  tournamentId: string;
  stageId: string;
  expectedRevision: number;
}) {
  const { client, adminToken } = queryContext();
  return await client.query(anyApi.tournaments.previewAdvancement, { adminToken, ...input });
}

export async function confirmTournamentAdvancement(input: {
  tournamentId: string;
  stageId: string;
  expectedRevision: number;
  manualQualifierIds?: string[];
}) {
  return await adminMutation(anyApi.tournaments.confirmAdvancement, input);
}

export async function publishTournamentStage(
  tournamentId: string,
  stageId: string,
  expectedRevision: number,
) {
  return await adminMutation(anyApi.tournaments.publishStage, {
    tournamentId,
    stageId,
    expectedRevision,
  });
}
