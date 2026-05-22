import { describe, expect, it } from "vitest";
import { pairTeamsRandom, type Pairing } from "./bracket-pairing";

// ---------------------------------------------------------------------------
// State-machine fixture (per agent_rule.txt):
//
//   Pairing for round 1:
//     teams.length === 0 → REJECT (no teams)
//     teams.length === 1 → REJECT (need at least 2)
//     teams.length even  → matches.length = N/2,         byeTeam = undefined
//     teams.length odd   → matches.length = (N-1)/2,     byeTeam = one team
//
//   Invariants:
//     - Every team appears in exactly one match OR is the bye.
//     - No team appears twice in one round (enforced by the pairing
//       algorithm — half the teams become "team A" of a match, the other
//       half become "team B").
//     - Pairing is deterministic when seeded with a fixed RNG (for tests).
// ---------------------------------------------------------------------------

// Tiny seeded RNG (Mulberry32) so tests are deterministic.
function seededRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t |= 0;
    t = (t + 0x6d2b79f5) | 0;
    let x = Math.imul(t ^ (t >>> 15), 1 | t);
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x;
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

function teamsInPairing(p: Pairing): string[] {
  const out: string[] = [];
  for (const m of p.matches) {
    out.push(m.teamA, m.teamB);
  }
  if (p.byeTeam) out.push(p.byeTeam);
  return out.sort();
}

describe("pairTeamsRandom — invalid inputs (rejected)", () => {
  it("throws on empty input", () => {
    expect(() => pairTeamsRandom([])).toThrow(
      "Butuh minimal 2 team untuk generate bracket.",
    );
  });

  it("throws on a single team", () => {
    expect(() => pairTeamsRandom(["Team A"])).toThrow(
      "Butuh minimal 2 team untuk generate bracket.",
    );
  });
});

describe("pairTeamsRandom — happy path, even count", () => {
  it("pairs 2 teams into one match with no bye", () => {
    const p = pairTeamsRandom(["Team A", "Team B"], seededRng(1));
    expect(p.matches.length).toBe(1);
    expect(p.byeTeam).toBeUndefined();
  });

  it("pairs 6 teams into 3 matches with no bye", () => {
    const p = pairTeamsRandom(
      ["Team A", "Team B", "Team C", "Team D", "Team E", "Team F"],
      seededRng(1),
    );
    expect(p.matches.length).toBe(3);
    expect(p.byeTeam).toBeUndefined();
  });

  it("every team appears exactly once across all matches (4 teams)", () => {
    const p = pairTeamsRandom(["A", "B", "C", "D"], seededRng(7));
    expect(teamsInPairing(p)).toEqual(["A", "B", "C", "D"]);
  });

  it("no team is paired against itself", () => {
    const p = pairTeamsRandom(["A", "B", "C", "D"], seededRng(7));
    for (const m of p.matches) {
      expect(m.teamA).not.toBe(m.teamB);
    }
  });
});

describe("pairTeamsRandom — odd count produces a BYE", () => {
  it("5 teams → 2 matches + 1 bye", () => {
    const p = pairTeamsRandom(["A", "B", "C", "D", "E"], seededRng(3));
    expect(p.matches.length).toBe(2);
    expect(p.byeTeam).toBeDefined();
  });

  it("3 teams → 1 match + 1 bye", () => {
    const p = pairTeamsRandom(["A", "B", "C"], seededRng(3));
    expect(p.matches.length).toBe(1);
    expect(p.byeTeam).toBeDefined();
  });

  it("the bye team is one of the inputs and not duplicated", () => {
    const p = pairTeamsRandom(["A", "B", "C", "D", "E"], seededRng(3));
    expect(["A", "B", "C", "D", "E"]).toContain(p.byeTeam);
    expect(teamsInPairing(p)).toEqual(["A", "B", "C", "D", "E"]);
  });
});

describe("pairTeamsRandom — determinism with seeded RNG", () => {
  it("same seed → same pairing", () => {
    const teams = ["A", "B", "C", "D", "E", "F"];
    const a = pairTeamsRandom(teams, seededRng(42));
    const b = pairTeamsRandom(teams, seededRng(42));
    expect(b).toEqual(a);
  });
});

describe("pairTeamsRandom — match numbers are sequential 1..N", () => {
  it("assigns sequential matchNumber starting at 1", () => {
    const p = pairTeamsRandom(["A", "B", "C", "D", "E", "F"], seededRng(11));
    const numbers = p.matches.map((m) => m.matchNumber);
    expect(numbers).toEqual([1, 2, 3]);
  });
});
