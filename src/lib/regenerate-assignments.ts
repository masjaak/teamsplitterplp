// regenerateTeamAssignments — admin's Split Team / Acak Ulang
// orchestrator. Pure function with injectable side effects so the
// "clear-before-assign" contract is testable without Convex.
//
// See `regenerate-assignments.test.ts` for the documented state machine.
//
// Why this exists:
// Previous implementation called only assignTeamsToPlayers when the
// admin re-ran Split Team. If the new split produced 4 teams of 5 (=20
// players) but the previous split had 5 teams of 5 (=25 players),
// then the 5 leftover players from the old split kept their old
// teamName values in Convex. The public roster groups by teamName, so
// suddenly that team appeared with 6+ members — matching the user's
// "team has 6 players" bug exactly.
//
// Fix: clear all teamName/assignedRole values in the room first, then
// write the new assignments. Two awaits — a brief intermediate state
// where everyone is unassigned, but UI re-renders only after both
// complete.

export type TeamAssignment = {
  playerId: string;
  teamName: string;
  /** Optional final role chosen by Split Team. */
  assignedRole?: string;
};

export type RegenerateAssignmentsDeps = {
  /** Wipes teamName + assignedRole for every player in the room. */
  clearAssignments: (roomCode: string) => Promise<unknown>;
  /** Writes the new team + role per listed player. */
  assignAssignments: (
    roomCode: string,
    assignments: TeamAssignment[],
  ) => Promise<unknown>;
};

export async function regenerateTeamAssignments(
  roomCode: string,
  newAssignments: TeamAssignment[],
  deps: RegenerateAssignmentsDeps,
): Promise<void> {
  const code = roomCode.trim();
  if (!code) {
    throw new Error("regenerateTeamAssignments: roomCode is required.");
  }
  // Order matters: clear first so the brief intermediate state is
  // "everyone unassigned" rather than "some old + some new".
  await deps.clearAssignments(code);
  // Skip the second roundtrip when there's nothing to write — the
  // splitter occasionally produces 0 teams (small mabar / not enough
  // valid players), in which case the clear is the whole change.
  if (newAssignments.length === 0) return;
  await deps.assignAssignments(code, newAssignments);
}
