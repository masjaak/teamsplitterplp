import { describe, expect, it } from "vitest";
import { RANKS, rankWeight } from "./players";

// Mobile Legends rank ladder used for splitter balancing. Lower
// `rankWeight` => weaker rank => splitter pairs them with stronger
// teammates. Adding new ranks at the LOW end shifts weights up but
// preserves relative ordering, which is all the splitter cares about.

describe("RANKS — full practical MLBB ladder", () => {
  it("includes 11 entries in lowest → highest order", () => {
    expect(RANKS).toEqual([
      "Unranked / Classic Player",
      "Warrior",
      "Elite",
      "Master",
      "Grandmaster",
      "Epic",
      "Legend",
      "Mythic",
      "Mythical Honor",
      "Mythical Glory",
      "Mythical Immortal",
    ]);
  });

  it("rankWeight follows the array order", () => {
    expect(rankWeight("Unranked / Classic Player")).toBe(0);
    expect(rankWeight("Warrior")).toBe(1);
    expect(rankWeight("Elite")).toBe(2);
    expect(rankWeight("Master")).toBe(3);
    expect(rankWeight("Grandmaster")).toBe(4);
    expect(rankWeight("Epic")).toBe(5);
    expect(rankWeight("Legend")).toBe(6);
    expect(rankWeight("Mythic")).toBe(7);
    expect(rankWeight("Mythical Honor")).toBe(8);
    expect(rankWeight("Mythical Glory")).toBe(9);
    expect(rankWeight("Mythical Immortal")).toBe(10);
  });

  it("Mythical Immortal ranks above Mythical Glory", () => {
    expect(rankWeight("Mythical Immortal")).toBeGreaterThan(
      rankWeight("Mythical Glory"),
    );
  });

  it("Mythical Glory ranks above Mythical Honor", () => {
    expect(rankWeight("Mythical Glory")).toBeGreaterThan(
      rankWeight("Mythical Honor"),
    );
  });

  it("Mythical Honor ranks above Mythic", () => {
    expect(rankWeight("Mythical Honor")).toBeGreaterThan(rankWeight("Mythic"));
  });

  it("low ladder ascends Unranked < Warrior < Elite < Master < Grandmaster < Epic", () => {
    const order = [
      "Unranked / Classic Player",
      "Warrior",
      "Elite",
      "Master",
      "Grandmaster",
      "Epic",
    ] as const;
    for (let i = 1; i < order.length; i++) {
      expect(rankWeight(order[i])).toBeGreaterThan(rankWeight(order[i - 1]));
    }
  });

  it("preserves relative ordering of pre-update ranks (Epic < Legend < Mythic < Mythical Immortal)", () => {
    // Existing data uses Epic..Mythical Immortal. Adding new low
    // ranks at the start must not flip those.
    expect(rankWeight("Epic")).toBeLessThan(rankWeight("Legend"));
    expect(rankWeight("Legend")).toBeLessThan(rankWeight("Mythic"));
    expect(rankWeight("Mythic")).toBeLessThan(rankWeight("Mythical Immortal"));
  });

  it("rankWeight returns a SAFE fallback for unknown / legacy values (does not return -1)", () => {
    // Defensive: old saved rows or hand-edited data must not break
    // the splitter's avg arithmetic. Fallback is the middle of the
    // ladder — neutral pull, not a 'free buff'.
    const w = rankWeight("Some Unknown Rank" as never);
    expect(Number.isFinite(w)).toBe(true);
    expect(w).toBeGreaterThanOrEqual(0);
    expect(w).toBeLessThan(RANKS.length);
  });

  it("rankWeight handles empty string / undefined defensively", () => {
    expect(Number.isFinite(rankWeight("" as never))).toBe(true);
    expect(Number.isFinite(rankWeight(undefined as never))).toBe(true);
    expect(Number.isFinite(rankWeight(null as never))).toBe(true);
  });
});
