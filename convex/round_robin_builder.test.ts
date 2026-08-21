import { describe, expect, it } from "vitest";
import { buildRoundRobinStructure } from "./round_robin_builder";

describe("buildRoundRobinStructure", () => {
  it("rejects fewer than 2 teams", () => {
    expect(() => buildRoundRobinStructure([])).toThrow();
    expect(() => buildRoundRobinStructure(["A"])).toThrow();
  });

  it("generates n * (n - 1) / 2 matches for 4 teams", () => {
    const out = buildRoundRobinStructure(["A", "B", "C", "D"]);
    expect(out.totalRounds).toBe(3);
    expect(out.matches).toHaveLength(6);
    expect(new Set(out.matches.map((m) => `${m.teamA}-${m.teamB}`)).size).toBe(6);
  });

  it("handles odd team counts by skipping BYE pairings safely", () => {
    const out = buildRoundRobinStructure(["A", "B", "C", "D", "E"]);
    expect(out.totalRounds).toBe(5);
    expect(out.matches).toHaveLength(10);
    expect(out.matches.every((m) => m.teamA && m.teamB)).toBe(true);
  });

  it("every pair meets exactly once", () => {
    const out = buildRoundRobinStructure(["A", "B", "C", "D", "E"]);
    const pairs = out.matches.map((m) => [m.teamA, m.teamB].sort().join("-"));
    expect(new Set(pairs).size).toBe(pairs.length);
  });

  it.each([
    [6, 5, 15, 3],
    [8, 7, 28, 4],
  ] as const)(
    "uses the correct even-group round shape for %i teams",
    (teamCount, rounds, matches, perRound) => {
      const out = buildRoundRobinStructure(
        Array.from({ length: teamCount }, (_, index) => `T${index + 1}`),
      );
      expect(out.totalRounds).toBe(rounds);
      expect(out.matches).toHaveLength(matches);
      expect(
        [...new Set(out.matches.map((match) => match.round))].map(
          (round) => out.matches.filter((match) => match.round === round).length,
        ),
      ).toEqual(Array.from({ length: rounds }, () => perRound));
    },
  );

  it("gives every team four matches and one bye over a five-team schedule", () => {
    const out = buildRoundRobinStructure(["A", "B", "C", "D", "E"]);
    const appearances = new Map(["A", "B", "C", "D", "E"].map((team) => [team, 0]));
    for (const match of out.matches) {
      appearances.set(match.teamA, appearances.get(match.teamA)! + 1);
      appearances.set(match.teamB, appearances.get(match.teamB)! + 1);
    }
    expect([...appearances.values()]).toEqual([4, 4, 4, 4, 4]);
  });
});
