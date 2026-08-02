import { describe, expect, it } from "vitest";
import {
  classifyHistoryPageResponse,
  classifyHistoryResponse,
  mergeHistoryItems,
} from "./history-response";

const emptyHistory = {
  tournamentHistory: [],
  matchHistory: [],
  tournamentsParticipated: 0,
  tournamentsWon: 0,
  rsvpYesCount: 0,
  attendancePresentCount: 0,
  mostPlayedRole: null,
};

const tournament = {
  _id: "history-1",
  tournamentId: "tournament-1",
  roomCode: "ROOM1",
  tournamentName: "Season 4",
  seasonLabel: "S4",
  teamName: "Alpha",
  rosterSnapshot: ["Member PLP"],
  playerNameSnapshot: "Member PLP",
  mlbbNicknameSnapshot: "Nickname",
  achievementLabels: [],
  createdAt: 1,
};

const match = {
  _id: "match-history-1",
  tournamentId: "tournament-1",
  roomCode: "ROOM1",
  matchId: "match-1",
  teamName: "Alpha",
  opponentTeamName: "Bravo",
  roundLabel: "Final",
  scoreFor: 2,
  scoreAgainst: 1,
  result: "win",
};

describe("classifyHistoryResponse", () => {
  it("distinguishes loading, genuine empty, and ready responses", () => {
    expect(classifyHistoryResponse(undefined)).toEqual({ state: "loading" });
    expect(classifyHistoryResponse(emptyHistory).state).toBe("empty");
    expect(
      classifyHistoryResponse({ ...emptyHistory, tournamentHistory: [tournament] }).state,
    ).toBe("ready");
    expect(classifyHistoryResponse({ ...emptyHistory, matchHistory: [match] }).state).toBe("ready");
    expect(
      classifyHistoryResponse({
        ...emptyHistory,
        tournamentHistory: [tournament, { ...tournament, _id: "history-2" }],
        matchHistory: [match],
      }).state,
    ).toBe("ready");
  });

  it("accepts the known legacy metrics-only contract deterministically", () => {
    const legacy = {
      tournamentsParticipated: 3,
      tournamentsWon: 1,
      rsvpYesCount: 4,
      attendancePresentCount: 3,
      mostPlayedRole: "Roamer",
    };
    const result = classifyHistoryResponse(legacy);

    expect(result.state).toBe("legacy_ready");
    if (result.state === "legacy_ready") {
      expect(result.data.tournamentsParticipated).toBe(3);
      expect(result.data.tournamentHistory).toEqual([]);
      expect(result.data.matchHistory).toEqual([]);
    }
  });

  it.each([
    null,
    {},
    { ...emptyHistory, tournamentHistory: "wrong" },
    { ...emptyHistory, matchHistory: null },
    { ...emptyHistory, tournamentHistory: [{}] },
    { ...emptyHistory, matchHistory: [{}] },
    { history: [tournament] },
    { ...emptyHistory, matchHistory: undefined },
    { ...emptyHistory, tournamentHistory: undefined },
  ])("classifies malformed contracts instead of pretending they are empty", (value) => {
    expect(classifyHistoryResponse(value)).toEqual({ state: "malformed" });
  });

  it("rejects invalid optional record fields instead of silently dropping data", () => {
    expect(
      classifyHistoryResponse({
        ...emptyHistory,
        tournamentHistory: [{ ...tournament, role: 12 }],
      }),
    ).toEqual({ state: "malformed" });
    expect(
      classifyHistoryResponse({ ...emptyHistory, matchHistory: [{ ...match, matchDate: "soon" }] }),
    ).toEqual({ state: "malformed" });
  });
});

describe("paginated History response", () => {
  const tournamentItem = {
    key: "tournament:history-1",
    type: "tournament" as const,
    timestamp: 1,
    data: tournament,
  };

  it("distinguishes initial loading, genuine empty, ready, and complete", () => {
    expect(classifyHistoryPageResponse(undefined)).toEqual({ state: "initial_loading" });
    expect(classifyHistoryPageResponse({ items: [], nextCursor: null, hasMore: false }).state).toBe(
      "genuine_empty",
    );
    expect(
      classifyHistoryPageResponse({ items: [tournamentItem], nextCursor: "opaque", hasMore: true })
        .state,
    ).toBe("ready");
    expect(
      classifyHistoryPageResponse({ items: [tournamentItem], nextCursor: null, hasMore: false })
        .state,
    ).toBe("complete");
  });

  it.each([
    null,
    {},
    { items: [], nextCursor: "cursor", hasMore: false },
    { items: [], nextCursor: null, hasMore: true },
    { items: [{}], nextCursor: null, hasMore: false },
  ])("rejects malformed page contracts", (value) => {
    expect(classifyHistoryPageResponse(value)).toEqual({ state: "malformed" });
  });

  it("deduplicates retry results by stable key without dropping existing data", () => {
    const next = {
      ...tournamentItem,
      key: "tournament:history-2",
      data: { ...tournamentItem.data, _id: "history-2" },
    };
    expect(mergeHistoryItems([tournamentItem], [tournamentItem, next])).toEqual([
      tournamentItem,
      next,
    ]);
  });

  it("accepts canonical lifecycle rows and scheduled matches without fabricated scores", () => {
    const canonicalTournament = {
      ...tournamentItem,
      key: "tournament:tournament-1:profile:profile-1",
      data: {
        ...tournament,
        source: "canonical",
        participantMode: "individual",
        lifecycle: "upcoming",
        seed: 1,
      },
    };
    const scheduledMatch = {
      key: "match:match-1:profile:profile-1",
      type: "match" as const,
      timestamp: 2,
      data: {
        ...match,
        source: "canonical",
        result: "scheduled",
        matchStatus: "scheduled",
        scoreFor: undefined,
        scoreAgainst: undefined,
      },
    };
    expect(
      classifyHistoryPageResponse({
        items: [canonicalTournament, scheduledMatch],
        nextCursor: null,
        hasMore: false,
      }).state,
    ).toBe("complete");
  });

  it("isolates one malformed item while keeping valid History readable", () => {
    const result = classifyHistoryPageResponse({
      items: [tournamentItem, { key: "bad", type: "match", timestamp: 2, data: {} }],
      nextCursor: null,
      hasMore: false,
    });
    expect(result.state).toBe("complete");
    if ("data" in result) expect(result.data.items).toEqual([tournamentItem]);
  });
});
