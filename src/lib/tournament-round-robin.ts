export type RoundRobinParticipant = {
  id: string;
  displayName: string;
  sourcePlayerId?: string;
  sourceTeamName?: string;
  seed?: number;
  group?: string;
};

export type RoundRobinStanding = {
  participantId: string;
  played: number;
  wins: number;
  losses: number;
  points: number;
  gameWins: number;
  gameLosses: number;
  scoreDiff: number;
  rank: number;
};

export function rankRoundRobin(input: {
  participants: RoundRobinParticipant[];
  matches: Array<{
    participantAId: string;
    participantBId: string;
    scoreA: number;
    scoreB: number;
  }>;
  pointsWin: number;
  pointsLoss: number;
  topN: number;
}): {
  standings: RoundRobinStanding[];
  qualifierIds: string[];
  unresolvedParticipantIds: string[];
  canAdvance: boolean;
} {
  const orderedParticipants = [...input.participants].sort(
    (a, b) =>
      (a.seed ?? Number.MAX_SAFE_INTEGER) - (b.seed ?? Number.MAX_SAFE_INTEGER) ||
      a.displayName.localeCompare(b.displayName) ||
      a.id.localeCompare(b.id),
  );
  const rows = new Map<string, Omit<RoundRobinStanding, "rank">>();
  for (const participant of orderedParticipants) {
    rows.set(participant.id, {
      participantId: participant.id,
      played: 0,
      wins: 0,
      losses: 0,
      points: 0,
      gameWins: 0,
      gameLosses: 0,
      scoreDiff: 0,
    });
  }
  const headToHead = new Map<string, string>();
  for (const match of input.matches) {
    const a = rows.get(match.participantAId);
    const b = rows.get(match.participantBId);
    if (!a || !b || match.scoreA === match.scoreB) continue;
    a.played++;
    b.played++;
    a.gameWins += match.scoreA;
    a.gameLosses += match.scoreB;
    b.gameWins += match.scoreB;
    b.gameLosses += match.scoreA;
    a.scoreDiff += match.scoreA - match.scoreB;
    b.scoreDiff += match.scoreB - match.scoreA;
    const winner = match.scoreA > match.scoreB ? a : b;
    const loser = winner === a ? b : a;
    winner.wins++;
    winner.points += input.pointsWin;
    loser.losses++;
    loser.points += input.pointsLoss;
    headToHead.set([a.participantId, b.participantId].sort().join(":"), winner.participantId);
  }
  const primaryCompare = (
    a: Omit<RoundRobinStanding, "rank">,
    b: Omit<RoundRobinStanding, "rank">,
  ) => b.points - a.points || b.wins - a.wins;
  const scoreCompare = (
    a: Omit<RoundRobinStanding, "rank">,
    b: Omit<RoundRobinStanding, "rank">,
  ) => b.scoreDiff - a.scoreDiff || b.gameWins - a.gameWins;
  const automaticTie = (
    a: Omit<RoundRobinStanding, "rank">,
    b: Omit<RoundRobinStanding, "rank">,
  ) => primaryCompare(a, b) === 0 && scoreCompare(a, b) === 0;
  const ranked = [...rows.values()].sort((a, b) => {
    const primary = primaryCompare(a, b);
    if (primary !== 0) return primary;
    const direct = headToHead.get([a.participantId, b.participantId].sort().join(":"));
    if (direct === a.participantId) return -1;
    if (direct === b.participantId) return 1;
    return scoreCompare(a, b) || a.participantId.localeCompare(b.participantId);
  });
  const standings = ranked.map((row, index) => ({ ...row, rank: index + 1 }));
  const boundaryA = ranked[input.topN - 1];
  const boundaryB = ranked[input.topN];
  const unresolvedParticipantIds: string[] = [];
  if (boundaryA && boundaryB && automaticTie(boundaryA, boundaryB)) {
    const tied = ranked.filter((row) => automaticTie(row, boundaryA));
    const direct =
      tied.length === 2
        ? headToHead.get([tied[0].participantId, tied[1].participantId].sort().join(":"))
        : undefined;
    if (!direct) unresolvedParticipantIds.push(...tied.map((row) => row.participantId));
  }
  return {
    standings,
    qualifierIds:
      unresolvedParticipantIds.length === 0
        ? ranked.slice(0, input.topN).map((row) => row.participantId)
        : [],
    unresolvedParticipantIds,
    canAdvance: unresolvedParticipantIds.length === 0,
  };
}
