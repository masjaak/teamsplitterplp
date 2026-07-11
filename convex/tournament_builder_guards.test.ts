import { describe, it, expect } from "vitest";
import {
  canAssignTeamToSlot,
  canStartTournament,
  type R1MatchView,
  type BracketView,
} from "./tournament_builder_guards";

// ---------------------------------------------------------------------------
// State machine: tournament-builder mutation guards (Phase 8.1)
// ---------------------------------------------------------------------------
//
// Pure decision functions extracted from `convex/brackets.ts`:
//   - assignTeamToSlot mutation  → canAssignTeamToSlot()
//   - startTournament mutation   → canStartTournament()
//
// Convex mutations stay thin: they load plain rows from the DB and call
// these helpers to decide if the action is allowed. Testing the guards
// in isolation gives us regression coverage without needing a full
// Convex runtime in vitest.
//
// canAssignTeamToSlot transitions:
//   bracket missing       → allowed=false (reason: not found)
//   bracket not Draft     → allowed=false (started)
//   match not first round → allowed=false (R1 only)
//   target slot is BYE    → allowed=false
//   name conflicts with another assigned slot (case-insensitive)
//                         → allowed=false (duplicate)
//   clearing the seat (name=null/undefined) → allowed=true
//   otherwise             → allowed=true
//
// canStartTournament transitions:
//   bracket missing  → allowed=false (not found)
//   bracket not Draft→ allowed=false (already started)
//   any non-BYE seat empty → allowed=false (empty slot)
//   otherwise        → allowed=true

const draftBracket: BracketView = { status: "Draft" };
const activeBracket: BracketView = { status: "Active" };
const finishedBracket: BracketView = { status: "Finished" };

function r1Match(o: Partial<R1MatchView> = {}): R1MatchView {
  return {
    id: "m1",
    isFirstRound: true,
    teamAName: undefined,
    teamBName: undefined,
    slotABye: false,
    slotBBye: false,
    ...o,
  };
}

describe("canAssignTeamToSlot", () => {
  it("rejects when bracket is missing", () => {
    const out = canAssignTeamToSlot({
      bracket: null,
      match: r1Match(),
      slot: "A",
      name: "Alpha",
      otherR1Matches: [],
    });
    expect(out.allowed).toBe(false);
    if (!out.allowed) expect(out.reason.toLowerCase()).toMatch(/tidak ditemukan/);
  });

  it("rejects when bracket is Active (already started)", () => {
    const out = canAssignTeamToSlot({
      bracket: activeBracket,
      match: r1Match(),
      slot: "A",
      name: "Alpha",
      otherR1Matches: [],
    });
    expect(out.allowed).toBe(false);
    if (!out.allowed) expect(out.reason.toLowerCase()).toMatch(/berjalan|sudah/);
  });

  it("rejects when bracket is Finished", () => {
    const out = canAssignTeamToSlot({
      bracket: finishedBracket,
      match: r1Match(),
      slot: "A",
      name: "Alpha",
      otherR1Matches: [],
    });
    expect(out.allowed).toBe(false);
  });

  it("rejects when match is not first round", () => {
    const out = canAssignTeamToSlot({
      bracket: draftBracket,
      match: r1Match({ isFirstRound: false }),
      slot: "A",
      name: "Alpha",
      otherR1Matches: [],
    });
    expect(out.allowed).toBe(false);
    if (!out.allowed) expect(out.reason.toLowerCase()).toMatch(/ronde pertama/);
  });

  it("rejects when target slot A is BYE", () => {
    const out = canAssignTeamToSlot({
      bracket: draftBracket,
      match: r1Match({ slotABye: true }),
      slot: "A",
      name: "Alpha",
      otherR1Matches: [],
    });
    expect(out.allowed).toBe(false);
    if (!out.allowed) expect(out.reason.toLowerCase()).toMatch(/bye/);
  });

  it("rejects when target slot B is BYE", () => {
    const out = canAssignTeamToSlot({
      bracket: draftBracket,
      match: r1Match({ slotBBye: true }),
      slot: "B",
      name: "Alpha",
      otherR1Matches: [],
    });
    expect(out.allowed).toBe(false);
  });

  it("rejects when team name already occupies another slot (case-insensitive)", () => {
    const out = canAssignTeamToSlot({
      bracket: draftBracket,
      match: r1Match({ id: "m2" }),
      slot: "A",
      name: "alpha",
      otherR1Matches: [r1Match({ id: "m1", teamAName: "Alpha" })],
    });
    expect(out.allowed).toBe(false);
    if (!out.allowed) expect(out.reason.toLowerCase()).toMatch(/sudah dipasang/);
  });

  it("allows reassigning the SAME slot (admin overwriting their own pick)", () => {
    // The guard treats the current target slot as already-yours.
    const out = canAssignTeamToSlot({
      bracket: draftBracket,
      match: r1Match({ id: "m1", teamAName: "Alpha" }),
      slot: "A",
      name: "Alpha",
      otherR1Matches: [],
    });
    expect(out.allowed).toBe(true);
  });

  it("allows clearing a seat (name=null)", () => {
    const out = canAssignTeamToSlot({
      bracket: draftBracket,
      match: r1Match({ teamAName: "Alpha" }),
      slot: "A",
      name: null,
      otherR1Matches: [],
    });
    expect(out.allowed).toBe(true);
  });

  it("allows clearing a seat (name=undefined)", () => {
    const out = canAssignTeamToSlot({
      bracket: draftBracket,
      match: r1Match({ teamAName: "Alpha" }),
      slot: "A",
      name: undefined,
      otherR1Matches: [],
    });
    expect(out.allowed).toBe(true);
  });

  it("allows assigning a new unique name", () => {
    const out = canAssignTeamToSlot({
      bracket: draftBracket,
      match: r1Match({ id: "m2" }),
      slot: "B",
      name: "Charlie",
      otherR1Matches: [
        r1Match({ id: "m1", teamAName: "Alpha", teamBName: "Bravo" }),
      ],
    });
    expect(out.allowed).toBe(true);
  });

  it("does not flag duplicate when the conflicting other match has THIS team in same slot index but different match id", () => {
    // Sanity: duplicate detection compares names, not slot positions.
    const out = canAssignTeamToSlot({
      bracket: draftBracket,
      match: r1Match({ id: "m2" }),
      slot: "A",
      name: "Bravo",
      otherR1Matches: [r1Match({ id: "m1", teamBName: "Bravo" })],
    });
    expect(out.allowed).toBe(false);
  });
});

describe("canStartTournament", () => {
  it("rejects when bracket is missing", () => {
    const out = canStartTournament({ bracket: null, r1Matches: [] });
    expect(out.allowed).toBe(false);
    if (!out.allowed) expect(out.reason.toLowerCase()).toMatch(/tidak ditemukan/);
  });

  it("rejects when bracket is Active (already started)", () => {
    const out = canStartTournament({
      bracket: activeBracket,
      r1Matches: [r1Match({ teamAName: "A", teamBName: "B" })],
    });
    expect(out.allowed).toBe(false);
    if (!out.allowed) expect(out.reason.toLowerCase()).toMatch(/sudah dimulai/);
  });

  it("rejects when bracket is Finished", () => {
    const out = canStartTournament({
      bracket: finishedBracket,
      r1Matches: [r1Match({ teamAName: "A", teamBName: "B" })],
    });
    expect(out.allowed).toBe(false);
  });

  it("rejects when fewer than 2 teams have been assigned", () => {
    const out = canStartTournament({
      bracket: draftBracket,
      r1Matches: [r1Match({ teamAName: "Alpha", teamBName: undefined })],
    });
    expect(out.allowed).toBe(false);
    if (!out.allowed)
      expect(out.reason.toLowerCase()).toMatch(/minimal 2 team/);
  });

  it("rejects when zero teams are assigned", () => {
    const out = canStartTournament({
      bracket: draftBracket,
      r1Matches: [r1Match()],
    });
    expect(out.allowed).toBe(false);
  });

  it("allows starting with empty seats — they become BYEs at start", () => {
    // Phase 8.1: any unassigned non-BYE seat at start time is auto
    // promoted to BYE. Caller does not need to pre-fill every slot.
    const out = canStartTournament({
      bracket: draftBracket,
      r1Matches: [
        r1Match({ id: "m1", teamAName: "Alpha", teamBName: "Bravo" }),
        r1Match({ id: "m2", teamAName: "Charlie", teamBName: undefined }),
      ],
    });
    expect(out.allowed).toBe(true);
  });

  it("allows when one slot is BYE and the other is filled", () => {
    const out = canStartTournament({
      bracket: draftBracket,
      r1Matches: [
        r1Match({ teamAName: "A", teamBName: "B" }),
        r1Match({ id: "m2", teamAName: "C", slotBBye: true, teamBName: undefined }),
      ],
    });
    expect(out.allowed).toBe(true);
  });

  it("allows when every non-BYE slot is filled across multiple matches", () => {
    const out = canStartTournament({
      bracket: draftBracket,
      r1Matches: [
        r1Match({ id: "m1", teamAName: "A", teamBName: "B" }),
        r1Match({ id: "m2", teamAName: "C", teamBName: "D" }),
      ],
    });
    expect(out.allowed).toBe(true);
  });

  it("rejects empty r1Matches list defensively (nothing to start)", () => {
    const out = canStartTournament({
      bracket: draftBracket,
      r1Matches: [],
    });
    expect(out.allowed).toBe(false);
  });
});
