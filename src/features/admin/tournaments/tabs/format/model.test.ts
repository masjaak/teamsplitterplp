import { describe, expect, it } from "vitest";
import { roundRobinGroupSizes, roundRobinSummary } from "./model";

describe("roundRobinGroupSizes", () => {
  it.each([
    [8, 2, [4, 4]],
    [5, 2, [3, 2]],
    [4, 0, [4]],
    [0, 3, [0, 0, 0]],
  ])("balances %i entrants across %i groups", (selected, groups, expected) => {
    expect(roundRobinGroupSizes(selected, groups)).toEqual(expected);
  });
});

describe("roundRobinSummary", () => {
  it.each([
    [8, 2, 12],
    [5, 2, 4],
    [4, 0, 6],
    [0, 3, 0],
  ])("balances %i entrants across %i groups to %i matches", (selected, groups, expected) => {
    expect(roundRobinSummary(selected, groups).matchCount).toBe(expected);
  });
});
