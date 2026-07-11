// Tournament-builder mutation guards — pure helpers used by the
// `assignTeamToSlot` and `startTournament` Convex mutations to decide
// whether the requested action is allowed.
//
// The mutations stay thin: they load plain rows from the DB, normalise
// them into the `R1MatchView` / `BracketView` shapes below, and call a
// guard. The mutation throws a `ConvexError` if the guard says no, and
// proceeds with the DB write if it says yes. This split lets vitest
// regression-test every transition without spinning up a Convex
// runtime — see `tournament_builder_guards.test.ts` for the table.
//
// State machine:
//
//   canAssignTeamToSlot:
//     bracket missing      → not allowed (not found)
//     bracket not Draft    → not allowed (already started)
//     match not first round→ not allowed (R1 only)
//     target slot is BYE   → not allowed
//     name conflicts with another assigned slot (case-insensitive)
//                          → not allowed (duplicate)
//     name null / undefined→ allowed (clearing the seat)
//     otherwise            → allowed
//
//   canStartTournament:
//     bracket missing       → not allowed (not found)
//     bracket not Draft     → not allowed (already started)
//     no R1 matches loaded  → not allowed (defensive)
//     fewer than 2 assigned → not allowed (need ≥2 real teams)
//     otherwise             → allowed (empty seats become BYE at start)

export type GuardResult =
  | { allowed: true }
  | { allowed: false; reason: string };

/** Minimal projection of `brackets` row needed by these guards. */
export type BracketView = {
  status: "Draft" | "Active" | "Finished";
};

/** Minimal projection of a `bracketMatches` row in the first round. */
export type R1MatchView = {
  id: string;
  isFirstRound: boolean;
  teamAName?: string;
  teamBName?: string;
  slotABye?: boolean;
  slotBBye?: boolean;
};

export type CanAssignTeamToSlotOpts = {
  bracket: BracketView | null;
  match: R1MatchView;
  slot: "A" | "B";
  /** New team name (already-validated string), or null/undefined to clear. */
  name: string | null | undefined;
  /** Other R1 matches in the same bracket, used for duplicate detection. */
  otherR1Matches: R1MatchView[];
};

export function canAssignTeamToSlot(opts: CanAssignTeamToSlotOpts): GuardResult {
  if (!opts.bracket) {
    return { allowed: false, reason: "Bracket tidak ditemukan." };
  }
  if (opts.bracket.status !== "Draft") {
    return {
      allowed: false,
      reason: "Bracket sudah berjalan — slot tidak bisa diubah.",
    };
  }
  if (!opts.match.isFirstRound) {
    return {
      allowed: false,
      reason: "Slot hanya bisa diisi di ronde pertama.",
    };
  }
  const targetIsBye =
    opts.slot === "A" ? !!opts.match.slotABye : !!opts.match.slotBBye;
  if (targetIsBye) {
    return { allowed: false, reason: "Slot ini adalah BYE." };
  }

  // Clearing the seat is always fine (subject to the checks above).
  if (opts.name === null || opts.name === undefined) {
    return { allowed: true };
  }
  const trimmed = opts.name.trim();
  if (trimmed.length === 0) return { allowed: true };

  // Duplicate detection — same team can only occupy one R1 slot. The
  // CURRENT slot's existing value is ignored: admin overwriting their
  // own pick is allowed.
  const lower = trimmed.toLowerCase();
  for (const m of opts.otherR1Matches) {
    if (m.id === opts.match.id) continue;
    if ((m.teamAName ?? "").toLowerCase() === lower) {
      return { allowed: false, reason: "Team sudah dipasang di slot lain." };
    }
    if ((m.teamBName ?? "").toLowerCase() === lower) {
      return { allowed: false, reason: "Team sudah dipasang di slot lain." };
    }
  }
  return { allowed: true };
}

export type CanStartTournamentOpts = {
  bracket: BracketView | null;
  /** Every first-round match (winner-side R1 for double elim). */
  r1Matches: R1MatchView[];
};

export function canStartTournament(opts: CanStartTournamentOpts): GuardResult {
  if (!opts.bracket) {
    return { allowed: false, reason: "Bracket tidak ditemukan." };
  }
  if (opts.bracket.status !== "Draft") {
    return { allowed: false, reason: "Tournament sudah dimulai." };
  }
  if (opts.r1Matches.length === 0) {
    // Defensive: a bracket with no R1 matches is corrupt state. Refuse
    // to "start" something that has no opening round.
    return {
      allowed: false,
      reason: "Bracket belum memiliki ronde pertama.",
    };
  }
  // Phase 8.1 contract: empty non-BYE seats are auto-promoted to BYE
  // at start time. The only hard floor is "at least 2 teams must be
  // playing" — anything less means the tournament has nothing to run.
  let assigned = 0;
  for (const m of opts.r1Matches) {
    if (m.teamAName) assigned++;
    if (m.teamBName) assigned++;
  }
  if (assigned < 2) {
    return {
      allowed: false,
      reason: "Minimal 2 team harus di-assign sebelum start.",
    };
  }
  return { allowed: true };
}
