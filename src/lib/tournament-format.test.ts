import { describe, expect, it } from "vitest";
import { canRequestStagePreview, getTournamentFormat } from "./tournament-format";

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

describe("canRequestStagePreview", () => {
  it("does not preview an unseeded later stage", () => {
    expect(canRequestStagePreview({ order: 2, participantIds: [] }, 32, false)).toBe(false);
  });

  it("previews the first stage and seeded later stages", () => {
    expect(canRequestStagePreview({ order: 1 }, 32, false)).toBe(true);
    expect(canRequestStagePreview({ order: 2, participantIds: ["p1"] }, 32, false)).toBe(true);
  });

  it("does not preview a later stage before its predecessor is complete", () => {
    expect(canRequestStagePreview({ order: 2, participantIds: ["p1"] }, 32, false, false)).toBe(
      false,
    );
  });

  it("skips preview while the draft is invalid for preview", () => {
    expect(canRequestStagePreview({ order: 1 }, 1, false)).toBe(false);
    expect(canRequestStagePreview({ order: 1 }, 32, true)).toBe(false);
    expect(canRequestStagePreview(undefined, 32, false)).toBe(false);
  });
});
