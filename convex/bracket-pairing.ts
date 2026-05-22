// Pure pairing logic for bracket Round 1.
//
// State machine documented in the test fixture: even count → matches only,
// odd count → one BYE + (n-1)/2 matches. No team appears twice.
//
// Kept dependency-free so it runs on both the Convex server and in unit
// tests without any DB / framework imports.

export type PairedMatch = {
  matchNumber: number;
  teamA: string;
  teamB: string;
};

export type Pairing = {
  matches: PairedMatch[];
  byeTeam?: string;
};

const EMPTY_OR_ONE_ERROR = "Butuh minimal 2 team untuk generate bracket.";

/**
 * Fisher-Yates shuffle. Pure given the rng. Does not mutate input.
 */
function shuffle<T>(input: ReadonlyArray<T>, rng: () => number): T[] {
  const out = input.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/**
 * Pair the given teams randomly. The first team in odd-count input gets
 * shuffled along with the rest, and the trailing team after shuffle is
 * assigned a BYE — this guarantees BYE selection is also random.
 *
 * Throws when fewer than 2 teams are provided.
 */
export function pairTeamsRandom(
  teams: ReadonlyArray<string>,
  rng: () => number = Math.random,
): Pairing {
  if (teams.length < 2) {
    throw new Error(EMPTY_OR_ONE_ERROR);
  }

  const shuffled = shuffle(teams, rng);

  let byeTeam: string | undefined;
  let pool: string[];
  if (shuffled.length % 2 === 1) {
    // Bye goes to the trailing team after shuffle.
    byeTeam = shuffled[shuffled.length - 1];
    pool = shuffled.slice(0, -1);
  } else {
    pool = shuffled;
  }

  const matches: PairedMatch[] = [];
  for (let i = 0; i < pool.length; i += 2) {
    matches.push({
      matchNumber: matches.length + 1,
      teamA: pool[i],
      teamB: pool[i + 1],
    });
  }

  return byeTeam ? { matches, byeTeam } : { matches };
}
