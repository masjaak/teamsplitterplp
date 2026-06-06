import { describe, it, expect } from "vitest";
import { getDummyTeamNames } from "./dummy-team-names";
import { BRANDED_TEAMS } from "./branded-teams";

// ---------------------------------------------------------------------------
// State machine: dummy team names generator
// ---------------------------------------------------------------------------
//
// Used by the admin "Isi Dummy Team" preview button to populate a
// fresh Tournament Builder bracket with realistic-looking names so
// admin can eyeball the layout (especially for the upcoming 16-team
// S2 bracket) before any real teams have registered.
//
// Rules:
//   - First slots use the canonical branded team pool (BRANDED_TEAMS,
//     10 entries) IN ORDER so the visual matches every other place in
//     the app that uses branded identities.
//   - Beyond the branded pool, names extend with "Tim Sample <N>"
//     where N continues the sequence (11, 12, ...). Predictable and
//     obviously-fake so admin doesn't confuse them with real teams.
//   - Output has no duplicates and no empty strings.
//   - count <= 0 → []  (defensive)
//   - count fractional / NaN → treated as 0
//
// Pure: no Convex, no React, no randomness. Same input → same output.

describe("getDummyTeamNames", () => {
  it("returns [] for count = 0", () => {
    expect(getDummyTeamNames(0)).toEqual([]);
  });

  it("returns [] for negative count (defensive)", () => {
    expect(getDummyTeamNames(-1)).toEqual([]);
    expect(getDummyTeamNames(-100)).toEqual([]);
  });

  it("returns [] for NaN / non-finite (defensive)", () => {
    expect(getDummyTeamNames(NaN)).toEqual([]);
    expect(getDummyTeamNames(Number.POSITIVE_INFINITY)).toEqual([]);
    expect(getDummyTeamNames(Number.NEGATIVE_INFINITY)).toEqual([]);
  });

  it("treats fractional count as floored", () => {
    expect(getDummyTeamNames(2.9)).toEqual([
      BRANDED_TEAMS[0].name,
      BRANDED_TEAMS[1].name,
    ]);
  });

  it("returns the first N branded names when N <= branded pool size", () => {
    expect(getDummyTeamNames(1)).toEqual([BRANDED_TEAMS[0].name]);
    expect(getDummyTeamNames(4)).toEqual(
      BRANDED_TEAMS.slice(0, 4).map((t) => t.name),
    );
    expect(getDummyTeamNames(BRANDED_TEAMS.length)).toEqual(
      BRANDED_TEAMS.map((t) => t.name),
    );
  });

  it("extends with 'Tim Sample N' beyond the branded pool", () => {
    const out = getDummyTeamNames(BRANDED_TEAMS.length + 3);
    // First 10 are branded
    for (let i = 0; i < BRANDED_TEAMS.length; i++) {
      expect(out[i]).toBe(BRANDED_TEAMS[i].name);
    }
    // Next 3 are sequential samples starting at 11
    expect(out[BRANDED_TEAMS.length]).toBe("Tim Sample 11");
    expect(out[BRANDED_TEAMS.length + 1]).toBe("Tim Sample 12");
    expect(out[BRANDED_TEAMS.length + 2]).toBe("Tim Sample 13");
  });

  it("produces 16 unique names for the S2 16-team case", () => {
    const out = getDummyTeamNames(16);
    expect(out).toHaveLength(16);
    expect(new Set(out).size).toBe(16);
  });

  it("never produces duplicates or empty strings", () => {
    const out = getDummyTeamNames(64);
    expect(out).toHaveLength(64);
    expect(new Set(out).size).toBe(64);
    expect(out.every((n) => n.trim().length > 0)).toBe(true);
  });

  it("is deterministic — same input yields same output", () => {
    const a = getDummyTeamNames(20);
    const b = getDummyTeamNames(20);
    expect(a).toEqual(b);
  });
});
