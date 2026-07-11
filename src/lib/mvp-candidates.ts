// MVP candidate filter — pure helper for the admin "MVP (opsional)"
// select on each bracket match.
//
// Filters the room's player list down to:
//   1. teamA OR teamB members (by `team_name`)
//   2. NOT in an excluded operational status (Batal / No-show)
//   3. is_valid !== false (admin hard-exclusion stays out)
//
// Sort: teamA players first, then teamB; within each team, by
// created_at ascending so the option list is deterministic across
// reloads.
//
// See `mvp-candidates.test.ts` for the documented invariants.

import type { Player } from "./players";
import { isExcludedFromActive } from "./player-status";

type MatchLike = {
  teamAName?: string;
  teamBName?: string;
};

export function getMvpCandidates(
  match: MatchLike,
  players: Player[],
): Player[] {
  const a = match.teamAName ?? "";
  const b = match.teamBName ?? "";
  // Pre-bucket so we don't iterate twice.
  const teamA: Player[] = [];
  const teamB: Player[] = [];
  for (const p of players) {
    if (!p.is_valid) continue;
    if (isExcludedFromActive(p.status)) continue;
    if (a && p.team_name === a) {
      teamA.push(p);
    } else if (b && p.team_name === b) {
      teamB.push(p);
    }
  }
  const byCreatedAsc = (x: Player, y: Player) =>
    x.created_at < y.created_at ? -1 : x.created_at > y.created_at ? 1 : 0;
  teamA.sort(byCreatedAsc);
  teamB.sort(byCreatedAsc);
  return [...teamA, ...teamB];
}
