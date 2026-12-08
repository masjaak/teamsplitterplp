import { describe, expect, it } from "vitest";
import { formatKillDiff, validateKillDiffDraft } from "./kill-diff";

describe("Kill Diff draft", () => {
  it.each([
    ["+8", "−8", { killDiffA: 8, killDiffB: -8 }],
    ["8", "-8", { killDiffA: 8, killDiffB: -8 }],
    ["0", "0", { killDiffA: 0, killDiffB: 0 }],
    ["", "", { killDiffA: null, killDiffB: null }],
    [" -3 ", "+3", { killDiffA: -3, killDiffB: 3 }],
  ])("accepts %s / %s", (a, b, expected) => {
    expect(validateKillDiffDraft(a, b)).toEqual({ valid: true, ...expected });
  });

  it.each([
    ["8", "", /kedua tim/],
    ["", "−8", /kedua tim/],
    ["8", "-7", /berlawanan/],
    ["1.5", "-1.5", /bilangan bulat/],
    ["delapan", "-8", /bilangan bulat/],
  ])("rejects %s / %s", (a, b, message) => {
    const result = validateKillDiffDraft(a, b);
    expect(result.valid).toBe(false);
    expect(!result.valid && result.message).toMatch(message);
  });

  it("shows stored values with an explicit sign and empty when absent", () => {
    expect([
      formatKillDiff(8),
      formatKillDiff(-8),
      formatKillDiff(0),
      formatKillDiff(undefined),
    ]).toEqual(["+8", "−8", "0", ""]);
  });
});
