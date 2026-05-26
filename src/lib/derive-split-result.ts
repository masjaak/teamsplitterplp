// Pure helper that REBUILDS a SplitResult-shaped view from already-
// persisted player rows. Used by the admin route after a refresh so
// the "Hasil Split Team" panel re-populates from Convex data WITHOUT
// re-running the random splitter.
//
// CRITICAL — this helper must NEVER call splitTeams / shuffle / pick
// random branded teams. The whole point is to avoid re-randomizing
// after a page refresh. Source of truth is `players.team_name` +
// `players.assigned_role` already persisted in Convex.
//
// Returns null when no valid player has team_name set — the room is
// fresh and admin still needs to click Split Team for the first
// generation.
//
// See `derive-split-result.test.ts` for the canonical contract
// (10 specs).

import { CORE_ROLES, type CoreRole, type Player } from "./players";
import { findBrandedTeamByName, type BrandedTeam } from "./branded-teams";
import type { SplitResult, Team, TeamSlot } from "./team-splitter";

export type DeriveResult = {
  result: SplitResult;
  brandedSelection: BrandedTeam[];
};

export function deriveSplitResultFromPlayers(
  players: Player[],
): DeriveResult | null {
  // Group valid players by team_name. Anything missing team_name (or
  // invalid) goes to one of: waitingList (valid + no team) or dropped
  // (invalid).
  const valid = players.filter((p) => p.is_valid);
  const assigned = valid.filter((p) => Boolean(p.team_name));
  if (assigned.length === 0) return null;

  // First-appearance order so the layout is stable across reloads.
  const teamOrder: string[] = [];
  const byTeam = new Map<string, Player[]>();
  for (const p of assigned) {
    if (!byTeam.has(p.team_name)) {
      teamOrder.push(p.team_name);
      byTeam.set(p.team_name, []);
    }
    byTeam.get(p.team_name)!.push(p);
  }

  const teams: Team[] = teamOrder.map((teamName, i) => {
    const teamPlayers = byTeam.get(teamName) ?? [];
    const slots: TeamSlot[] = (CORE_ROLES as readonly CoreRole[]).map(
      (role) => {
        const player =
          teamPlayers.find((pl) => pl.assigned_role === role) ?? null;
        return {
          role,
          player,
          // We can't reliably reconstruct `forced` from persisted
          // data — it was a splitter-time hint. Default to false; the
          // admin UI uses it as decoration only.
          forced: false,
        };
      },
    );
    return {
      index: i + 1,
      slots,
      note: "",
    };
  });

  const waitingList = valid.filter((p) => !p.team_name);

  const brandedSelection: BrandedTeam[] = teamOrder.map((teamName) =>
    findBrandedTeamByName(teamName),
  );

  return {
    result: { teams, waitingList },
    brandedSelection,
  };
}
