import { describe, expect, it } from "vitest";
import { capacityCopy } from "./event-wizard-model";

// Capacity unit follows the registration mode: squad -> squads, individual 5v5 -> players, 1v1 -> players.
describe("event capacity copy", () => {
  it("squad 5v5 counts squads and derives active players", () => {
    expect(
      capacityCopy({ competitionType: "5v5", capacity: 8, squad: true, maxSubstitutes: 2 }),
    ).toEqual({
      fieldLabel: "Jumlah squad",
      headline: "8 squad",
      detail:
        "Kuota dihitung per squad. 8 squad × 5 pemain inti = 40 pemain, plus maks 2 cadangan per squad.",
      review: "8 squad (40 pemain inti)",
    });
  });
  it("individual 5v5 counts players", () => {
    expect(
      capacityCopy({ competitionType: "5v5", capacity: 8, squad: false, maxSubstitutes: 0 })
        .headline,
    ).toBe("40 pemain");
  });
  it("1v1 counts players", () => {
    expect(
      capacityCopy({ competitionType: "1vs1", capacity: 16, squad: false, maxSubstitutes: 0 })
        .review,
    ).toBe("16 pemain");
  });
});
