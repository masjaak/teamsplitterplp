import { rankRoundRobin } from "./tournament_management_core";

export type RoundRobinChampionResolution =
  | { status: "winner"; participantId: string }
  | { status: "unresolved"; participantIds: string[] }
  | { status: "grouped" };

export function resolveRoundRobinChampion(input: {
  groupCount: number;
  pointsWin: number;
  pointsLoss: number;
  participants: Array<{ id: string; group?: string }>;
  matches: Array<{
    status: string;
    participantAId?: string;
    participantBId?: string;
    scoreA?: number;
    scoreB?: number;
    killDiffA?: number;
    killDiffB?: number;
  }>;
}): RoundRobinChampionResolution {
  const groups = new Set(input.participants.map((participant) => participant.group ?? "A"));
  if (input.groupCount > 1 || groups.size > 1) return { status: "grouped" };
  if (input.participants.length < 2 || input.matches.length === 0) {
    return { status: "unresolved", participantIds: [] };
  }

  const participantIds = new Set(input.participants.map((participant) => participant.id));
  const matches = [];
  for (const match of input.matches) {
    if (
      match.status !== "finished" ||
      !match.participantAId ||
      !match.participantBId ||
      !participantIds.has(match.participantAId) ||
      !participantIds.has(match.participantBId) ||
      !Number.isFinite(match.scoreA) ||
      !Number.isFinite(match.scoreB) ||
      match.scoreA === match.scoreB
    ) {
      return { status: "unresolved", participantIds: [] };
    }
    matches.push({
      participantAId: match.participantAId,
      participantBId: match.participantBId,
      scoreA: match.scoreA!,
      scoreB: match.scoreB!,
      killDiffA: match.killDiffA,
      killDiffB: match.killDiffB,
    });
  }

  const ranking = rankRoundRobin({
    participants: input.participants.map((participant) => ({
      id: participant.id,
      displayName: participant.id,
    })),
    matches,
    pointsWin: input.pointsWin,
    pointsLoss: input.pointsLoss,
    topN: 1,
  });
  if (!ranking.canAdvance || ranking.qualifierIds.length !== 1) {
    return {
      status: "unresolved",
      participantIds: ranking.unresolvedParticipantIds,
    };
  }
  return { status: "winner", participantId: ranking.qualifierIds[0] };
}
