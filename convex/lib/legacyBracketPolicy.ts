import {
  isTournamentFormat,
  type TournamentFormat,
} from "../tournament_format";

// ---------------------------------------------------------------------------
// State machines (documented here + in convex/brackets-state.test.ts):
//
//   Bracket: Draft → Active (on first round generated)
//                 → Finished (when champion decided)
//                 → Draft (on resetBracket)
//
//   Match:   Upcoming ↔ Finished (admin sets / clears winner)
//            Bye      (terminal at creation, never transitions)
//
// Side effects on transition:
//   - When a Match in round N becomes Finished AND every other match in
//     round N is Finished or Bye, materialize round N+1 by reading the
//     winners + bye-winners.
//   - When the final match is Finished, set bracket.status = Finished and
//     bracket.championTeamName.
// ---------------------------------------------------------------------------

export const BRACKET_STATUS = {
  Draft: "Draft",
  Active: "Active",
  Finished: "Finished",
} as const;

export const MATCH_STATUS = {
  Upcoming: "Upcoming",
  Finished: "Finished",
  Bye: "Bye",
} as const;

export function normalizeRequestedFormat(value: unknown): TournamentFormat {
  if (isTournamentFormat(value)) return value;
  return "double_elimination";
}
