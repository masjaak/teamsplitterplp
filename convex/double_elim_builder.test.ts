import { describe, expect, it } from "vitest";
import { buildDoubleEliminationStructure } from "./double_elim_builder";

describe("buildDoubleEliminationStructure", () => {
  it("keeps the existing 4-team double elimination topology", () => {
    const out = buildDoubleEliminationStructure(["A", "B", "C", "D"]);
    expect(out.wbRounds).toBe(2);
    expect(out.lbRounds).toBe(2);
    expect(out.matches).toHaveLength(6);
    expect(out.matches.filter((m) => m.section === "winner")).toHaveLength(3);
    expect(out.matches.filter((m) => m.section === "loser")).toHaveLength(2);
    expect(out.matches.filter((m) => m.section === "grand_final")).toHaveLength(1);
    expect(out.matches[0]).toMatchObject({
      section: "winner",
      round: 1,
      teamA: "A",
      teamB: "B",
    });
  });

  it("still rejects non-power-of-two team counts", () => {
    expect(() => buildDoubleEliminationStructure(["A", "B", "C"])).toThrow();
    expect(() => buildDoubleEliminationStructure(["A", "B", "C", "D", "E", "F"])).toThrow();
  });

  it("wires the full 8-participant upper, lower, and one-series grand final graph", () => {
    const names = ["A", "B", "C", "D", "E", "F", "G", "H"];
    const out = buildDoubleEliminationStructure(names);
    const byNumber = new Map(out.matches.map((match) => [match.matchNumber, match]));
    const winner = out.matches.filter((match) => match.section === "winner");
    const loser = out.matches.filter((match) => match.section === "loser");
    const grandFinal = out.matches.filter((match) => match.section === "grand_final");

    expect(out.matches).toHaveLength(2 * names.length - 2);
    expect(winner).toHaveLength(7);
    expect(loser).toHaveLength(6);
    expect(grandFinal).toHaveLength(1);
    expect(
      winner.every(
        (match) =>
          match.loserNextMatchNumber !== undefined &&
          byNumber.get(match.loserNextMatchNumber)?.section === "loser",
      ),
    ).toBe(true);
    expect(
      out.matches
        .filter((match) => match.section !== "grand_final")
        .every(
          (match) =>
            match.nextMatchNumber !== undefined && byNumber.has(match.nextMatchNumber),
        ),
    ).toBe(true);
    expect(
      winner
        .filter((match) => match.round === 1)
        .flatMap((match) => [match.teamA, match.teamB]),
    ).toEqual(names);
  });
});
