import { describe, expect, it } from "vitest";
import { rankRoundRobin } from "./tournament-round-robin";

const participants = ["p1", "p2", "p3", "p4"].map((id, index) => ({
  id,
  displayName: id.toUpperCase(),
  seed: index + 1,
}));

describe("shared tournament round-robin standings", () => {
  it("uses head-to-head before score difference for a two-player points tie", () => {
    const result = rankRoundRobin({
      participants,
      matches: [
        { participantAId: "p1", participantBId: "p2", scoreA: 1, scoreB: 0 },
        { participantAId: "p1", participantBId: "p3", scoreA: 0, scoreB: 1 },
        { participantAId: "p1", participantBId: "p4", scoreA: 1, scoreB: 0 },
        { participantAId: "p2", participantBId: "p3", scoreA: 1, scoreB: 0 },
        { participantAId: "p2", participantBId: "p4", scoreA: 3, scoreB: 0 },
      ],
      pointsWin: 3,
      pointsLoss: 0,
      topN: 2,
    });

    expect(result.standings.findIndex((row) => row.participantId === "p1"))
      .toBeLessThan(result.standings.findIndex((row) => row.participantId === "p2"));
    expect(result.qualifierIds).toEqual(["p1", "p2"]);
  });

  it("requires manual resolution for an unresolved tie at the qualification boundary", () => {
    const result = rankRoundRobin({
      participants,
      matches: [
        { participantAId: "p1", participantBId: "p2", scoreA: 2, scoreB: 0 },
        { participantAId: "p3", participantBId: "p4", scoreA: 2, scoreB: 0 },
      ],
      pointsWin: 3,
      pointsLoss: 0,
      topN: 1,
    });

    expect(result.canAdvance).toBe(false);
    expect(result.unresolvedParticipantIds.sort()).toEqual(["p1", "p3"]);
    expect(result.qualifierIds).toEqual([]);
  });
});
