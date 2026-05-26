import { describe, expect, it } from "vitest";
import { canSwapMatchTeam } from "./swap_match_team_guard";
import type { BracketMatchRow } from "../src/lib/brackets";

// Pure validator for admin "Swap Team in Match" — fixes a wrong
// team placement on an UPCOMING match before play starts.
//
// Rules (v1, conservative):
//   1. match.status === "Upcoming"
//   2. no score, no winner, no MVP recorded yet
//   3. the target slot's CURRENT team must be a real team name
//      (not empty / placeholder) — placeholder slots from
//      downstream rounds use a different correction flow
//   4. newTeamName must be non-empty
//   5. newTeamName !== current slot value (no-op rejection)
//   6. newTeamName must NOT be the OTHER slot's team in this match
//      (would create a duplicate "X vs X" matchup)
//   7. newTeamName must NOT already be active in any other UPCOMING
//      match — moving a team out of one bracket slot leaves a hole
//      that can't be filled without further admin work; v1 forbids
//      this to keep the bracket consistent.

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

describe("canSwapMatchTeam", () => {
  it("happy path — swap teamA in upcoming match with no result", () => {
    const target = m({
      teamAName: "RM",
      teamBName: "PSG",
      status: "Upcoming",
    });
    const other = m({
      _id: "other",
      teamAName: "BVB",
      teamBName: "FCB",
      status: "Upcoming",
    });
    const r = canSwapMatchTeam({
      match: target,
      slot: "A",
      newTeamName: "MCI",
      allMatches: [target, other],
    });
    expect(r.allowed).toBe(true);
  });

  it("happy path — swap teamB in upcoming match", () => {
    const target = m({ teamAName: "RM", teamBName: "PSG" });
    const r = canSwapMatchTeam({
      match: target,
      slot: "B",
      newTeamName: "BVB",
      allMatches: [target],
    });
    expect(r.allowed).toBe(true);
  });

  it("rejects swap on Finished match", () => {
    const target = m({
      teamAName: "RM",
      teamBName: "PSG",
      status: "Finished",
      teamAScore: 2,
      teamBScore: 1,
      winnerTeamName: "RM",
    });
    const r = canSwapMatchTeam({
      match: target,
      slot: "A",
      newTeamName: "BVB",
      allMatches: [target],
    });
    expect(r.allowed).toBe(false);
    if (!r.allowed) expect(r.reason.toLowerCase()).toContain("selesai");
  });

  it("rejects swap when match has any score recorded", () => {
    const target = m({
      teamAName: "RM",
      teamBName: "PSG",
      teamAScore: 1,
    });
    const r = canSwapMatchTeam({
      match: target,
      slot: "A",
      newTeamName: "BVB",
      allMatches: [target],
    });
    expect(r.allowed).toBe(false);
  });

  it("rejects swap when match has MVP set", () => {
    const target = m({
      teamAName: "RM",
      teamBName: "PSG",
      mvpPlayerId: "ghost",
    });
    const r = canSwapMatchTeam({
      match: target,
      slot: "A",
      newTeamName: "BVB",
      allMatches: [target],
    });
    expect(r.allowed).toBe(false);
  });

  it("rejects swap on placeholder slot (current team empty)", () => {
    const target = m({
      teamAName: undefined,
      teamBName: "PSG",
    });
    const r = canSwapMatchTeam({
      match: target,
      slot: "A",
      newTeamName: "BVB",
      allMatches: [target],
    });
    expect(r.allowed).toBe(false);
    if (!r.allowed) expect(r.reason.toLowerCase()).toContain("placeholder");
  });

  it("rejects empty newTeamName", () => {
    const target = m({ teamAName: "RM", teamBName: "PSG" });
    const r = canSwapMatchTeam({
      match: target,
      slot: "A",
      newTeamName: "",
      allMatches: [target],
    });
    expect(r.allowed).toBe(false);
  });

  it("rejects no-op swap (new === current)", () => {
    const target = m({ teamAName: "RM", teamBName: "PSG" });
    const r = canSwapMatchTeam({
      match: target,
      slot: "A",
      newTeamName: "RM",
      allMatches: [target],
    });
    expect(r.allowed).toBe(false);
  });

  it("rejects creating a duplicate (X vs X) in same match", () => {
    const target = m({ teamAName: "RM", teamBName: "PSG" });
    const r = canSwapMatchTeam({
      match: target,
      slot: "A",
      newTeamName: "PSG",
      allMatches: [target],
    });
    expect(r.allowed).toBe(false);
    if (!r.allowed) expect(r.reason.toLowerCase()).toContain("duplikat");
  });

  it("rejects swap when newTeam already active in another upcoming match", () => {
    const target = m({
      _id: "target",
      teamAName: "RM",
      teamBName: "PSG",
    });
    const occupied = m({
      _id: "occupied",
      teamAName: "BVB",
      teamBName: "FCB",
    });
    const r = canSwapMatchTeam({
      match: target,
      slot: "A",
      newTeamName: "BVB", // already in `occupied` match
      allMatches: [target, occupied],
    });
    expect(r.allowed).toBe(false);
    if (!r.allowed) expect(r.reason.toLowerCase()).toContain("dijadwalkan");
  });

  it("allows swap when newTeam is in a Finished match (already played)", () => {
    // Edge case: a team that finished its prior match could still be
    // moved into an upcoming slot in a different bracket; finished
    // matches don't lock the team out of future slots.
    const target = m({
      _id: "target",
      teamAName: "RM",
      teamBName: "PSG",
    });
    const finished = m({
      _id: "finished",
      teamAName: "BVB",
      teamBName: "FCB",
      status: "Finished",
      winnerTeamName: "BVB",
    });
    const r = canSwapMatchTeam({
      match: target,
      slot: "A",
      newTeamName: "BVB", // BVB's match is done; safe to reuse
      allMatches: [target, finished],
    });
    expect(r.allowed).toBe(true);
  });
});
