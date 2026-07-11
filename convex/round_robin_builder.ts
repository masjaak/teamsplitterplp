export type RoundRobinMatchSeed = {
  round: number;
  matchNumber: number;
  teamA: string;
  teamB: string;
  status: "Upcoming";
};

export type RoundRobinStructure = {
  matches: RoundRobinMatchSeed[];
  totalRounds: number;
};

type TeamOrBye = string | null;

export function buildRoundRobinStructure(
  teamNames: readonly string[],
): RoundRobinStructure {
  if (teamNames.length < 2) {
    throw new Error("Butuh minimal 2 team untuk round robin.");
  }

  const teams: TeamOrBye[] = [...teamNames];
  if (teams.length % 2 === 1) teams.push(null);

  const totalRounds = teams.length - 1;
  const half = teams.length / 2;
  const matches: RoundRobinMatchSeed[] = [];
  let matchNumber = 1;
  let rotation = [...teams];

  for (let round = 1; round <= totalRounds; round++) {
    for (let i = 0; i < half; i++) {
      const a = rotation[i];
      const b = rotation[rotation.length - 1 - i];
      if (a && b) {
        matches.push({
          round,
          matchNumber: matchNumber++,
          teamA: round % 2 === 0 ? b : a,
          teamB: round % 2 === 0 ? a : b,
          status: "Upcoming",
        });
      }
    }
    const fixed = rotation[0];
    const rest = rotation.slice(1);
    const last = rest.pop();
    rotation = [fixed, last ?? null, ...rest];
  }

  return { matches, totalRounds };
}
