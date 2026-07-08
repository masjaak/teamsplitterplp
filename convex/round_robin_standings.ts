export type RoundRobinStandingRow = {
  teamName: string;
  played: number;
  win: number;
  loss: number;
  points: number;
  gameWin: number;
  gameLoss: number;
  scoreDiff: number;
  rank: number;
};

export function computeRoundRobinStandings(
  matches: Array<{
    matchNumber: number;
    teamAName?: string;
    teamBName?: string;
    teamAScore?: number;
    teamBScore?: number;
    winnerTeamName?: string;
    status: string;
  }>,
): RoundRobinStandingRow[] {
  const rows = new Map<string, Omit<RoundRobinStandingRow, "rank"> & { seed: number }>();
  const ensure = (teamName: string) => {
    const existing = rows.get(teamName);
    if (existing) return existing;
    const row = {
      teamName,
      played: 0,
      win: 0,
      loss: 0,
      points: 0,
      gameWin: 0,
      gameLoss: 0,
      scoreDiff: 0,
      seed: rows.size,
    };
    rows.set(teamName, row);
    return row;
  };

  for (const match of matches) {
    const teamAName = (match.teamAName ?? "").trim();
    const teamBName = (match.teamBName ?? "").trim();
    if (!teamAName || !teamBName) continue;
    const a = ensure(teamAName);
    const b = ensure(teamBName);
    if (match.status !== "Finished" || !match.winnerTeamName) continue;

    const scoreA = match.teamAScore ?? 0;
    const scoreB = match.teamBScore ?? 0;
    a.played += 1;
    b.played += 1;
    a.gameWin += scoreA;
    a.gameLoss += scoreB;
    b.gameWin += scoreB;
    b.gameLoss += scoreA;
    a.scoreDiff += scoreA - scoreB;
    b.scoreDiff += scoreB - scoreA;

    if (match.winnerTeamName === teamAName) {
      a.win += 1;
      a.points += 3;
      b.loss += 1;
    } else if (match.winnerTeamName === teamBName) {
      b.win += 1;
      b.points += 3;
      a.loss += 1;
    }
  }

  return [...rows.values()]
    .sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.win !== a.win) return b.win - a.win;
      if (b.scoreDiff !== a.scoreDiff) return b.scoreDiff - a.scoreDiff;
      if (b.gameWin !== a.gameWin) return b.gameWin - a.gameWin;
      return a.seed - b.seed;
    })
    .map(({ seed: _seed, ...row }, index) => ({ ...row, rank: index + 1 }));
}
