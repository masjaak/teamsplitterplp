import { describe, expect, it } from "vitest";
import { BRANDED_TEAMS } from "../src/lib/branded-teams";
import {
  COMPETITIVE_CORE_ROLES,
  getCompetitiveRankScore,
  getFinalCompetitiveRankScore,
  type CompetitiveTeamSourcePlayer,
} from "./competitiveSelectionModel";
import { generateTournamentV2Teams } from "./tournament_team_balance";
import { generateBalancedCompetitiveTeams } from "./competitiveTeamGeneration";

function candidates(teamCount = 32): CompetitiveTeamSourcePlayer[] {
  return COMPETITIVE_CORE_ROLES.flatMap((role, roleIndex) =>
    Array.from({ length: teamCount }, (_, index) => {
      const id = `${roleIndex}-${String(index).padStart(3, "0")}`;
      const immortal = index * 5 + roleIndex < teamCount;
      const rank = immortal ? "Mythical Immortal" : index % 3 === 0 ? "Mythical Glory" : "Mythic";
      const stars = immortal ? 100 + index : 15 + index;
      return {
        playerId: id,
        name: id,
        nickname: id,
        mainRole: role,
        competitiveRole: role,
        mainRoleSnapshot: role,
        secondaryRoleSnapshot: COMPETITIVE_CORE_ROLES[(roleIndex + 1) % 5],
        fallbackUsed: false,
        rank,
        rankStars: stars,
        rankScore: getFinalCompetitiveRankScore(getCompetitiveRankScore(rank)!, stars),
        createdAt: index,
      };
    }),
  );
}

describe("Tournament V2 full-quota balancing", () => {
  it("assigns 160 players to 32 full role-covered teams and distributes 32 Immortals", () => {
    const source = candidates();
    const result = generateTournamentV2Teams(source, BRANDED_TEAMS);
    expect(result.teams).toHaveLength(32);
    expect(
      result.teams.every((team) => team.players.length === 5 && team.roleCoverage.length === 5),
    ).toBe(true);
    expect(
      new Set(result.teams.flatMap((team) => team.players.map((player) => player.playerId))).size,
    ).toBe(160);
    expect(
      result.teams.map(
        (team) => team.players.filter((player) => player.rank === "Mythical Immortal").length,
      ),
    ).toEqual(Array(32).fill(1));
    expect(generateTournamentV2Teams([...source].reverse(), BRANDED_TEAMS)).toEqual(result);
    expect(result.scoreGap).toBeLessThanOrEqual(
      generateBalancedCompetitiveTeams(source, { catalog: BRANDED_TEAMS }).scoreGap,
    );
  });

  it("uses supported secondary roles to meet global quota while minimizing fallback", () => {
    const source = candidates(4).map((player) =>
      player.mainRole === "Jungler"
        ? {
            ...player,
            mainRole: "Roamer",
            mainRoleSnapshot: "Roamer",
            secondaryRoleSnapshot: "Jungler",
            competitiveRole: "Roamer",
          }
        : player,
    );
    const result = generateTournamentV2Teams(source, BRANDED_TEAMS);
    expect(result.teams.every((team) => team.roleCoverage.length === 5)).toBe(true);
    expect(
      result.teams.flatMap((team) => team.players).filter((player) => player.fallbackUsed),
    ).toHaveLength(4);
    for (const team of result.teams)
      for (const player of team.players) {
        expect([player.mainRole, player.secondaryRoleSnapshot]).toContain(
          player.assignedCompetitiveRole,
        );
      }
  });

  it("blocks incomplete quota, unsupported role coverage and catalog overflow", () => {
    expect(() => generateTournamentV2Teams(candidates(2).slice(1), BRANDED_TEAMS)).toThrow("lima");
    expect(() =>
      generateTournamentV2Teams(
        candidates(2).map((player) => ({
          ...player,
          mainRole: "Roamer",
          secondaryRoleSnapshot: "Jungler",
        })),
        BRANDED_TEAMS,
      ),
    ).toThrow("role");
    expect(() => generateTournamentV2Teams(candidates(41), BRANDED_TEAMS)).toThrow("catalog");
  });
});
