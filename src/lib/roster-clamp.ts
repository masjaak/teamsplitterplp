// Defensive clamp for the active match roster display.
//
// 5v5 mabar invariant: each side of a match shows EXACTLY 5 players
// (or fewer if the team is incomplete). The team-splitter enforces
// this at generation time. The admin's regenerate-assignments path
// clears stale teamName values before persisting new ones. But
// rooms split BEFORE those fixes landed may already hold 6+ players
// sharing one teamName in Convex, and we cannot retroactively
// migrate that data without admin intervention.
//
// This helper is the rendering-time safety net: regardless of what
// the data layer holds, the public Jadwal Match active roster
// shows at most `max` players per team.
//
// Pure: same input → same output, no mutation, deterministic order.
//
// See `roster-clamp.test.ts` for the documented state machine and
// the regression case (6-player overfull team from the user's bug
// report).

import type { Player } from "./players";

export type ClampResult = {
  /** First `max` players by created_at ascending — the active match roster. */
  active: Player[];
  /** The remainder. Surface as Cadangan / over-quota indicator if the UI cares. */
  overflow: Player[];
};

const DEFAULT_MAX = 5;

export function clampActiveRoster(
  players: Player[],
  max: number = DEFAULT_MAX,
): ClampResult {
  if (max <= 0) {
    throw new Error("clampActiveRoster: max must be > 0");
  }
  if (players.length === 0) {
    return { active: [], overflow: [] };
  }
  // Sort by created_at ascending so the same 5 players consistently
  // appear in the active roster across reloads. Don't mutate caller's
  // array.
  const sorted = [...players].sort((a, b) =>
    a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0,
  );
  if (sorted.length <= max) {
    return { active: sorted, overflow: [] };
  }
  return {
    active: sorted.slice(0, max),
    overflow: sorted.slice(max),
  };
}
