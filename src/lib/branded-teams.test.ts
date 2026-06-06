import { describe, expect, it } from "vitest";
import {
  BRANDED_TEAMS,
  findBrandedTeamByName,
  getBrandedTeam,
  pickRandomBrandedTeams,
} from "./branded-teams";

// Tiny seeded PRNG so test output is deterministic.
function mulberry32(seed: number): () => number {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("branded-teams pool", () => {
  it("has all 20 official team codes per spec", () => {
    const codes = BRANDED_TEAMS.map((t) => t.code);
    expect(codes).toEqual([
      "RM",
      "CS",
      "BT",
      "WJ",
      "SL",
      "PRT",
      "KI",
      "LL",
      "PR",
      "LSS",
      "AR",
      "GBB",
      "KM",
      "JAG",
      "WTF",
      "BH",
      "PDP",
      "IIM",
      "TGW",
      "CEC",
    ]);
  });

  it("all team codes are unique", () => {
    const codes = BRANDED_TEAMS.map((t) => t.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("Push Rank RT uses code PRT (not PR)", () => {
    const team = BRANDED_TEAMS.find((t) => t.name === "Push Rank RT");
    expect(team?.code).toBe("PRT");
  });

  it("Panik Recall uses code PR (not PN)", () => {
    const team = BRANDED_TEAMS.find((t) => t.name === "Panik Recall");
    expect(team?.code).toBe("PR");
  });

  it("Lord Sebelum Subuh uses code LSS", () => {
    const team = BRANDED_TEAMS.find((t) => t.name === "Lord Sebelum Subuh");
    expect(team?.code).toBe("LSS");
  });

  it("getBrandedTeam handles modulo wraparound", () => {
    expect(getBrandedTeam(1).code).toBe("RM");
    expect(getBrandedTeam(20).code).toBe("CEC");
    expect(getBrandedTeam(21).code).toBe("RM");
    expect(getBrandedTeam(0).code).toBe("CEC");
  });

  it("findBrandedTeamByName matches case-insensitive", () => {
    const a = findBrandedTeamByName("cicilan savage");
    expect(a.code).toBe("CS");
    const b = findBrandedTeamByName("CICILAN SAVAGE");
    expect(b.code).toBe("CS");
  });

  it("findBrandedTeamByName returns neutral fallback for unknown names", () => {
    const result = findBrandedTeamByName("Some Random Squad");
    expect(result.name).toBe("Some Random Squad");
    expect(result.logoSrc).toBe("");
  });
});

describe("pickRandomBrandedTeams", () => {
  it("returns exactly `count` teams", () => {
    expect(pickRandomBrandedTeams(4, Math.random)).toHaveLength(4);
    expect(pickRandomBrandedTeams(10, Math.random)).toHaveLength(10);
  });

  it("returned teams are unique when count <= 10", () => {
    const result = pickRandomBrandedTeams(7, mulberry32(42));
    const codes = result.map((t) => t.code);
    expect(new Set(codes).size).toBe(7);
  });

  it("returns nothing for non-positive count", () => {
    expect(pickRandomBrandedTeams(0, Math.random)).toEqual([]);
    expect(pickRandomBrandedTeams(-3, Math.random)).toEqual([]);
  });

  it("does NOT always pick the first N teams (anti-bias regression)", () => {
    // The bug we're fixing: previously admin used BRANDED_TEAMS.slice(0, N)
    // so Splits always produced [RM, CS, BT, WJ]. With random selection,
    // running 50 different splits with different seeds should produce at
    // least one selection that does NOT start with RM.
    let nonDefaultCount = 0;
    for (let seed = 1; seed <= 50; seed++) {
      const result = pickRandomBrandedTeams(4, mulberry32(seed));
      const firstFour = result.map((t) => t.code).join(",");
      if (firstFour !== "RM,CS,BT,WJ") nonDefaultCount++;
    }
    expect(nonDefaultCount).toBeGreaterThan(40);
  });

  it("seeded shuffle is deterministic", () => {
    const a = pickRandomBrandedTeams(5, mulberry32(123));
    const b = pickRandomBrandedTeams(5, mulberry32(123));
    expect(a.map((t) => t.code)).toEqual(b.map((t) => t.code));
  });

  it("different seeds usually produce different selections", () => {
    const a = pickRandomBrandedTeams(4, mulberry32(1)).map((t) => t.code);
    const b = pickRandomBrandedTeams(4, mulberry32(99)).map((t) => t.code);
    expect(a).not.toEqual(b);
  });

  it("does not mutate BRANDED_TEAMS pool order", () => {
    const before = BRANDED_TEAMS.map((t) => t.code);
    pickRandomBrandedTeams(7, mulberry32(7));
    const after = BRANDED_TEAMS.map((t) => t.code);
    expect(after).toEqual(before);
  });

  it("wraps around when count exceeds pool size (no crash)", () => {
    const result = pickRandomBrandedTeams(23, mulberry32(5));
    expect(result).toHaveLength(23);
    // First 20 are unique, last 3 repeat from the pool.
    const first20Codes = new Set(result.slice(0, 20).map((t) => t.code));
    expect(first20Codes.size).toBe(20);
  });
});
