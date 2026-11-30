import type { DraftTeam } from "../../../../../convex/team_draft_rules";

// Pure Team Splitter draft operations. Drafts may be incomplete; the server checks publish rules.
export type { DraftTeam };

export const emptyDraft = (teamCount: number): DraftTeam[] =>
  Array.from({ length: teamCount }, (_, i) => ({ teamIndex: i + 1, playerIds: [] }));

const without = (teams: DraftTeam[], playerId: string) =>
  teams.map((team) =>
    team.playerIds.includes(playerId)
      ? {
          ...team,
          playerIds: team.playerIds.filter((id) => id !== playerId),
          captainPlayerId: team.captainPlayerId === playerId ? undefined : team.captainPlayerId,
        }
      : team,
  );

/** Move a player to team `target`, or to the unassigned pool when target is null. */
export function moveDraftPlayer(teams: DraftTeam[], playerId: string, target: number | null) {
  const cleared = without(teams, playerId);
  if (target === null) return cleared;
  return cleared.map((team) =>
    team.teamIndex === target ? { ...team, playerIds: [...team.playerIds, playerId] } : team,
  );
}

/** Swap two players; either may be in the pool (not on any team). */
export function swapDraftPlayers(teams: DraftTeam[], first: string, second: string) {
  return teams.map((team) => ({
    ...team,
    playerIds: team.playerIds.map((id) => (id === first ? second : id === second ? first : id)),
    captainPlayerId:
      team.captainPlayerId === first || team.captainPlayerId === second
        ? undefined
        : team.captainPlayerId,
  }));
}

export const toggleCaptain = (teams: DraftTeam[], teamIndex: number, playerId: string) =>
  teams.map((team) =>
    team.teamIndex === teamIndex
      ? { ...team, captainPlayerId: team.captainPlayerId === playerId ? undefined : playerId }
      : team,
  );

/** Random fill: shuffle everyone, deal into teams up to teamSize; leftovers stay in the pool. */
export function randomDraft(
  playerIds: string[],
  teamCount: number,
  teamSize: number,
  rng = Math.random,
) {
  const ids = [...playerIds];
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return emptyDraft(teamCount).map((team, t) => ({
    ...team,
    playerIds: ids.slice(t * teamSize, (t + 1) * teamSize),
  }));
}
