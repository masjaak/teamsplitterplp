// Detect "legacy" / casual-match-list bracket data — rooms whose
// brackets were generated before the full single-elimination tree
// builder shipped. Those brackets only have round-1 rows and zero
// `nextMatchId` wiring; the Bracket Board uses this to:
//
//   - skip the misleading "Final" round label
//   - surface a warning telling admin to Reset + Generate to upgrade
//   - keep matches visible so the mabar can still finish without
//     data loss
//
// Pure / deterministic / no I/O. See `legacy-bracket.test.ts`
// (5 specs) for the canonical contract.

import type { BracketMatchRow } from "./brackets";

const LEGACY_MIN_MATCH_COUNT = 2;

export function isLegacyBracket(matches: BracketMatchRow[]): boolean {
  if (matches.length < LEGACY_MIN_MATCH_COUNT) return false;
  const rounds = new Set(matches.map((m) => m.round));
  if (rounds.size !== 1) return false;
  return matches.every((m) => !m.nextMatchId);
}
