// Pure deriver for the "submitted user confirmation" card on the
// public room page. Maps (currentPlayer, allPlayers, lockNickname)
// into one of four explicit states, so the JSX rendering stays
// trivial and every state transition is regression-tested.
//
// See `personal-confirmation.test.ts` for the full state machine.

import type { Player } from "./players";

export type ConfirmationViewModel =
  /** Couldn't find the player record. Fall back to the lock data. */
  | { kind: "Generic"; nickname: string }
  /** User submitted; admin hasn't run Split Team yet. */
  | { kind: "Waiting"; nickname: string; preferRoles: string }
  /** User has been assigned to a team. */
  | {
      kind: "HasTeam";
      nickname: string;
      teamName: string;
      finalRole: string;
    }
  /** Split has run but user wasn't placed in a team. */
  | { kind: "Cadangan"; nickname: string; preferRoles: string };

function buildPreferRoles(p: Player): string {
  const main = p.main_role || "";
  const sec = p.secondary_role || "";
  if (main && sec) return `${main} / ${sec}`;
  return main || sec;
}

function someoneHasTeam(players: Player[]): boolean {
  for (const p of players) {
    if (p.team_name) return true;
  }
  return false;
}

export function derivePersonalConfirmation(
  me: Player | null,
  allPlayers: Player[],
  lockNickname: string,
): ConfirmationViewModel {
  // No player record found → fallback. Keeps the card rendering even
  // when (rare) the player row was deleted / archived but localStorage
  // still has the lock.
  if (!me) {
    return { kind: "Generic", nickname: lockNickname };
  }

  // User has a team — show team + final role. Final role priority:
  // assigned_role (set by Split Team) over main_role.
  if (me.team_name) {
    const finalRole =
      (me.assigned_role || "").trim() || (me.main_role || "").trim();
    return {
      kind: "HasTeam",
      nickname: me.nickname,
      teamName: me.team_name,
      finalRole,
    };
  }

  // No team for this player. If someone else has a team, the split
  // has run and this player is on the bench. Otherwise we're still
  // waiting for the split.
  if (someoneHasTeam(allPlayers)) {
    return {
      kind: "Cadangan",
      nickname: me.nickname,
      preferRoles: buildPreferRoles(me),
    };
  }
  return {
    kind: "Waiting",
    nickname: me.nickname,
    preferRoles: buildPreferRoles(me),
  };
}
