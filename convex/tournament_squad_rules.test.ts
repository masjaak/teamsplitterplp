import { describe, expect, it } from "vitest";
import {
  nextSquadStatus,
  normalizeSquadName,
  validateSquadRoster,
  DEFAULT_SQUAD_RULES,
} from "./tournament_squad_rules";

describe("squad status machine", () => {
  it.each([
    ["pending", "approve", "approved"],
    ["pending", "reject", "rejected"],
    ["pending", "edit", "pending"],
    ["pending", "withdraw", "withdrawn"],
    ["approved", "edit", "pending"],
    ["approved", "dispute", "pending"],
    ["approved", "withdraw", "withdrawn"],
    ["approved", "reject", "rejected"],
    ["rejected", "edit", "pending"],
  ] as const)("%s + %s -> %s", (from, event, to) => {
    expect(nextSquadStatus(from, event)).toBe(to);
  });

  it.each([
    ["approved", "approve"],
    ["rejected", "approve"],
    ["withdrawn", "edit"],
    ["withdrawn", "approve"],
    ["rejected", "withdraw"],
  ] as const)("rejects %s + %s", (from, event) => {
    expect(() => nextSquadStatus(from, event)).toThrow();
  });
});

describe("squad name", () => {
  it("collapses whitespace and derives a case-insensitive key", () => {
    expect(normalizeSquadName("  Team   Kopi  ")).toEqual({ name: "Team Kopi", key: "team kopi" });
  });
  it.each(["", "a", "x".repeat(33), "<script>", "Tim\u0000"])("rejects %j", (value) => {
    expect(() => normalizeSquadName(value)).toThrow();
  });
});

describe("squad roster", () => {
  const ids = ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"];
  it("accepts 5 players and up to 2 substitutes", () => {
    expect(() =>
      validateSquadRoster(ids.slice(0, 5), ids.slice(5, 7), DEFAULT_SQUAD_RULES),
    ).not.toThrow();
    expect(() => validateSquadRoster(ids.slice(0, 5), [], DEFAULT_SQUAD_RULES)).not.toThrow();
  });
  it("rejects wrong active count, too many subs and duplicates", () => {
    expect(() => validateSquadRoster(ids.slice(0, 4), [], DEFAULT_SQUAD_RULES)).toThrow(/5 pemain/);
    expect(() =>
      validateSquadRoster(ids.slice(0, 5), ids.slice(5, 8), DEFAULT_SQUAD_RULES),
    ).toThrow(/cadangan/);
    expect(() =>
      validateSquadRoster(["p1", "p1", "p2", "p3", "p4"], [], DEFAULT_SQUAD_RULES),
    ).toThrow(/dua kali/);
    expect(() => validateSquadRoster(ids.slice(0, 5), ["p1"], DEFAULT_SQUAD_RULES)).toThrow(
      /dua kali/,
    );
  });
  it("honours configured rules", () => {
    expect(() =>
      validateSquadRoster(ids.slice(0, 3), [], { activePlayers: 3, maxSubstitutes: 0 }),
    ).not.toThrow();
    expect(() =>
      validateSquadRoster(ids.slice(0, 3), ["p4"], { activePlayers: 3, maxSubstitutes: 0 }),
    ).toThrow();
  });
});
