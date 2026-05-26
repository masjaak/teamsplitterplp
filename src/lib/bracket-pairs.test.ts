import { describe, expect, it } from "vitest";
import { pairMatchesByNext } from "./bracket-pairs";
import type { BracketMatchRow } from "./brackets";

// Pure helper that groups bracket matches per round into PAIRS, where
// each pair = the 1-2 matches that feed into the same next-round
// match (via `nextMatchId`). Drives the bracket-connector rendering:
// each pair gets a vertical join line + horizontal stubs, and pair
// midpoints align (via `justify-around` flexbox) with the next-round
// match they feed.
//
// Output shape:
//   [
//     { round: 1, isFinal: false, pairs: [[m1, m2], [m3, m4]] },
//     { round: 2, isFinal: false, pairs: [[m5, m6]] },
//     { round: 3, isFinal: true,  pairs: [[m7]] },
//   ]
//
// `isFinal === true` for the highest-round column. Final-round
// matches render as singletons — no pair wrapper, no vertical join.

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

describe("pairMatchesByNext", () => {
  it("empty input → empty list", () => {
    expect(pairMatchesByNext([])).toEqual([]);
  });

  it("single match → one column, isFinal=true, single pair with one match", () => {
    const only = m({ _id: "only", round: 1, matchNumber: 1 });
    const out = pairMatchesByNext([only]);
    expect(out).toHaveLength(1);
    expect(out[0].round).toBe(1);
    expect(out[0].isFinal).toBe(true);
    expect(out[0].pairs).toEqual([[only]]);
  });

  it("4 → 2 → 1 single-elimination bracket: produces 3 columns with correct pairing", () => {
    const m1 = m({ _id: "m1", round: 1, matchNumber: 1, nextMatchId: "m5" });
    const m2 = m({ _id: "m2", round: 1, matchNumber: 2, nextMatchId: "m5" });
    const m3 = m({ _id: "m3", round: 1, matchNumber: 3, nextMatchId: "m6" });
    const m4 = m({ _id: "m4", round: 1, matchNumber: 4, nextMatchId: "m6" });
    const m5 = m({ _id: "m5", round: 2, matchNumber: 5, nextMatchId: "m7" });
    const m6 = m({ _id: "m6", round: 2, matchNumber: 6, nextMatchId: "m7" });
    const m7 = m({ _id: "m7", round: 3, matchNumber: 7 });

    const out = pairMatchesByNext([m1, m2, m3, m4, m5, m6, m7]);

    expect(out.map((c) => c.round)).toEqual([1, 2, 3]);
    expect(out[0].isFinal).toBe(false);
    expect(out[1].isFinal).toBe(false);
    expect(out[2].isFinal).toBe(true);

    // Round 1 → two pairs feeding into m5 + m6 respectively.
    expect(out[0].pairs).toHaveLength(2);
    expect(out[0].pairs[0].map((p) => p._id)).toEqual(["m1", "m2"]);
    expect(out[0].pairs[1].map((p) => p._id)).toEqual(["m3", "m4"]);

    // Round 2 → one pair feeding into m7.
    expect(out[1].pairs).toEqual([[m5, m6]]);

    // Round 3 → final, singleton.
    expect(out[2].pairs).toEqual([[m7]]);
  });

  it("orders pairs by feeder.matchNumber within nextMatchId groups", () => {
    // Schedule: m4 (matchNumber=4) feeds into m5 alongside m1 (matchNumber=1).
    // Even if input order is shuffled, the pair should sort by matchNumber
    // so the lower number sits at the top.
    const m1 = m({ _id: "m1", round: 1, matchNumber: 1, nextMatchId: "m5" });
    const m4 = m({ _id: "m4", round: 1, matchNumber: 4, nextMatchId: "m5" });
    const m5 = m({ _id: "m5", round: 2, matchNumber: 5 });
    const out = pairMatchesByNext([m4, m1, m5]);
    expect(out[0].pairs[0].map((p) => p._id)).toEqual(["m1", "m4"]);
  });

  it("orders pairs (the OUTER list) by their feed-target match number", () => {
    // m1+m2 feed m6 (later); m3+m4 feed m5 (earlier). The pair feeding
    // m5 should sort first.
    const m1 = m({ _id: "m1", round: 1, matchNumber: 1, nextMatchId: "m6" });
    const m2 = m({ _id: "m2", round: 1, matchNumber: 2, nextMatchId: "m6" });
    const m3 = m({ _id: "m3", round: 1, matchNumber: 3, nextMatchId: "m5" });
    const m4 = m({ _id: "m4", round: 1, matchNumber: 4, nextMatchId: "m5" });
    const m5 = m({ _id: "m5", round: 2, matchNumber: 5 });
    const m6 = m({ _id: "m6", round: 2, matchNumber: 6 });
    const out = pairMatchesByNext([m1, m2, m3, m4, m5, m6]);
    // First pair in round 1 feeds m5 (matchNumber 5), second feeds m6.
    expect(out[0].pairs[0].map((p) => p._id)).toEqual(["m3", "m4"]);
    expect(out[0].pairs[1].map((p) => p._id)).toEqual(["m1", "m2"]);
  });

  it("match without nextMatchId in non-final round → singleton pair", () => {
    // Match m9 has no nextMatchId; the bracket ends at round 2 so m9
    // is treated as one of the round-2 finals.
    const m1 = m({ _id: "m1", round: 1, matchNumber: 1, nextMatchId: "m3" });
    const m2 = m({ _id: "m2", round: 1, matchNumber: 2, nextMatchId: "m3" });
    const m3 = m({ _id: "m3", round: 2, matchNumber: 3 });
    const out = pairMatchesByNext([m1, m2, m3]);
    expect(out[1].isFinal).toBe(true);
    expect(out[1].pairs).toEqual([[m3]]);
  });

  it("Bye matches are included as regular nodes in their round", () => {
    const bye = m({
      _id: "bye",
      round: 1,
      matchNumber: 1,
      status: "Bye",
      byeTeamName: "RM",
      nextMatchId: "m3",
    });
    const real = m({
      _id: "real",
      round: 1,
      matchNumber: 2,
      status: "Upcoming",
      nextMatchId: "m3",
    });
    const m3 = m({ _id: "m3", round: 2, matchNumber: 3 });
    const out = pairMatchesByNext([bye, real, m3]);
    expect(out[0].pairs[0].map((p) => p._id)).toEqual(["bye", "real"]);
  });

  it("round numbers do not need to start at 1 (defensive)", () => {
    const m1 = m({ _id: "m1", round: 5, matchNumber: 1, nextMatchId: "m2" });
    const m2 = m({ _id: "m2", round: 6, matchNumber: 2 });
    const out = pairMatchesByNext([m1, m2]);
    expect(out.map((c) => c.round)).toEqual([5, 6]);
    expect(out[0].isFinal).toBe(false);
    expect(out[1].isFinal).toBe(true);
  });

  it("deterministic across calls (no randomization)", () => {
    const inputs = [
      m({ _id: "m1", round: 1, matchNumber: 1, nextMatchId: "m3" }),
      m({ _id: "m2", round: 1, matchNumber: 2, nextMatchId: "m3" }),
      m({ _id: "m3", round: 2, matchNumber: 3 }),
    ];
    const a = pairMatchesByNext(inputs);
    const b = pairMatchesByNext(inputs);
    expect(JSON.stringify(a)).toEqual(JSON.stringify(b));
  });
});
