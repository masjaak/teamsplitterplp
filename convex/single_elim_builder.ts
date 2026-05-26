// Pure builder for the FULL single-elimination bracket tree.
// Generates every match across every round upfront with `nextMatchNumber`
// + `nextSlot` linking, so the Convex mutation can persist the whole
// structure in one shot — and the visual Bracket Board can render
// real connectors + "Winner Match X" placeholders for slots not yet
// decided.
//
// Why "v2" / replaces lazy progression:
//   The previous bracket generator only created round-1 matches.
//   Round 2+ were created on-demand by `maybeAdvanceRound` once
//   each round finished. With 10 teams that meant the admin saw
//   5 round-1 matches all labeled "Final" because no later rounds
//   existed yet — making the visual bracket impossible to draw.
//
// Standard 10-team layout (per spec):
//   Round 1 (Play-In): 2 matches  (4 teams play, 6 get bye)
//   Round 2 (QF):      4 matches  (6 byes + 2 play-in winner slots)
//   Round 3 (SF):      2 matches  (winner slots from QF)
//   Round 4 (Final):   1 match    (winner slots from SF)
//   Total: 9 matches.
//
// Algorithm:
//   B = largest power of 2 <= N.
//   playInCount = N - B           (matches in round 1 if any)
//   byeCount    = N - 2*playInCount  (top seeds skip round 1)
//
// Bye teams are NOT separate match rows; they are placed directly
// in their first real match (round 2 entrant slot). This matches the
// user spec: "10 teams: 6 get bye to QF" — the bye teams aren't "in
// a round 1 bye match", they sit in the QF slot from the start.
//
// See `single-elim-builder.test.ts` (10 specs) for canonical contract.

export type SeedMatch = {
  /** 1-based round number, ascending. Round 1 is play-in (or R1
   *  proper when team count is a power of 2). */
  round: number;
  /** Globally unique match number, 1-based, ascending across rounds. */
  matchNumber: number;
  teamA?: string;
  teamB?: string;
  /** Reserved for legacy. New v2 builder never produces bye rows
   *  (byes go directly into their round-2 slot). */
  byeTeam?: string;
  status: "Upcoming";
  /** Match number of the downstream slot this match feeds into.
   *  Undefined for the final round's match. */
  nextMatchNumber?: number;
  nextSlot?: "A" | "B";
};

export type SingleEliminationStructure = {
  matches: SeedMatch[];
  totalRounds: number;
};

function largestPowerOf2AtMost(n: number): number {
  let p = 1;
  while (p * 2 <= n) p *= 2;
  return p;
}

export function buildSingleEliminationStructure(
  teamNames: readonly string[],
): SingleEliminationStructure {
  if (teamNames.length < 2) {
    throw new Error("Butuh minimal 2 team untuk bracket.");
  }
  const N = teamNames.length;
  const B = largestPowerOf2AtMost(N);
  const playInCount = N - B;
  const byeCount = N - 2 * playInCount;
  const hasPlayIn = playInCount > 0;
  const totalRoundsForMain = Math.log2(B); // integer because B is a power of 2
  const totalRounds = (hasPlayIn ? 1 : 0) + totalRoundsForMain;

  const matches: SeedMatch[] = [];
  let nextMatchNumber = 1;

  // Round 1 — play-in matches (if any).
  // Bottom 2*playInCount seeds play; top byeCount seeds skip.
  // Pair them sequentially: t[byeCount] vs t[byeCount+1], etc.
  const playInMatches: SeedMatch[] = [];
  if (hasPlayIn) {
    for (let i = 0; i < playInCount; i++) {
      const m: SeedMatch = {
        round: 1,
        matchNumber: nextMatchNumber++,
        teamA: teamNames[byeCount + 2 * i],
        teamB: teamNames[byeCount + 2 * i + 1],
        status: "Upcoming",
      };
      matches.push(m);
      playInMatches.push(m);
    }
  }

  // Round 2 (or round 1 if no play-in) — first round of the main
  // size-B bracket. B/2 matches.
  // Entrants (B total): byes first, then play-in winner placeholders.
  const startMainRound = hasPlayIn ? 2 : 1;
  let prevRoundMatches: SeedMatch[] = [];

  for (let r = 0; r < totalRoundsForMain; r++) {
    const round = startMainRound + r;
    const matchesInThisRound = B / Math.pow(2, r + 1);
    const newMatches: SeedMatch[] = [];

    if (r === 0) {
      // First main round: pair up byes + play-in winner placeholders.
      for (let i = 0; i < matchesInThisRound; i++) {
        const slotAIdx = i * 2;
        const slotBIdx = i * 2 + 1;
        const m: SeedMatch = {
          round,
          matchNumber: nextMatchNumber++,
          status: "Upcoming",
        };
        // Slot A
        if (slotAIdx < byeCount) {
          m.teamA = teamNames[slotAIdx];
        } else {
          // play-in winner placeholder
          const playInIdx = slotAIdx - byeCount;
          if (playInIdx < playInMatches.length) {
            playInMatches[playInIdx].nextMatchNumber = m.matchNumber;
            playInMatches[playInIdx].nextSlot = "A";
          }
        }
        // Slot B
        if (slotBIdx < byeCount) {
          m.teamB = teamNames[slotBIdx];
        } else {
          const playInIdx = slotBIdx - byeCount;
          if (playInIdx < playInMatches.length) {
            playInMatches[playInIdx].nextMatchNumber = m.matchNumber;
            playInMatches[playInIdx].nextSlot = "B";
          }
        }
        newMatches.push(m);
      }
    } else {
      // Subsequent main rounds: each match takes 2 winners from
      // the previous round.
      for (let i = 0; i < matchesInThisRound; i++) {
        const m: SeedMatch = {
          round,
          matchNumber: nextMatchNumber++,
          status: "Upcoming",
        };
        const feedAIdx = i * 2;
        const feedBIdx = i * 2 + 1;
        if (prevRoundMatches[feedAIdx]) {
          prevRoundMatches[feedAIdx].nextMatchNumber = m.matchNumber;
          prevRoundMatches[feedAIdx].nextSlot = "A";
        }
        if (prevRoundMatches[feedBIdx]) {
          prevRoundMatches[feedBIdx].nextMatchNumber = m.matchNumber;
          prevRoundMatches[feedBIdx].nextSlot = "B";
        }
        newMatches.push(m);
      }
    }

    for (const m of newMatches) matches.push(m);
    prevRoundMatches = newMatches;
  }

  return { matches, totalRounds };
}
