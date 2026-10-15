import { describe, expect, it } from "vitest";
import { projectMatchHistory } from "./tournament_match_history";
describe("bracket operator result history privacy", () => {
  it("returns only result whitelisted fields and maps unambiguous legacy match keys", () => {
    const history = projectMatchHistory(
      [
        {
          _id: "a",
          action: "tournament.match.result",
          createdAt: 1,
          actorLabel: "Referee",
          after: JSON.stringify({
            matchKey: "final",
            scoreA: 2,
            scoreB: 0,
            clerkUserId: "private",
            profileId: "private",
          }),
        },
        {
          _id: "b",
          action: "tournament.waitlist.promote",
          createdAt: 2,
          actorLabel: "Admin",
          after: "private membership info",
        },
        {
          _id: "c",
          action: "tournament.match.correct",
          createdAt: 3,
          actorLabel: "Referee",
          after: JSON.stringify({
            matchId: "m1",
            scoreA: 0,
            scoreB: 2,
            reason: "Score sheet verified",
            privateField: "private",
          }),
        },
      ],
      [{ _id: "m1", matchKey: "final" }],
    );
    expect(history).toHaveLength(2);
    expect(history[0]).toMatchObject({ matchId: "m1", scoreA: 2, scoreB: 0 });
    expect(history[1]).toMatchObject({
      matchId: "m1",
      scoreA: 0,
      scoreB: 2,
      reason: "Score sheet verified",
    });
    expect(JSON.stringify(history)).not.toContain("private");
  });
  it("omits malformed entries and ambiguous historical keys", () => {
    expect(
      projectMatchHistory(
        [
          {
            _id: "a",
            action: "tournament.match.result",
            createdAt: 1,
            actorLabel: "Referee",
            after: JSON.stringify({ matchKey: "same", scoreA: 1, scoreB: 0 }),
          },
          {
            _id: "b",
            action: "tournament.match.correct",
            createdAt: 2,
            actorLabel: "Referee",
            after: "invalid-json",
          },
        ],
        [
          { _id: "one", matchKey: "same" },
          { _id: "two", matchKey: "same" },
        ],
      ),
    ).toEqual([]);
  });
});
