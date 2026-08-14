// Pure helper that groups bracket matches per round into pairs.
//
// Each pair = the 1-2 matches that feed into the same next-round
// match (via `nextMatchId`). The pair midpoint will visually align
// with the next-round match it feeds, so the renderer can draw a
// clean bracket with horizontal stubs + vertical joins on each pair
// using `display:flex; flex-direction:column; justify-content:
// space-around` + CSS pseudo-elements for the connector lines.
//
// State machine for column.isFinal:
//   - True for the highest-round column (no next round to draw to).
//   - True also for any single-round bracket (1 column total).
//   - False for every earlier round.
//
// Sorting:
//   - Columns ordered by round number ascending.
//   - Pairs WITHIN a column ordered by their feed-target's
//     matchNumber ascending. So the pair feeding Match 5 sits above
//     the pair feeding Match 6.
//   - Matches WITHIN a pair ordered by their own matchNumber
//     ascending (the lower number sits at the top of the pair).
//
// See `bracket-pairs.test.ts` (10 specs) for the canonical contract.

import type { BracketMatchRow } from "./brackets";

export type BracketColumn = {
  round: number;
  /** True when this column is the highest-round column (final). */
  isFinal: boolean;
  /**
   * Pairs within the column. Each inner array is 1-2 matches:
   *   - 2 matches when both feeders into the same next-round match
   *     are in this round (typical single-elimination).
   *   - 1 match when only one feeder exists yet (legacy / partial
   *     data) or when the column is final (singletons).
   */
  pairs: BracketMatchRow[][];
};

export function pairMatchesByNext(
  matches: BracketMatchRow[],
): BracketColumn[] {
  if (matches.length === 0) return [];

  // Step 1: group by round.
  const byRound = new Map<number, BracketMatchRow[]>();
  for (const m of matches) {
    const arr = byRound.get(m.round) ?? [];
    arr.push(m);
    byRound.set(m.round, arr);
  }

  // Lookup: matchId -> matchNumber, used to order pairs by their
  // feed-target.
  const matchNumberById = new Map<string, number>();
  for (const m of matches) matchNumberById.set(m._id, m.matchNumber);

  const sortedRounds = [...byRound.keys()].sort((a, b) => a - b);
  const lastRound = sortedRounds[sortedRounds.length - 1];

  return sortedRounds.map((round) => {
    const isFinal = round === lastRound;
    const roundMatches = byRound.get(round) ?? [];

    // For non-final rounds: bucket by nextMatchId. Matches without
    // nextMatchId fall into a synthetic "no-target" bucket so they
    // still render (singletons).
    // For final round: every match is its own singleton pair.
    if (isFinal) {
      const pairs = [...roundMatches]
        .sort((a, b) => a.matchNumber - b.matchNumber)
        .map((m) => [m]);
      return { round, isFinal: true, pairs };
    }

    const buckets = new Map<string, BracketMatchRow[]>();
    const orphanKey = "__orphan__";
    for (const m of roundMatches) {
      const key = m.nextMatchId ?? orphanKey;
      const arr = buckets.get(key) ?? [];
      arr.push(m);
      buckets.set(key, arr);
    }

    // Order each bucket's contents by matchNumber.
    for (const arr of buckets.values()) {
      arr.sort((a, b) => a.matchNumber - b.matchNumber);
    }

    // Sort buckets by their feed-target's matchNumber ascending.
    // Orphan bucket (no nextMatchId) sorts to the end.
    const ordered = [...buckets.entries()].sort(([keyA], [keyB]) => {
      if (keyA === orphanKey) return 1;
      if (keyB === orphanKey) return -1;
      const a = matchNumberById.get(keyA) ?? Number.POSITIVE_INFINITY;
      const b = matchNumberById.get(keyB) ?? Number.POSITIVE_INFINITY;
      return a - b;
    });

    return {
      round,
      isFinal: false,
      pairs: ordered.map(([, group]) => group),
    };
  });
}
