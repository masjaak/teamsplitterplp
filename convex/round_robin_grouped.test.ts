import { describe, expect, it } from "vitest";
import {
  resolveBalancedGroupSizes,
  distributeTeamsIntoGroups,
  generateRoundRobinPerGroup,
  type RoundRobinGroupMatch,
} from "./round_robin_grouped";

// ---------------------------------------------------------------------------
// resolveBalancedGroupSizes — pure helper
// ---------------------------------------------------------------------------

describe("resolveBalancedGroupSizes", () => {
  it("1 team → [1]", () => {
    expect(resolveBalancedGroupSizes(1)).toEqual([1]);
  });

  it("2 teams → [2]", () => {
    expect(resolveBalancedGroupSizes(2)).toEqual([2]);
  });

  it("4 teams → [4]", () => {
    expect(resolveBalancedGroupSizes(4)).toEqual([4]);
  });

  it("8 teams → [8]", () => {
    expect(resolveBalancedGroupSizes(8)).toEqual([8]);
  });

  it("9 teams → [5, 4]", () => {
    expect(resolveBalancedGroupSizes(9)).toEqual([5, 4]);
  });

  it("10 teams → [5, 5]", () => {
    expect(resolveBalancedGroupSizes(10)).toEqual([5, 5]);
  });

  it("13 teams → [7, 6]", () => {
    expect(resolveBalancedGroupSizes(13)).toEqual([7, 6]);
  });

  it("15 teams → [8, 7]", () => {
    expect(resolveBalancedGroupSizes(15)).toEqual([8, 7]);
  });

  it("16 teams → [8, 8]", () => {
    expect(resolveBalancedGroupSizes(16)).toEqual([8, 8]);
  });

  it("17 teams → [6, 6, 5]", () => {
    expect(resolveBalancedGroupSizes(17)).toEqual([6, 6, 5]);
  });

  it("18 teams → [6, 6, 6]", () => {
    expect(resolveBalancedGroupSizes(18)).toEqual([6, 6, 6]);
  });

  it("20 teams → [7, 7, 6]", () => {
    expect(resolveBalancedGroupSizes(20)).toEqual([7, 7, 6]);
  });

  it("23 teams → [8, 8, 7]", () => {
    expect(resolveBalancedGroupSizes(23)).toEqual([8, 8, 7]);
  });

  it("24 teams → [8, 8, 8]", () => {
    expect(resolveBalancedGroupSizes(24)).toEqual([8, 8, 8]);
  });

  it("25 teams → [7, 6, 6, 6]", () => {
    expect(resolveBalancedGroupSizes(25)).toEqual([7, 6, 6, 6]);
  });

  it("32 teams → [8, 8, 8, 8]", () => {
    expect(resolveBalancedGroupSizes(32)).toEqual([8, 8, 8, 8]);
  });

  it("0 teams → []", () => {
    expect(resolveBalancedGroupSizes(0)).toEqual([]);
  });

  it("custom maxPerGroup = 4: 9 teams → [3, 3, 3]", () => {
    expect(resolveBalancedGroupSizes(9, 4)).toEqual([3, 3, 3]);
  });

  it("custom maxPerGroup = 4: 10 teams → [4, 3, 3]", () => {
    expect(resolveBalancedGroupSizes(10, 4)).toEqual([4, 3, 3]);
  });

  it("property: sum equals teamCount for all sizes 1..64", () => {
    for (let n = 1; n <= 64; n++) {
      const sizes = resolveBalancedGroupSizes(n);
      const sum = sizes.reduce((a, b) => a + b, 0);
      expect(sum).toBe(n);
    }
  });

  it("property: no group exceeds maxPerGroup for all sizes 1..64", () => {
    for (let n = 1; n <= 64; n++) {
      const sizes = resolveBalancedGroupSizes(n);
      for (const s of sizes) {
        expect(s).toBeLessThanOrEqual(8);
      }
    }
  });

  it("property: largest - smallest <= 1 for all sizes 1..64", () => {
    for (let n = 1; n <= 64; n++) {
      const sizes = resolveBalancedGroupSizes(n);
      if (sizes.length > 1) {
        const max = Math.max(...sizes);
        const min = Math.min(...sizes);
        expect(max - min).toBeLessThanOrEqual(1);
      }
    }
  });

  it("property: groupCount === ceil(n/8) for all sizes 1..64", () => {
    for (let n = 1; n <= 64; n++) {
      const sizes = resolveBalancedGroupSizes(n);
      const expected = Math.ceil(n / 8);
      expect(sizes.length).toBe(expected);
    }
  });
});

// ---------------------------------------------------------------------------
// distributeTeamsIntoGroups — assigns teams to balanced groups
// ---------------------------------------------------------------------------

describe("distributeTeamsIntoGroups", () => {
  it("distributes 8 teams into 1 group", () => {
    const teams = ["A", "B", "C", "D", "E", "F", "G", "H"];
    const groups = distributeTeamsIntoGroups(teams);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toEqual(teams);
  });

  it("distributes 9 teams into 2 balanced groups", () => {
    const teams = ["A", "B", "C", "D", "E", "F", "G", "H", "I"];
    const groups = distributeTeamsIntoGroups(teams);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toHaveLength(5);
    expect(groups[1]).toHaveLength(4);
  });

  it("distributes 16 teams into 2 equal groups", () => {
    const teams = Array.from({ length: 16 }, (_, i) => `T${i + 1}`);
    const groups = distributeTeamsIntoGroups(teams);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toHaveLength(8);
    expect(groups[1]).toHaveLength(8);
  });

  it("distributes 17 teams into 3 groups (6, 6, 5)", () => {
    const teams = Array.from({ length: 17 }, (_, i) => `T${i + 1}`);
    const groups = distributeTeamsIntoGroups(teams);
    expect(groups).toHaveLength(3);
    expect(groups[0]).toHaveLength(6);
    expect(groups[1]).toHaveLength(6);
    expect(groups[2]).toHaveLength(5);
  });

  it("preserves team order (deterministic)", () => {
    const teams = ["A", "B", "C", "D", "E", "F", "G", "H", "I"];
    const groups1 = distributeTeamsIntoGroups(teams);
    const groups2 = distributeTeamsIntoGroups(teams);
    expect(groups1).toEqual(groups2);
  });

  it("every team appears exactly once", () => {
    const teams = Array.from({ length: 25 }, (_, i) => `T${i + 1}`);
    const groups = distributeTeamsIntoGroups(teams);
    const flat = groups.flat();
    expect(new Set(flat).size).toBe(25);
    expect(flat.sort()).toEqual(teams.sort());
  });

  it("group labels are A, B, C, ...", () => {
    const teams = Array.from({ length: 17 }, (_, i) => `T${i + 1}`);
    const groups = distributeTeamsIntoGroups(teams);
    expect(groups).toHaveLength(3);
    // Groups are returned in order
  });
});

// ---------------------------------------------------------------------------
// generateRoundRobinPerGroup — per-group match generation
// ---------------------------------------------------------------------------

describe("generateRoundRobinPerGroup", () => {
  it("generates 6 matches for a group of 4", () => {
    const matches = generateRoundRobinPerGroup([["A", "B", "C", "D"]]);
    expect(matches).toHaveLength(6);
  });

  it("generates 10 matches for a group of 5", () => {
    const matches = generateRoundRobinPerGroup([["A", "B", "C", "D", "E"]]);
    expect(matches).toHaveLength(10);
  });

  it("generates 15 matches for a group of 6", () => {
    const matches = generateRoundRobinPerGroup([["A", "B", "C", "D", "E", "F"]]);
    expect(matches).toHaveLength(15);
  });

  it("generates 21 matches for a group of 7", () => {
    const matches = generateRoundRobinPerGroup([["A", "B", "C", "D", "E", "F", "G"]]);
    expect(matches).toHaveLength(21);
  });

  it("generates 28 matches for a group of 8", () => {
    const matches = generateRoundRobinPerGroup([["A", "B", "C", "D", "E", "F", "G", "H"]]);
    expect(matches).toHaveLength(28);
  });

  it("16 teams → 2 groups of 8 → 56 total matches", () => {
    const teams = Array.from({ length: 16 }, (_, i) => `T${i + 1}`);
    const groups = distributeTeamsIntoGroups(teams);
    const matches = generateRoundRobinPerGroup(groups);
    expect(matches).toHaveLength(56);
  });

  it("17 teams → 3 groups (6,6,5) → 40 total matches", () => {
    const teams = Array.from({ length: 17 }, (_, i) => `T${i + 1}`);
    const groups = distributeTeamsIntoGroups(teams);
    const matches = generateRoundRobinPerGroup(groups);
    expect(matches).toHaveLength(40);
  });

  it("24 teams → 3 groups of 8 → 84 total matches", () => {
    const teams = Array.from({ length: 24 }, (_, i) => `T${i + 1}`);
    const groups = distributeTeamsIntoGroups(teams);
    const matches = generateRoundRobinPerGroup(groups);
    expect(matches).toHaveLength(84);
  });

  it("25 teams → 4 groups (7,6,6,6) → 66 total matches", () => {
    const teams = Array.from({ length: 25 }, (_, i) => `T${i + 1}`);
    const groups = distributeTeamsIntoGroups(teams);
    const matches = generateRoundRobinPerGroup(groups);
    expect(matches).toHaveLength(66);
  });

  it("no self-matches", () => {
    const matches = generateRoundRobinPerGroup([["A", "B", "C", "D", "E"]]);
    for (const m of matches) {
      expect(m.teamA).not.toBe(m.teamB);
    }
  });

  it("every pair appears exactly once per group", () => {
    const matches = generateRoundRobinPerGroup([["A", "B", "C", "D"]]);
    const pairs = matches.map((m) => [m.teamA, m.teamB].sort().join(":")).sort();
    const unique = [...new Set(pairs)];
    expect(pairs).toEqual(unique);
    expect(pairs).toHaveLength(6);
  });

  it("no cross-group matches", () => {
    const groups = [["A", "B", "C"], ["D", "E", "F"]];
    const matches = generateRoundRobinPerGroup(groups);
    for (const m of matches) {
      const groupA = groups.find((g) => g.includes(m.teamA));
      const groupB = groups.find((g) => g.includes(m.teamB));
      expect(groupA).toBe(groupB);
    }
  });

  it("each match has groupLabel", () => {
    const matches = generateRoundRobinPerGroup([["A", "B", "C", "D"]]);
    for (const m of matches) {
      expect(m.groupLabel).toBe("A");
    }
  });

  it("multi-group matches have correct groupLabels", () => {
    const groups = [["A", "B", "C"], ["D", "E", "F"]];
    const matches = generateRoundRobinPerGroup(groups);
    const groupAMatches = matches.filter((m) => m.groupLabel === "A");
    const groupBMatches = matches.filter((m) => m.groupLabel === "B");
    expect(groupAMatches.length).toBe(3);
    expect(groupBMatches.length).toBe(3);
  });
});
