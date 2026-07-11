// Player operational status helpers — Tuesday-ready cadangan flow.
//
// Status union is widened conceptually here, but the underlying
// schema column is `v.string()` so this is purely a UI / display
// contract — no Convex schema migration needed.
//
//   Existing eligible:  Ready | Tentative | Cadangan
//   New excluded:       Batal | No-show
//
// "Excluded" means the player no longer counts as part of an active
// team roster on the public page. The player record is preserved
// (admin keeps history; promote-cadangan flow can still move others
// into their slot).
//
// See `player-status.test.ts` for the documented priority ladder of
// derivePromotionRole.

import type { Player } from "./players";

/**
 * Canonical list of statuses that exclude a player from the active
 * roster on the public page. Kept as a Set for O(1) lookup.
 */
export const EXCLUDED_FROM_ACTIVE_STATUSES = new Set<string>([
  "Batal",
  "No-show",
]);

export function isExcludedFromActive(status: string): boolean {
  return EXCLUDED_FROM_ACTIVE_STATUSES.has(status);
}

/**
 * Return only players who count toward the active match roster.
 * Pure — does not mutate the input array.
 */
export function getActivePlayers(players: Player[]): Player[] {
  return players.filter((p) => !isExcludedFromActive(p.status));
}

/**
 * Decide which role to assign to a Cadangan being promoted into a
 * team that lost an active player. Priority:
 *   1. cadangan can play missingRole (matches main or secondary)
 *   2. cadangan's preferred main_role
 *   3. cadangan's secondary_role
 *   4. "Flex"
 */
export function derivePromotionRole(
  missingRole: string,
  cadangan: Player,
): string {
  const missing = (missingRole ?? "").trim();
  const main = (cadangan.main_role ?? "").trim();
  const sec = (cadangan.secondary_role ?? "").trim();
  if (missing && (missing === main || missing === sec)) return missing;
  if (main) return main;
  if (sec) return sec;
  return "Flex";
}
