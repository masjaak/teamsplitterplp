import { describe, expect, it } from "vitest";
import { computeRoundRobinStandings } from "./round_robin_standings";

describe("computeRoundRobinStandings", () => {
  it("updates played, wins, losses, points, and score diff", () => {
    const standings = computeRoundRobinStandings([
      {
        matchNumber: 1,
        teamAName: "A",
        teamBName: "B",
        teamAScore: 2,
        teamBScore: 0,
        winnerTeamName: "A",
        status: "Finished",
      },
    ]);
    expect(standings[0]).toMatchObject({
      teamName: "A",
      played: 1,
      win: 1,
      loss: 0,
      points: 3,
      scoreDiff: 2,
      rank: 1,
    });
    expect(standings[1]).toMatchObject({
      teamName: "B",
      played: 1,
      win: 0,
      loss: 1,
      points: 0,
      scoreDiff: -2,
      rank: 2,
    });
  });

  it("sorts by points, win count, score difference, then game wins", () => {
    const standings = computeRoundRobinStandings([
      {
        matchNumber: 1,
        teamAName: "A",
        teamBName: "B",
        teamAScore: 2,
        teamBScore: 1,
        winnerTeamName: "A",
        status: "Finished",
      },
      {
        matchNumber: 2,
        teamAName: "C",
        teamBName: "D",
        teamAScore: 2,
        teamBScore: 0,
        winnerTeamName: "C",
        status: "Finished",
      },
    ]);
    expect(standings.map((s) => s.teamName)).toEqual(["C", "A", "B", "D"]);
  });
});
