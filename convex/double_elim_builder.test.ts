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
});
