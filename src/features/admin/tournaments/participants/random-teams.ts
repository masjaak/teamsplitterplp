type DraftTeam = { teamIndex: number; players: Array<{ playerId: string; assignedRole: string }> };

/**
 * Random team formation that stays valid: within each assigned role, players trade teams at
 * random (Fisher-Yates). Team sizes and per-team role coverage are unchanged; the server
 * still re-validates the result like any manual assignment.
 */
export function shuffleWithinRoles(teams: DraftTeam[], rng: () => number = Math.random) {
  const assignments = teams.map((team) => ({
    teamIndex: team.teamIndex,
    playerIds: team.players.map((player) => player.playerId),
  }));
  const slotsByRole = new Map<string, Array<{ team: number; slot: number }>>();
  teams.forEach((team, t) =>
    team.players.forEach((player, slot) => {
      const slots = slotsByRole.get(player.assignedRole) ?? [];
      slots.push({ team: t, slot });
      slotsByRole.set(player.assignedRole, slots);
    }),
  );
  for (const slots of slotsByRole.values()) {
    const ids = slots.map(({ team, slot }) => assignments[team].playerIds[slot]);
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    slots.forEach(({ team, slot }, k) => (assignments[team].playerIds[slot] = ids[k]));
  }
  return assignments;
}
