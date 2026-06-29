import { describe, expect, it } from "vitest";
import { cleanRankStarsValue, formatRankWithStars, isMythicRank } from "./rank-stars";

describe("rank star helpers", () => {
  it.each(["Mythic", "Mythical Honor", "Mythical Glory", "Mythical Immortal"])(
    "treats %s as Mythic-level",
    (rank) => {
      expect(isMythicRank(rank)).toBe(true);
      expect(cleanRankStarsValue("87", rank)).toBe(87);
      expect(formatRankWithStars(rank, 87)).toBe(`${rank} · 87 bintang`);
    },
  );

  it.each([
    "Legend",
    "Epic",
    "Grandmaster",
    "Master",
    "Elite",
    "Warrior",
    "Unranked / Classic Player",
    "",
    null,
    undefined,
  ])("hides and clears stars for %s", (rank) => {
    const displayRank = rank || "Legend";
    expect(isMythicRank(rank)).toBe(false);
    expect(cleanRankStarsValue("9999", rank)).toBeUndefined();
    expect(formatRankWithStars(displayRank, 9999)).toBe(displayRank);
  });

  it("defaults missing Mythic-level stars to 0", () => {
    expect(cleanRankStarsValue("", "Mythical Glory")).toBe(0);
    expect(formatRankWithStars("Mythic", undefined)).toBe("Mythic");
  });

  it("rejects invalid Mythic-level stars", () => {
    expect(cleanRankStarsValue("1.5", "Mythic")).toBeNull();
    expect(cleanRankStarsValue("-1", "Mythic")).toBeNull();
    expect(cleanRankStarsValue("10000", "Mythic")).toBeNull();
    expect(cleanRankStarsValue("abc", "Mythic")).toBeNull();
  });
});
