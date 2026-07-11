// Active-team capacity guard — pure helper used by the
// `updatePlayer` Convex mutation to block restores that would
// overflow a team beyond 5 active players.
//
// Why this exists:
// The known scenario:
//   1. Team RM has 5 active players.
//   2. Admin marks player A as Batal/No-show. RM still references
//      A via team_name, but the public clamp filters them out, so
//      the active-match panel shows 4.
//   3. Admin promotes Cadangan B into RM. RM now has 5 active
//      (4 originals + B), plus 1 inactive (A) — all 6 reference
//      team_name="RM".
//   4. Admin restores player A back to Ready/Tentative/Cadangan.
//      The data layer now has 6 active references to RM.
//      Public render-time `clampActiveRoster` silently drops the
//      sixth, hiding the inconsistency.
//
// This helper catches the restore at mutation time and rejects it
// with a clear admin-facing message, instead of silently producing
// 6-player data and relying on the render clamp.
//
// See `active-team-guard.test.ts` for the documented state machine.

const EXCLUDED_STATUSES = new Set<string>(["Batal", "No-show"]);

export type RestoreCheck =
  | { allowed: true }
  | { allowed: false; reason: string };

export type CanRestoreToActiveOpts = {
  /** Player's current status BEFORE the patch. */
  fromStatus: string;
  /** Status the admin is patching to. */
  toStatus: string;
  /** Player's currently-assigned team_name. Empty string ⇒ no team. */
  teamName: string;
  /** Active-eligible OTHER players already on this team (caller
   *  computes — exclude self, exclude is_valid=false, exclude
   *  Batal/No-show). */
  teamActiveCount: number;
  /** Capacity. Default 5 (Mobile Legends). */
  max?: number;
};

export function canRestoreToActive(
  opts: CanRestoreToActiveOpts,
): RestoreCheck {
  const max = opts.max ?? 5;
  const team = (opts.teamName ?? "").trim();
  // No team to overflow into — always allowed.
  if (!team) return { allowed: true };

  const fromExcluded = EXCLUDED_STATUSES.has(opts.fromStatus);
  const toExcluded = EXCLUDED_STATUSES.has(opts.toStatus);
  // Only fire the guard for restores: excluded → active-eligible.
  if (!(fromExcluded && !toExcluded)) return { allowed: true };

  if (opts.teamActiveCount >= max) {
    return {
      allowed: false,
      reason:
        "Team penuh. Tandai 1 player aktif di team ini sebagai Batal/No-show dulu, atau pindahkan player ini ke team lain.",
    };
  }
  return { allowed: true };
}

/**
 * Re-export so callers (Convex mutations) can use the same set
 * without importing src/.
 */
export const ACTIVE_TEAM_EXCLUDED_STATUSES = EXCLUDED_STATUSES;

export type CanPromoteToTeamOpts = {
  /** Target team's `team_name`. Empty string ⇒ no team to overflow. */
  teamName: string;
  /** Active-eligible OTHER players already on this team — caller
   *  computes (exclude self, is_valid=false, Batal/No-show). */
  teamActiveCount: number;
  /** Capacity. Default 5 (Mobile Legends). */
  max?: number;
};

/**
 * Used by the `promotePlayerToTeam` Convex mutation. Returns blocked
 * when the target team is already at capacity. Restore-side guard
 * (`canRestoreToActive`) and promote-side guard share the same
 * capacity check; this helper just handles the simpler "going INTO
 * a team" case where there's no excluded-status transition to gate.
 */
export function canPromoteToTeam(
  opts: CanPromoteToTeamOpts,
): RestoreCheck {
  const max = opts.max ?? 5;
  const team = (opts.teamName ?? "").trim();
  // Defensive: caller mutation rejects empty teamName first, so this
  // path is dead in practice but kept here so the helper never panics
  // on missing input.
  if (!team) return { allowed: true };
  if (opts.teamActiveCount >= max) {
    return {
      allowed: false,
      reason:
        "Team penuh. Tandai 1 player aktif di team tujuan sebagai Batal/No-show dulu, atau pilih team lain.",
    };
  }
  return { allowed: true };
}
