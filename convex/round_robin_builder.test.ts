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
});
