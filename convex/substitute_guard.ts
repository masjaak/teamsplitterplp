// Pure validator for the admin Ganti Pemain (substitute) flow.
// Returns the same shape as canRestoreToActive / canPromoteToTeam
// in active_team_guard.ts so the admin UI surfaces consistent
// error messages whether the check fires client-side OR server-side.
//
// State machine — all rules must hold:
//   1. outgoing.is_valid (not soft-deleted)
//   2. outgoing.status === "Ready" / "Tentative" / "Cadangan"
//      (active-eligible — not Batal / No-show)
//   3. outgoing.team_name is non-empty (player is actually in a team)
//   4. incoming.is_valid
//   5. incoming.status is active-eligible
//   6. incoming.team_name is empty (incoming isn't already in an
//      active team)
//   7. outgoing.roomId === incoming.roomId
//   8. outgoing !== incoming (no self-substitute)
//   9. outgoingStatus is "Batal" OR "No-show" only
//  10. outgoing's team has at least one Upcoming match left
//      (previous Finished matches do NOT block — a team that
//       advanced still has live roster needs)
//
// Pure — no DB access. The Convex mutation queries data and passes
// `outgoingTeamHasUpcomingMatch` as a precomputed boolean.
//
// See `substitute_guard.test.ts` (12 specs) for canonical contract.

const ACTIVE_ELIGIBLE_STATUSES = new Set<string>([
  "Ready",
  "Tentative",
  "Cadangan",
]);

const ALLOWED_OUTGOING_STATUSES = new Set<string>(["Batal", "No-show"]);

export type SubstituteCheck =
  | { allowed: true }
  | { allowed: false; reason: string };

type PlayerLike = {
  isValid: boolean;
  teamName?: string;
  status: string;
  roomId?: string;
};

export type CanSubstituteOpts = {
  outgoing: PlayerLike;
  incoming: PlayerLike;
  outgoingStatus: string;
  /**
   * True when the outgoing's team has at least one Upcoming
   * (non-Finished) match remaining. Computed by the mutation via a
   * `bracketMatches` query. Replaces the old
   * `outgoingTeamHasFinishedMatch` flag, which incorrectly blocked
   * teams that had advanced past round 1 (any Finished match made
   * the validator reject — but those teams have legitimate Upcoming
   * matches and should still allow substitution).
   */
  outgoingTeamHasUpcomingMatch: boolean;
  /**
   * True when incoming.teamName refers to a team that has NO upcoming
   * matches (already eliminated / done). Lets players from losing
   * teams substitute into still-active teams. Optional — default
   * `false` (= old conservative behavior: must have empty teamName).
   */
  incomingTeamEliminated?: boolean;
};

export function canSubstitutePlayer(opts: CanSubstituteOpts): SubstituteCheck {
  if (opts.outgoing === opts.incoming) {
    return {
      allowed: false,
      reason: "Pemain pengganti tidak boleh sama dengan yang diganti.",
    };
  }
  if (!ALLOWED_OUTGOING_STATUSES.has(opts.outgoingStatus)) {
    return {
      allowed: false,
      reason:
        "Status pemain lama harus 'Batal' atau 'No-show'.",
    };
  }
  // OUTGOING checks
  if (!opts.outgoing.isValid) {
    return {
      allowed: false,
      reason: "Pemain lama sudah ditandai invalid.",
    };
  }
  if (!ACTIVE_ELIGIBLE_STATUSES.has(opts.outgoing.status)) {
    return {
      allowed: false,
      reason: "Pemain lama bukan player aktif (sudah Batal/No-show).",
    };
  }
  if (!opts.outgoing.teamName || !opts.outgoing.teamName.trim()) {
    return {
      allowed: false,
      reason: "Pemain lama belum dapat team — tidak ada slot untuk diganti.",
    };
  }
  // INCOMING checks
  if (!opts.incoming.isValid) {
    return {
      allowed: false,
      reason: "Pemain pengganti sudah ditandai invalid.",
    };
  }
  if (!ACTIVE_ELIGIBLE_STATUSES.has(opts.incoming.status)) {
    return {
      allowed: false,
      reason: "Pemain pengganti tidak aktif (Batal/No-show).",
    };
  }
  if (opts.incoming.teamName && opts.incoming.teamName.trim()) {
    // Incoming has a team_name — allowed ONLY if that team is
    // already eliminated from the bracket (no upcoming matches).
    // Players from eliminated teams become "free agents" who can
    // sub into still-active teams. This is the live-mabar
    // workflow: a team that lost in the play-in can lend its
    // players to surviving teams that need replacements.
    if (!opts.incomingTeamEliminated) {
      return {
        allowed: false,
        reason:
          "Pemain pengganti masih di team aktif (team-nya masih punya match upcoming). Pilih dari player yang team-nya sudah kalah / tereliminasi, atau dari yang belum punya team.",
      };
    }
  }
  // ROOM check
  if (opts.outgoing.roomId !== opts.incoming.roomId) {
    return {
      allowed: false,
      reason: "Pemain pengganti dari room berbeda.",
    };
  }
  // UPCOMING-MATCH check: a team is eligible for substitution as
  // long as it has at least one match left to play. Previous
  // Finished matches do NOT block substitution — a team that won
  // R1 and is now in the Final still has live roster needs.
  if (!opts.outgoingTeamHasUpcomingMatch) {
    return {
      allowed: false,
      reason: "Team ini sudah tidak punya match berikutnya.",
    };
  }
  return { allowed: true };
}
