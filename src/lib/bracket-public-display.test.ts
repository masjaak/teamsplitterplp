import { describe, it, expect } from "vitest";
import { computeBracketPublicDisplay } from "./bracket-public-display";
import type { BracketRow, BracketMatchRow } from "./brackets";

// ---------------------------------------------------------------------------
// State machine: bracket public display
// ---------------------------------------------------------------------------
//
// What the public room page does with the room's bracket data depends on:
//   - whether a bracket row exists at all
//   - whether any match rows have been generated
//   - the bracket lifecycle status (Draft / Active / Finished)
//
// Output is a tagged union so the caller doesn't have to re-derive the
// transitions inline. This is a pure function — no React, no Convex.
//
// Transitions:
//   no bracket            → { kind: "hidden" }
//   bracket + 0 matches   → { kind: "hidden" }      (defensive)
//   bracket + Draft       → { kind: "draft", ... }  (visible w/ "Belum dimulai" badge)
//   bracket + Active      → { kind: "active" }      (normal full render)
//   bracket + Finished    → { kind: "finished", championTeamName? }
//
// Anything else (unknown status string slipping through Convex) falls
// back to "hidden" — never crash the public page on bad data.

const baseBracket = (
  overrides: Partial<BracketRow> = {},
): BracketRow => ({
  _id: "b1",
  roomCode: "ROOMA",
  title: "Bracket Test",
  mode: "Single Elimination",
  status: "Draft",
  createdAt: 0,
  updatedAt: 0,
  ...overrides,
});

const baseMatch = (
  overrides: Partial<BracketMatchRow> = {},
): BracketMatchRow => ({
  _id: "m1",
  bracketId: "b1",
  roomCode: "ROOMA",
  round: 1,
  matchNumber: 1,
  status: "Upcoming",
  createdAt: 0,
  updatedAt: 0,
  ...overrides,
});

describe("computeBracketPublicDisplay", () => {
  it("hides when bracket is null", () => {
    expect(computeBracketPublicDisplay(null, [])).toEqual({ kind: "hidden" });
  });

  it("hides when bracket is null even if matches array somehow has rows", () => {
    // Defensive: matches without a bracket header is corrupt state. Hide.
    const orphanMatch = baseMatch();
    expect(computeBracketPublicDisplay(null, [orphanMatch])).toEqual({
      kind: "hidden",
    });
  });

  it("hides when bracket exists but matches are empty", () => {
    expect(
      computeBracketPublicDisplay(baseBracket({ status: "Draft" }), []),
    ).toEqual({ kind: "hidden" });
    expect(
      computeBracketPublicDisplay(baseBracket({ status: "Active" }), []),
    ).toEqual({ kind: "hidden" });
  });

  it("returns draft state with public-friendly message when status is Draft", () => {
    const out = computeBracketPublicDisplay(
      baseBracket({ status: "Draft" }),
      [baseMatch()],
    );
    expect(out.kind).toBe("draft");
    if (out.kind === "draft") {
      // Message must be non-empty and signal the bracket is being prepared.
      // We don't pin exact copy here so wording can be tweaked without breaking
      // the contract.
      expect(out.message.length).toBeGreaterThan(0);
      expect(out.message.toLowerCase()).toMatch(
        /belum|disusun|dipersiapkan|siap/,
      );
    }
  });

  it("returns active state when status is Active", () => {
    const out = computeBracketPublicDisplay(
      baseBracket({ status: "Active" }),
      [baseMatch()],
    );
    expect(out).toEqual({ kind: "active" });
  });

  it("returns finished state with champion when status is Finished and champion set", () => {
    const out = computeBracketPublicDisplay(
      baseBracket({
        status: "Finished",
        championTeamName: "Squirtle Squad",
      }),
      [baseMatch({ status: "Finished", winnerTeamName: "Squirtle Squad" })],
    );
    expect(out).toEqual({
      kind: "finished",
      championTeamName: "Squirtle Squad",
    });
  });

  it("returns finished state without champion when no champion stamped", () => {
    // Edge: a Finished bracket where championTeamName was never written.
    // We don't synthesise one; the consumer can omit the champion banner.
    const out = computeBracketPublicDisplay(
      baseBracket({ status: "Finished" }),
      [baseMatch({ status: "Finished" })],
    );
    expect(out).toEqual({ kind: "finished", championTeamName: undefined });
  });

  it("hides on unknown status (defensive — never crash public page)", () => {
    // Cast through unknown so the test exercises runtime-bad data
    // even though TS would normally reject it at the call site.
    const corruptBracket = baseBracket({
      status: "Pending" as unknown as BracketRow["status"],
    });
    expect(
      computeBracketPublicDisplay(corruptBracket, [baseMatch()]),
    ).toEqual({ kind: "hidden" });
  });

  it("draft state survives single-match minimum (1 R1 match, no teams assigned yet)", () => {
    // Spec: as soon as admin runs `createTournamentStructure`, R1 matches
    // exist with TBD names. The bracket is in Draft and the public page
    // should show the structure with the "Belum dimulai" badge — players
    // can already see how many slots there will be.
    const r1Tbd = baseMatch({
      teamAName: undefined,
      teamBName: undefined,
    });
    const out = computeBracketPublicDisplay(
      baseBracket({ status: "Draft" }),
      [r1Tbd],
    );
    expect(out.kind).toBe("draft");
  });
});
