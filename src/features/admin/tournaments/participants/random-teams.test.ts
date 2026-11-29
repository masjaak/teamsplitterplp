import { describe, expect, it } from "vitest";
import { shuffleWithinRoles } from "./random-teams";

// Random mode: players of the same assigned role trade teams at random, so every team keeps
// its role coverage and size, and no player is duplicated or dropped.
const teams = [0, 1, 2].map((teamIndex) => ({
  teamIndex,
  players: ["Tank", "Mage", "Gold"].map((role) => ({
    playerId: `${teamIndex}-${role}`,
    assignedRole: role,
  })),
}));

describe("shuffleWithinRoles", () => {
  it("keeps one player per role per team and every player exactly once", () => {
    let calls = 0;
    const rng = () => [0.9, 0.1, 0.5, 0.3][calls++ % 4];
    const result = shuffleWithinRoles(teams, rng);
    const all = result.flatMap((team) => team.playerIds);
    expect(new Set(all).size).toBe(9);
    expect(all.sort()).toEqual(teams.flatMap((t) => t.players.map((p) => p.playerId)).sort());
    for (const team of result) {
      expect(team.playerIds.map((id) => id.split("-")[1]).sort()).toEqual(["Gold", "Mage", "Tank"]);
    }
  });

  it("actually moves players with a non-trivial rng", () => {
    const result = shuffleWithinRoles(teams, () => 0);
    expect(result[0].playerIds).not.toEqual(teams[0].players.map((p) => p.playerId));
  });
});
