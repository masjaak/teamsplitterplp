import { describe, expect, it } from "vitest";
import { summarizeLatestActivity } from "./latestActivity";

const page = (items: unknown[]) => ({ items, nextCursor: null, hasMore: false });
const match = (data: Record<string, unknown>) => ({
  key: "m1",
  type: "match",
  timestamp: 1,
  data: {
    _id: "m1",
    tournamentId: "t",
    roomCode: "R",
    matchId: "x",
    teamName: "A",
    opponentTeamName: "B",
    roundLabel: "Round 2",
    result: "loss",
    ...data,
  },
});

// State table (Pen TQbmM "Aktivitas Kamu"):
//   query undefined          → loading
//   valid page, 0 items      → empty
//   malformed payload        → error   (never shown as "empty")
//   latest = match w/ score  → "Match terakhir · <round> · <for>–<against>"
//   latest = match no score  → "Match terakhir · <round> · vs <opponent>"
//   latest = tournament      → "Turnamen terakhir · <tournamentName>"
describe("summarizeLatestActivity", () => {
  it("loading while the query is pending", () => {
    expect(summarizeLatestActivity(undefined)).toEqual({ state: "loading" });
  });

  it("empty for a genuine empty history", () => {
    expect(summarizeLatestActivity(page([]))).toEqual({ state: "empty" });
  });

  it("error for a malformed payload instead of pretending it is empty", () => {
    expect(summarizeLatestActivity({ nope: true })).toEqual({ state: "error" });
  });

  it("match with a score", () => {
    expect(summarizeLatestActivity(page([match({ scoreFor: 0, scoreAgainst: 1 })]))).toEqual({
      state: "ready",
      line: "Match terakhir · Round 2 · 0–1",
    });
  });

  it("match without a score names the opponent", () => {
    expect(summarizeLatestActivity(page([match({ result: "scheduled" })]))).toEqual({
      state: "ready",
      line: "Match terakhir · Round 2 · vs B",
    });
  });

  it("tournament entry", () => {
    const item = {
      key: "t1",
      type: "tournament",
      timestamp: 1,
      data: {
        _id: "t1",
        tournamentId: "t",
        roomCode: "R",
        tournamentName: "PLP Season 3",
        seasonLabel: "S3",
        teamName: "A",
        rosterSnapshot: [],
        playerNameSnapshot: "p",
        mlbbNicknameSnapshot: "n",
        achievementLabels: [],
        createdAt: 1,
      },
    };
    expect(summarizeLatestActivity(page([item]))).toEqual({
      state: "ready",
      line: "Turnamen terakhir · PLP Season 3",
    });
  });
});
