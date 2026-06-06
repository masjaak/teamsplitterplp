// Team-registration quota — pure helpers shared by the public form, the
// public room banner, and the server-side mutation guard.
//
// State machine (regression-tested in team-registration-quota.test.ts):
//
//   used = 0          → 0/4, remaining=4, full=false
//   used in [1..3]    → used/4, remaining=4-used, full=false
//   used >= 4         → used/4, remaining=0, full=true
//   used < 0 / NaN    → defaults to 0 (defensive)
//
// Why a constant rather than a per-room column: every room currently
// has the same 4-team cap (1 mabar = 4 squads × 4 players = 16 slots).
// If a future room ever needs a different cap, swap this for a
// `room.maxTeams` lookup in one place — the pure helper signature
// stays the same.

export const TEAM_REGISTRATION_MAX = 4;

export type TeamRegistrationQuota = {
  /** Teams already registered (clamped to ≥ 0). */
  used: number;
  /** Hard cap (TEAM_REGISTRATION_MAX). */
  max: number;
  /** How many more teams can still register (clamped to ≥ 0). */
  remaining: number;
  /** True iff `used >= max`. */
  full: boolean;
};

function normaliseUsed(used: unknown): number {
  if (typeof used !== "number" || !Number.isFinite(used)) return 0;
  const n = Math.floor(used);
  return n < 0 ? 0 : n;
}

export function getTeamRegistrationQuota(used: number): TeamRegistrationQuota {
  const u = normaliseUsed(used);
  const max = TEAM_REGISTRATION_MAX;
  const remaining = Math.max(0, max - u);
  return {
    used: u,
    max,
    remaining,
    full: u >= max,
  };
}

export function canRegisterAnotherTeam(used: number): boolean {
  return !getTeamRegistrationQuota(used).full;
}
