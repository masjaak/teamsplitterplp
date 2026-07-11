// Reset Teams orchestration — pure function with injectable side effects.
//
// State machine for "Reset Teams" admin action:
//
//   States:    TeamsAssigned (players have teamName, bracket exists)
//              Empty         (no teamName on players, no bracket)
//
//   Event:     ResetTeams (admin clicks "Reset Teams" button)
//
//   Transitions:
//     TeamsAssigned --ResetTeams--> Empty
//     Empty         --ResetTeams--> Empty (idempotent)
//
//   Side effects (must both run, can run in parallel):
//     1. clearAssignments(roomCode)   — strips player.teamName for every
//                                       player in the room
//     2. resetBracket(roomCode)       — deletes the bracket + matches +
//                                       scores so a re-Split + Generate
//                                       starts fresh with the new random
//                                       team identities
//
//   Guards:
//     - roomCode must be non-empty after trim. We reject this explicitly
//       so callers with a stale state don't silently no-op.
//
// Why this exists as a separate file:
// `handleReset` in admin.tsx used to only call (1). After Reset + Split,
// the bracket UI kept showing the OLD 4 team names from the prior
// bracket because (2) never ran. Extracting the orchestration here
// makes the contract testable without needing a React renderer.

export type ResetTeamsDeps = {
  /** Wipes player.teamName for every player in this room. */
  clearAssignments: (roomCode: string) => Promise<unknown>;
  /** Deletes the bracket + bracket_matches for this room. */
  resetBracket: (roomCode: string) => Promise<unknown>;
};

export async function resetTeamsForRoom(
  roomCode: string,
  deps: ResetTeamsDeps,
): Promise<void> {
  const code = roomCode.trim();
  if (!code) {
    throw new Error("resetTeamsForRoom: roomCode is required.");
  }
  // Run in parallel — both target different Convex tables and don't
  // depend on each other's success.
  await Promise.all([
    deps.clearAssignments(code),
    deps.resetBracket(code),
  ]);
}
