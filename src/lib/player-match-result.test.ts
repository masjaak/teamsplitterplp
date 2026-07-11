import { describe, expect, it } from "vitest";
import {
  derivePlayerMatchResult,
  type PlayerMatchResult,
} from "./player-match-result";

// State machine for the Player Card result mode:
//
//   States:
//     'none'      — player isn't in any active match (no team, Cadangan,
//                   Batal, No-show, or no scheduled match for the team)
//     'pending'   — a match exists for the player's team but hasn't
//                   finished yet
//     'finished'  — match.status === 'Finished'; result is WIN | LOSE
//                   from the player's perspective
//
//   Score label perspective (when status === 'finished'):
//     player on teamA → '<teamACode> <teamAScore> - <teamBScore> <teamBCode>'
//     player on teamB → '<teamBCode> <teamBScore> - <teamAScore> <teamACode>'
//
//   MVP:
//     isMvp = (status === 'finished') && (match.mvpPlayerId === playerId)

type MatchRow = {
  _id: string;
  status: "Upcoming" | "Finished" | "Bye";
  teamAName?: string;
  teamBName?: string;
  teamAScore?: number;
  teamBScore?: number;
  winnerTeamName?: string;
  byeTeamName?: string;
  mvpPlayerId?: string;
};

const codes: Record<string, string> = {
  "Ronda Midlane": "RM",
  "Satpam Lord": "SL",
  "Lord Sebelum Subuh": "LSS",
  "Panik Recall": "PR",
  "Cicilan Savage": "CS",
};
const resolveCode = (name?: string) =>
  name ? codes[name] ?? name : "";

describe("derivePlayerMatchResult — state machine", () => {
  const baseInput = {
    playerId: "p_alice",
    playerTeamName: "Ronda Midlane",
    playerStatus: "Ready",
    resolveCode,
  };

  it("status='none' when player has no team", () => {
    const out = derivePlayerMatchResult({
      ...baseInput,
      playerTeamName: "",
      matches: [],
    });
    expect(out.status).toBe("none");
    expect(out.result).toBeNull();
    expect(out.isMvp).toBe(false);
  });

  it("status='none' when no match references the player's team", () => {
    const matches: MatchRow[] = [
      {
        _id: "m1",
        status: "Upcoming",
        teamAName: "Cicilan Savage",
        teamBName: "Satpam Lord",
      },
    ];
    const out = derivePlayerMatchResult({ ...baseInput, matches });
    expect(out.status).toBe("none");
  });

  it("status='none' when player is in an excluded status (Batal)", () => {
    const matches: MatchRow[] = [
      {
        _id: "m1",
        status: "Finished",
        teamAName: "Ronda Midlane",
        teamBName: "Satpam Lord",
        teamAScore: 2,
        teamBScore: 1,
        winnerTeamName: "Ronda Midlane",
      },
    ];
    const out = derivePlayerMatchResult({
      ...baseInput,
      playerStatus: "Batal",
      matches,
    });
    expect(out.status).toBe("none");
    expect(out.result).toBeNull();
  });

  it("status='none' when player is No-show", () => {
    const matches: MatchRow[] = [
      {
        _id: "m1",
        status: "Finished",
        teamAName: "Ronda Midlane",
        teamBName: "Satpam Lord",
        teamAScore: 2,
        teamBScore: 1,
        winnerTeamName: "Ronda Midlane",
      },
    ];
    const out = derivePlayerMatchResult({
      ...baseInput,
      playerStatus: "No-show",
      matches,
    });
    expect(out.status).toBe("none");
  });

  it("status='pending' when match exists but Upcoming", () => {
    const matches: MatchRow[] = [
      {
        _id: "m1",
        status: "Upcoming",
        teamAName: "Ronda Midlane",
        teamBName: "Satpam Lord",
      },
    ];
    const out = derivePlayerMatchResult({ ...baseInput, matches });
    expect(out.status).toBe("pending");
    expect(out.result).toBeNull();
    expect(out.isMvp).toBe(false);
    expect(out.opponentCode).toBe("SL");
    expect(out.matchId).toBe("m1");
  });

  it("Bye matches are skipped (treated as 'no match')", () => {
    const matches: MatchRow[] = [
      {
        _id: "m1",
        status: "Bye",
        byeTeamName: "Ronda Midlane",
      },
    ];
    const out = derivePlayerMatchResult({ ...baseInput, matches });
    expect(out.status).toBe("none");
  });

  it("status='finished' + WIN when player team won (player on teamA)", () => {
    const matches: MatchRow[] = [
      {
        _id: "m1",
        status: "Finished",
        teamAName: "Ronda Midlane",
        teamBName: "Satpam Lord",
        teamAScore: 2,
        teamBScore: 1,
        winnerTeamName: "Ronda Midlane",
      },
    ];
    const out = derivePlayerMatchResult({ ...baseInput, matches });
    expect(out.status).toBe("finished");
    expect(out.result).toBe("WIN");
    expect(out.scoreLabel).toBe("RM 2 - 1 SL");
    expect(out.teamCode).toBe("RM");
    expect(out.opponentCode).toBe("SL");
  });

  it("status='finished' + LOSE when player team lost (player on teamA)", () => {
    const matches: MatchRow[] = [
      {
        _id: "m1",
        status: "Finished",
        teamAName: "Ronda Midlane",
        teamBName: "Satpam Lord",
        teamAScore: 1,
        teamBScore: 2,
        winnerTeamName: "Satpam Lord",
      },
    ];
    const out = derivePlayerMatchResult({ ...baseInput, matches });
    expect(out.status).toBe("finished");
    expect(out.result).toBe("LOSE");
    expect(out.scoreLabel).toBe("RM 1 - 2 SL");
  });

  it("score label respects teamB perspective: '<myCode> myScore - opScore <opCode>'", () => {
    const matches: MatchRow[] = [
      {
        _id: "m1",
        status: "Finished",
        teamAName: "Lord Sebelum Subuh",
        teamBName: "Panik Recall",
        teamAScore: 1,
        teamBScore: 2,
        winnerTeamName: "Panik Recall",
      },
    ];
    const out = derivePlayerMatchResult({
      ...baseInput,
      playerTeamName: "Panik Recall",
      matches,
    });
    expect(out.status).toBe("finished");
    expect(out.result).toBe("WIN");
    // From PR perspective: PR (their score 2) - 1 (LSS score) LSS
    expect(out.scoreLabel).toBe("PR 2 - 1 LSS");
    expect(out.teamCode).toBe("PR");
    expect(out.opponentCode).toBe("LSS");
  });

  it("isMvp=true when match.mvpPlayerId matches playerId", () => {
    const matches: MatchRow[] = [
      {
        _id: "m1",
        status: "Finished",
        teamAName: "Ronda Midlane",
        teamBName: "Satpam Lord",
        teamAScore: 2,
        teamBScore: 1,
        winnerTeamName: "Ronda Midlane",
        mvpPlayerId: "p_alice",
      },
    ];
    const out = derivePlayerMatchResult({ ...baseInput, matches });
    expect(out.isMvp).toBe(true);
    expect(out.mvpPlayerId).toBe("p_alice");
  });

  it("isMvp=false when match.mvpPlayerId is someone else", () => {
    const matches: MatchRow[] = [
      {
        _id: "m1",
        status: "Finished",
        teamAName: "Ronda Midlane",
        teamBName: "Satpam Lord",
        teamAScore: 2,
        teamBScore: 1,
        winnerTeamName: "Ronda Midlane",
        mvpPlayerId: "p_bob",
      },
    ];
    const out = derivePlayerMatchResult({ ...baseInput, matches });
    expect(out.isMvp).toBe(false);
    // mvpPlayerId returned but isMvp gates the badge.
    expect(out.mvpPlayerId).toBe("p_bob");
  });

  it("isMvp=false when match.mvpPlayerId is missing", () => {
    const matches: MatchRow[] = [
      {
        _id: "m1",
        status: "Finished",
        teamAName: "Ronda Midlane",
        teamBName: "Satpam Lord",
        teamAScore: 2,
        teamBScore: 1,
        winnerTeamName: "Ronda Midlane",
      },
    ];
    const out = derivePlayerMatchResult({ ...baseInput, matches });
    expect(out.isMvp).toBe(false);
    expect(out.mvpPlayerId).toBeUndefined();
  });

  it("uses the FIRST non-bye match where the player's team plays (regression: rounds)", () => {
    // If the player's team appears in match 1 (round 1) and match 2
    // (round 2) we use the latest finished one. For this MVP build
    // we just take the first match found in array order — caller
    // should sort by round desc if they want the latest. Document
    // the contract via this spec.
    const matches: MatchRow[] = [
      {
        _id: "m_round1",
        status: "Finished",
        teamAName: "Ronda Midlane",
        teamBName: "Satpam Lord",
        teamAScore: 2,
        teamBScore: 1,
        winnerTeamName: "Ronda Midlane",
      },
      {
        _id: "m_round2",
        status: "Upcoming",
        teamAName: "Ronda Midlane",
        teamBName: "Cicilan Savage",
      },
    ];
    const out = derivePlayerMatchResult({ ...baseInput, matches });
    expect(out.matchId).toBe("m_round1");
  });

  it("output is deterministic for same input", () => {
    const matches: MatchRow[] = [
      {
        _id: "m1",
        status: "Finished",
        teamAName: "Ronda Midlane",
        teamBName: "Satpam Lord",
        teamAScore: 2,
        teamBScore: 1,
        winnerTeamName: "Ronda Midlane",
      },
    ];
    const a = derivePlayerMatchResult({ ...baseInput, matches });
    const b = derivePlayerMatchResult({ ...baseInput, matches });
    expect(a).toEqual(b);
  });
});

describe("PlayerMatchResult shape", () => {
  it("type contract has the right kinds and never crashes on minimal inputs", () => {
    const out: PlayerMatchResult = derivePlayerMatchResult({
      playerId: "x",
      playerTeamName: "",
      playerStatus: "Ready",
      matches: [],
      resolveCode: () => "",
    });
    expect(out.status).toBe("none");
    expect(out.result).toBeNull();
    expect(out.isMvp).toBe(false);
  });
});
