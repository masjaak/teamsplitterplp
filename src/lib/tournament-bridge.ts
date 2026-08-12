import type { BracketMatchRow } from "./brackets";
import type { Player } from "./players";
import type { TeamIdentity } from "./branded-teams";

export type TournamentMatchProjection = {
  _id: string;
  stageId: string;
  matchKey: string;
  group?: string;
  bracketSection?: string;
  round: number;
  matchNumber: number;
  participantAId?: string;
  participantBId?: string;
  scoreA?: number;
  scoreB?: number;
  winnerParticipantId?: string;
  status: string;
  bestOf?: number;
  nextMatchKey?: string;
  nextSlot?: string;
  loserNextMatchKey?: string;
  loserNextSlot?: string;
};

export type TournamentParticipantProjection = {
  _id: string;
  displayName: string;
  seed?: number;
  group?: string;
  qualifyingRank?: number;
  avatarUrl?: string;
  profileUsername?: string;
  identityStatus?: string;
  teamIdentity?: TeamIdentity;
};

export function tournamentMatchesToBracketRows(
  matches: TournamentMatchProjection[],
  participantMap: Map<string, string>,
  participantIdentityMap: Map<string, TeamIdentity | undefined> = new Map(),
): BracketMatchRow[] {
  const idByKey = new Map(matches.map((match) => [match.matchKey, match._id]));
  return matches.map((m) => {
    const teamAName = m.participantAId ? (participantMap.get(m.participantAId) ?? "TBD") : "";
    const teamBName = m.participantBId ? (participantMap.get(m.participantBId) ?? "TBD") : "";
    const teamAIdentity = m.participantAId
      ? participantIdentityMap.get(m.participantAId)
      : undefined;
    const teamBIdentity = m.participantBId
      ? participantIdentityMap.get(m.participantBId)
      : undefined;
    const isBye = !m.participantAId || !m.participantBId;
    const advancingName = isBye ? teamAName || teamBName || "Pemain belum ditentukan" : "";
    const byeTeamIdentity = isBye ? (m.participantAId ? teamAIdentity : teamBIdentity) : undefined;
    const winnerTeamName = m.winnerParticipantId
      ? (participantMap.get(m.winnerParticipantId) ?? undefined)
      : undefined;
    const loserTeamName = winnerTeamName
      ? winnerTeamName === teamAName
        ? teamBName
        : teamAName
      : undefined;
    return {
      _id: m._id,
      bracketId: m.stageId,
      roomCode: "",
      round: m.round,
      matchNumber: m.matchNumber,
      teamAName,
      teamBName,
      teamAIdentity,
      teamBIdentity,
      teamAScore: m.scoreA,
      teamBScore: m.scoreB,
      winnerTeamName,
      loserTeamName,
      byeTeamName: advancingName,
      byeTeamIdentity,
      status: isBye ? "Bye" : m.status === "finished" ? "Finished" : "Upcoming",
      nextMatchId: m.nextMatchKey ? idByKey.get(m.nextMatchKey) : undefined,
      nextSlot: m.nextSlot ?? undefined,
      bracketSection: m.bracketSection ?? undefined,
      loserNextMatchId: m.loserNextMatchKey ? idByKey.get(m.loserNextMatchKey) : undefined,
      loserNextSlot: m.loserNextSlot ?? undefined,
      createdAt: 0,
      updatedAt: 0,
    };
  });
}

export function tournamentParticipantsToPlayers(
  participants: TournamentParticipantProjection[],
): Player[] {
  return participants.map((p) => ({
    id: p._id,
    name: p.displayName,
    nickname: p.displayName,
    main_role: "Flex" as any,
    secondary_role: null,
    rank: "Unranked / Classic Player" as any,
    rank_stars: 0,
    status: "Ready" as any,
    is_valid: true,
    created_at: "",
    updated_at: "",
    team_name: "",
    assigned_role: "",
    avatar_url: p.avatarUrl,
  }));
}
