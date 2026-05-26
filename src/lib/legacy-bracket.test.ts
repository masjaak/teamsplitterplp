import { describe, expect, it } from "vitest";
import { isLegacyBracket } from "./legacy-bracket";
import type { BracketMatchRow } from "./brackets";

// Detect "legacy" / casual-match-list bracket data: all matches in
// a single round, none with `nextMatchId` wiring. These rooms were
// generated before the full single-elimination tree builder shipped.
//
// The Bracket Board uses this to:
//   - skip rendering misleading "Final" labels for round 1
//   - surface a warning telling admin to Reset + Generate to upgrade
//   - keep the matches visible so admin can still finish the mabar
//     without losing data

function m(over: Partial<BracketMatchRow> = {}): BracketMatchRow {
  return {
    _id: "m-" + Math.random().toString(36).slice(2, 8),
    bracketId: "b1",
    roomCode: "ABCD",
    round: 1,
    matchNumber: 1,
    status: "Upcoming",
    createdAt: 0,
    updatedAt: 0,
    ...over,
  };
}

describe("isLegacyBracket", () => {
  it("empty matches → false (nothing to label as legacy)", () => {
    expect(isLegacyBracket([])).toBe(false);
  });

  it("single round + zero nextMatchId across all matches → true (legacy)", () => {
    expect(
      isLegacyBracket([
        m({ round: 1, matchNumber: 1 }),
        m({ round: 1, matchNumber: 2 }),
        m({ round: 1, matchNumber: 3 }),
        m({ round: 1, matchNumber: 4 }),
        m({ round: 1, matchNumber: 5 }),
      ]),
    ).toBe(true);
  });

  it("multiple rounds → false (true tournament)", () => {
    expect(
      isLegacyBracket([
        m({ round: 1, matchNumber: 1, nextMatchId: "m3" }),
        m({ round: 1, matchNumber: 2, nextMatchId: "m3" }),
        m({ round: 2, matchNumber: 3 }),
      ]),
    ).toBe(false);
  });

  it("single round but at least one nextMatchId → false (partial wiring → not legacy)", () => {
    // Defensive: if even one match has progression wiring, it's not
    // a flat casual list. The pre-built tree might be in the middle
    // of round 1.
    expect(
      isLegacyBracket([
        m({ round: 1, matchNumber: 1, nextMatchId: "ghost" }),
        m({ round: 1, matchNumber: 2 }),
      ]),
    ).toBe(false);
  });

  it("only one match (final-of-2 case) → false (single match isn't 'legacy', it's a 1-match bracket)", () => {
    // 2-team bracket = 1 match, no progression needed. Don't flag
    // this as legacy or the warning will spam every 2-team room.
    expect(isLegacyBracket([m({ round: 1, matchNumber: 1 })])).toBe(false);
  });
});
