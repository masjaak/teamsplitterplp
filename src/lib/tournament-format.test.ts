import { describe, expect, it } from "vitest";
import { getTournamentFormat } from "./tournament-format";

describe("getTournamentFormat", () => {
  it("defaults old tournaments with missing format to double_elimination", () => {
    expect(getTournamentFormat({})).toBe("double_elimination");
    expect(getTournamentFormat(null)).toBe("double_elimination");
  });

  it("prefers canonical tournamentFormat over legacy bracketMode", () => {
    expect(
      getTournamentFormat({
        tournamentFormat: "round_robin",
        bracketMode: "double_elimination",
      }),
    ).toBe("round_robin");
  });

  it("uses legacy bracketMode when canonical format is missing", () => {
    expect(getTournamentFormat({ bracketMode: "single_elimination" })).toBe(
      "single_elimination",
    );
  });
});
