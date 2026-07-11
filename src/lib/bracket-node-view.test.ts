import { describe, expect, it } from "vitest";
import { getMatchNodeView } from "./bracket-node-view";
import type { BracketMatchRow } from "./brackets";
import type { Player } from "./players";

// Pure presentational derivation for the read-only Bracket View
// nodes in the admin dashboard. Returns a small flat shape so the
// renderer stays display-only with no fallback branching in JSX.
//
// State machine:
//   status === "Bye"        → bye node
//                              winnerSide = null  (the player just
//                              advances by walkover; we don't render
//                              a winner check)
//   status === "Upcoming"   → either or both teams may be missing
//                              (waiting on a previous round). No
//                              score, no winner highlight.
//   status === "Finished"   → score present, winnerSide derived
//                              from winnerTeamName.
//   bad / missing fields    → safe defaults (empty strings, null
//                              winner). Never throw.

function p(over: Partial<Player> = {}): Player {
  return {
    id: "p-" + Math.random(),
    name: "X",
    nickname: "X",
    main_role: "Roamer",
    secondary_role: null,
    rank: "Mythic",
    status: "Ready",
    is_valid: true,
    created_at: "",
    updated_at: "",
    team_name: "",
    assigned_role: "",
    ...over,
  };
}

function m(over: Partial<BracketMatchRow> = {}): BracketMatchRow {
  return {
    _id: "m-" + Math.random(),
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

describe("getMatchNodeView", () => {
  it("Upcoming match with both teams set", () => {
    const v = getMatchNodeView(
      m({
        teamAName: "Ronda Midlane",
        teamBName: "Cicilan Savage",
        status: "Upcoming",
      }),
      [],
    );
    expect(v.kind).toBe("upcoming");
    expect(v.teamAName).toBe("Ronda Midlane");
    expect(v.teamBName).toBe("Cicilan Savage");
    expect(v.scoreLabel).toBeNull();
    expect(v.winnerSide).toBeNull();
    expect(v.mvpNickname).toBeNull();
  });

  it("Upcoming match with one slot waiting (next round before previous finishes)", () => {
    const v = getMatchNodeView(
      m({ teamAName: "Ronda Midlane", teamBName: undefined }),
      [],
    );
    expect(v.kind).toBe("upcoming");
    expect(v.teamAName).toBe("Ronda Midlane");
    expect(v.teamBName).toBe("");
    expect(v.winnerSide).toBeNull();
  });

  it("Bye match → kind=bye, winnerSide=null", () => {
    const v = getMatchNodeView(
      m({
        teamAName: "Ronda Midlane",
        teamBName: undefined,
        byeTeamName: "Ronda Midlane",
        status: "Bye",
      }),
      [],
    );
    expect(v.kind).toBe("bye");
    expect(v.byeTeamName).toBe("Ronda Midlane");
    // Bye teams advance — no winner check rendered, score is null.
    expect(v.winnerSide).toBeNull();
    expect(v.scoreLabel).toBeNull();
  });

  it("Finished match → score + winnerSide derived from winnerTeamName", () => {
    const v = getMatchNodeView(
      m({
        teamAName: "RM",
        teamBName: "PSG",
        teamAScore: 2,
        teamBScore: 1,
        winnerTeamName: "RM",
        status: "Finished",
      }),
      [],
    );
    expect(v.kind).toBe("finished");
    expect(v.scoreLabel).toBe("2 – 1");
    expect(v.winnerSide).toBe("A");
  });

  it("Finished match with B winning → winnerSide=B", () => {
    const v = getMatchNodeView(
      m({
        teamAName: "RM",
        teamBName: "PSG",
        teamAScore: 0,
        teamBScore: 3,
        winnerTeamName: "PSG",
        status: "Finished",
      }),
      [],
    );
    expect(v.winnerSide).toBe("B");
    expect(v.scoreLabel).toBe("0 – 3");
  });

  it("Finished match with missing scores → renders 0 – 0 defensively", () => {
    const v = getMatchNodeView(
      m({
        teamAName: "RM",
        teamBName: "PSG",
        winnerTeamName: "RM",
        status: "Finished",
      }),
      [],
    );
    expect(v.scoreLabel).toBe("0 – 0");
    expect(v.winnerSide).toBe("A");
  });

  it("MVP resolves to player nickname when player exists", () => {
    const player = p({ id: "mvp-1", nickname: "Lancelot" });
    const v = getMatchNodeView(
      m({
        teamAName: "RM",
        teamBName: "PSG",
        mvpPlayerId: "mvp-1",
        winnerTeamName: "RM",
        teamAScore: 1,
        teamBScore: 0,
        status: "Finished",
      }),
      [player],
    );
    expect(v.mvpNickname).toBe("Lancelot");
  });

  it("Stale MVP id → mvpNickname is null (no crash)", () => {
    const v = getMatchNodeView(
      m({
        teamAName: "RM",
        teamBName: "PSG",
        mvpPlayerId: "ghost",
        status: "Finished",
        winnerTeamName: "RM",
        teamAScore: 1,
        teamBScore: 0,
      }),
      [],
    );
    expect(v.mvpNickname).toBeNull();
  });

  it("Empty match (no teams, no status set) → kind=upcoming, defensive defaults", () => {
    const v = getMatchNodeView(m({}), []);
    expect(v.kind).toBe("upcoming");
    expect(v.teamAName).toBe("");
    expect(v.teamBName).toBe("");
    expect(v.winnerSide).toBeNull();
  });

  it("matchNumber + round always echoed for label rendering", () => {
    const v = getMatchNodeView(
      m({ matchNumber: 7, round: 3, teamAName: "X", teamBName: "Y" }),
      [],
    );
    expect(v.matchNumber).toBe(7);
    expect(v.round).toBe(3);
  });
});
