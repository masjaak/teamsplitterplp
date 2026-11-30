import { describe, expect, it } from "vitest";
import { draftPublishBlockers, draftShapeError } from "./team_draft_rules";

/*
 * Team draft state machine (tournament.teamDraft, only while rosterStatus != locked):
 *   none --save(valid shape)--> draft (incomplete teams + unassigned pool allowed)
 *   draft --save--> draft
 *   draft --publish(no blockers)--> published (existing generateTeams + roster lock)
 *   draft --publish(blockers)--> rejected with the first blocker
 * Shape (save) guards: known eligible players only, no player twice, team numbers 1..n unique,
 * captain must be on that team.
 */
const pool = ["a", "b", "c", "d"];
const team = (teamIndex: number, playerIds: string[], captainPlayerId?: string) => ({
  teamIndex,
  playerIds,
  captainPlayerId,
});

describe("draftShapeError", () => {
  it("accepts incomplete teams and leaves the rest unassigned", () => {
    expect(draftShapeError([team(1, ["a"]), team(2, [])], pool)).toBeNull();
  });
  it("rejects duplicates, unknown players, bad numbering and outside captains", () => {
    expect(draftShapeError([team(1, ["a"]), team(2, ["a"])], pool)).toMatch(/lebih dari satu/);
    expect(draftShapeError([team(1, ["z"])], pool)).toMatch(/tidak eligible/);
    expect(draftShapeError([team(1, []), team(1, [])], pool)).toMatch(/Nomor team/);
    expect(draftShapeError([team(1, ["a"], "b")], pool)).toMatch(/Kapten/);
  });
});

describe("draftPublishBlockers", () => {
  const rules = { teamCount: 2, teamSize: 2, eligiblePlayerIds: pool };
  it("is empty for full teams with captains and nobody unassigned", () => {
    expect(draftPublishBlockers([team(1, ["a", "b"], "a"), team(2, ["c", "d"], "d")], rules)).toEqual([]);
  });
  it("lists every reason a draft cannot be published", () => {
    expect(draftPublishBlockers([team(1, ["a"])], rules)).toEqual([
      "Butuh 2 team, draft punya 1.",
      "Team 1 baru 1 dari 2 pemain.",
      "Team 1 belum punya kapten.",
      "3 pemain eligible belum masuk team.",
    ]);
  });
});
