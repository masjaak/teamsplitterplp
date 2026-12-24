import { describe, expect, it } from "vitest";
import { buildSingleEliminationStructure } from "./single_elim_builder";

// Pure helper that builds the FULL single-elimination bracket tree
// upfront — every round, every match, with `nextMatchNumber` +
// `nextSlot` linking each match to its downstream slot. This is the
// bracket the Convex mutation persists in one shot, so the visual
// Bracket Board can render real connectors + "Winner Match X"
// placeholders for slots not yet decided.
//
// State machine for each generated SeedMatch:
//   teamA + teamB present     → Upcoming, ready to play
//   teamA OR teamB only       → Upcoming, waiting on a feeder match
//   neither set               → Upcoming, both slots wait on feeders
//   no nextMatchNumber        → final round (champion comes from here)
//
// Standard 10-team layout per spec:
//   Round 1 (Play-In): 2 matches  (4 teams play; 6 get bye to QF)
//   Round 2 (QF):      4 matches  (6 byes + 2 play-in winners)
//   Round 3 (SF):      2 matches
//   Round 4 (Final):   1 match
//   Total: 9 matches.

describe("buildSingleEliminationStructure", () => {
  it("rejects fewer than 2 teams", () => {
    expect(() => buildSingleEliminationStructure([])).toThrow();
    expect(() => buildSingleEliminationStructure(["A"])).toThrow();
  });

  it("2 teams → 1 final match, no next pointer", () => {
    const out = buildSingleEliminationStructure(["A", "B"]);
    expect(out.totalRounds).toBe(1);
    expect(out.matches).toHaveLength(1);
    expect(out.matches[0]).toMatchObject({
      round: 1,
      matchNumber: 1,
      teamA: "A",
      teamB: "B",
    });
    expect(out.matches[0].nextMatchNumber).toBeUndefined();
    expect(out.matches[0].nextSlot).toBeUndefined();
  });

  it("4 teams → 2 R1 matches + 1 final, all wired", () => {
    const out = buildSingleEliminationStructure(["A", "B", "C", "D"]);
    expect(out.totalRounds).toBe(2);
    expect(out.matches).toHaveLength(3);

    // Round 1: 2 matches with teams paired sequentially.
    const r1 = out.matches.filter((m) => m.round === 1);
    expect(r1).toHaveLength(2);
    expect(r1[0]).toMatchObject({ teamA: "A", teamB: "B" });
    expect(r1[1]).toMatchObject({ teamA: "C", teamB: "D" });

    // Final: empty slots, both R1 winners feed into it.
    const final = out.matches.find((m) => m.round === 2)!;
    expect(final.teamA).toBeUndefined();
    expect(final.teamB).toBeUndefined();
    expect(final.nextMatchNumber).toBeUndefined();

    // Wiring: r1[0] → final slot A; r1[1] → final slot B.
    expect(r1[0].nextMatchNumber).toBe(final.matchNumber);
    expect(r1[0].nextSlot).toBe("A");
    expect(r1[1].nextMatchNumber).toBe(final.matchNumber);
    expect(r1[1].nextSlot).toBe("B");
  });

  it("8 teams (power of 2) → 7 matches across 3 rounds, no play-in", () => {
    const teams = ["A", "B", "C", "D", "E", "F", "G", "H"];
    const out = buildSingleEliminationStructure(teams);
    expect(out.totalRounds).toBe(3);
    expect(out.matches).toHaveLength(7); // 4 + 2 + 1

    // Round 1: every team has both slots filled.
    const r1 = out.matches.filter((m) => m.round === 1);
    expect(r1).toHaveLength(4);
    expect(r1.every((m) => m.teamA && m.teamB)).toBe(true);

    // Round 2 + 3: empty slots awaiting winners.
    const r2 = out.matches.filter((m) => m.round === 2);
    const r3 = out.matches.filter((m) => m.round === 3);
    expect(r2).toHaveLength(2);
    expect(r3).toHaveLength(1);
    expect([...r2, ...r3].every((m) => !m.teamA && !m.teamB)).toBe(true);
  });

  it("10 teams → 9 matches across 4 rounds (Play-In + QF + SF + Final)", () => {
    const teams = ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8", "t9", "t10"];
    const out = buildSingleEliminationStructure(teams);

    expect(out.totalRounds).toBe(4);
    expect(out.matches).toHaveLength(2 + 4 + 2 + 1);

    const byRound = (n: number) => out.matches.filter((m) => m.round === n);
    expect(byRound(1)).toHaveLength(2); // Play-In
    expect(byRound(2)).toHaveLength(4); // QF
    expect(byRound(3)).toHaveLength(2); // SF
    expect(byRound(4)).toHaveLength(1); // Final

    // Play-In: bottom 4 teams (t7..t10) face off.
    const playIn = byRound(1);
    expect(playIn[0]).toMatchObject({ teamA: "t7", teamB: "t8" });
    expect(playIn[1]).toMatchObject({ teamA: "t9", teamB: "t10" });

    // QF: first 6 teams are byes (placed sequentially); 2 slots
    // wait on play-in winners.
    const qf = byRound(2);
    expect(qf[0]).toMatchObject({ teamA: "t1", teamB: "t2" });
    expect(qf[1]).toMatchObject({ teamA: "t3", teamB: "t4" });
    expect(qf[2]).toMatchObject({ teamA: "t5", teamB: "t6" });
    // QF match 4: both slots empty, awaiting both play-in winners.
    expect(qf[3].teamA).toBeUndefined();
    expect(qf[3].teamB).toBeUndefined();

    // Wiring: play-in match 1 → QF match 4 slot A;
    //         play-in match 2 → QF match 4 slot B.
    expect(playIn[0].nextMatchNumber).toBe(qf[3].matchNumber);
    expect(playIn[0].nextSlot).toBe("A");
    expect(playIn[1].nextMatchNumber).toBe(qf[3].matchNumber);
    expect(playIn[1].nextSlot).toBe("B");

    // SF and Final empty-slot.
    const sf = byRound(3);
    const final = byRound(4)[0];
    expect(sf.every((m) => !m.teamA && !m.teamB)).toBe(true);
    expect(final.teamA).toBeUndefined();
    expect(final.teamB).toBeUndefined();
    expect(final.nextMatchNumber).toBeUndefined();

    // QF feeds SF: qf[0]+qf[1] → sf[0], qf[2]+qf[3] → sf[1]
    expect(qf[0].nextMatchNumber).toBe(sf[0].matchNumber);
    expect(qf[0].nextSlot).toBe("A");
    expect(qf[1].nextMatchNumber).toBe(sf[0].matchNumber);
    expect(qf[1].nextSlot).toBe("B");
    expect(qf[2].nextMatchNumber).toBe(sf[1].matchNumber);
    expect(qf[3].nextMatchNumber).toBe(sf[1].matchNumber);

    // SF feeds Final.
    expect(sf[0].nextMatchNumber).toBe(final.matchNumber);
    expect(sf[0].nextSlot).toBe("A");
    expect(sf[1].nextMatchNumber).toBe(final.matchNumber);
    expect(sf[1].nextSlot).toBe("B");
  });

  it("all matches start as Upcoming (no Bye rows in v2 generator)", () => {
    const teams = ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8", "t9", "t10"];
    const out = buildSingleEliminationStructure(teams);
    expect(out.matches.every((m) => m.status === "Upcoming")).toBe(true);
    // Bye teams are absorbed into round 2 directly — no separate
    // status="Bye" rows. Old code path for bye rendering still
    // works for legacy data but new bracket never produces them.
    expect(out.matches.every((m) => !m.byeTeam)).toBe(true);
  });

  it("matchNumbers are unique and ascend across rounds", () => {
    const teams = ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8", "t9", "t10"];
    const out = buildSingleEliminationStructure(teams);
    const numbers = out.matches.map((m) => m.matchNumber);
    expect(new Set(numbers).size).toBe(numbers.length);
    // Earlier rounds have lower matchNumbers than later rounds.
    for (let i = 0; i < out.matches.length - 1; i++) {
      const cur = out.matches[i];
      const nxt = out.matches[i + 1];
      if (cur.round < nxt.round) {
        expect(cur.matchNumber).toBeLessThan(nxt.matchNumber);
      }
    }
  });

  it("16 teams (clean power of 2) → 15 matches across 4 rounds, no play-in", () => {
    const teams = Array.from({ length: 16 }, (_, i) => `t${i + 1}`);
    const out = buildSingleEliminationStructure(teams);
    expect(out.totalRounds).toBe(4);
    expect(out.matches).toHaveLength(8 + 4 + 2 + 1);
    // Round 1 has all 16 teams placed.
    const r1 = out.matches.filter((m) => m.round === 1);
    expect(r1).toHaveLength(8);
    expect(r1.every((m) => m.teamA && m.teamB)).toBe(true);
  });

  it("3 teams → 1 play-in + 1 final = 2 matches, top seed gets bye", () => {
    const out = buildSingleEliminationStructure(["A", "B", "C"]);
    expect(out.totalRounds).toBe(2);
    expect(out.matches).toHaveLength(2);

    const playIn = out.matches.find((m) => m.round === 1)!;
    const final = out.matches.find((m) => m.round === 2)!;
    expect(playIn).toMatchObject({ teamA: "B", teamB: "C" });
    // Final has 'A' on slot A (bye seed) waiting for play-in winner on slot B.
    expect(final.teamA).toBe("A");
    expect(final.teamB).toBeUndefined();
    expect(playIn.nextMatchNumber).toBe(final.matchNumber);
    expect(playIn.nextSlot).toBe("B");
  });

  it("6 teams → BYE teams start in the main bracket and 5 total matches are generated", () => {
    const out = buildSingleEliminationStructure(["A", "B", "C", "D", "E", "F"]);
    expect(out.totalRounds).toBe(3);
    expect(out.matches).toHaveLength(5);

    const r1 = out.matches.filter((m) => m.round === 1);
    const r2 = out.matches.filter((m) => m.round === 2);
    const final = out.matches.find((m) => m.round === 3)!;
    expect(r1).toHaveLength(2);
    expect(r2).toHaveLength(2);
    expect(final).toBeDefined();
    expect(r1[0]).toMatchObject({ teamA: "C", teamB: "D" });
    expect(r1[1]).toMatchObject({ teamA: "E", teamB: "F" });
    expect(r2[0]).toMatchObject({ teamA: "A", teamB: "B" });
    expect(r2[1].teamA).toBeUndefined();
    expect(r2[1].teamB).toBeUndefined();
  });

  it("does not mutate input team list", () => {
    const teams = ["A", "B", "C", "D"];
    const before = [...teams];
    buildSingleEliminationStructure(teams);
    expect(teams).toEqual(before);
  });
});
