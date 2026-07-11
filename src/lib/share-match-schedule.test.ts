import { describe, expect, it } from "vitest";
import { buildMatchScheduleText } from "./share-match-schedule";

// State machine for the match-schedule share text:
//
//   Inputs:
//     roomTitle   — header
//     roomUrl     — footer link
//     matches     — bracket rows (subset shape: round, matchNumber,
//                   teamA/B/byeTeamName, teamA/BScore, status,
//                   winnerTeamName)
//     resolveCode — caller-provided team-name → short-code lookup
//                   (decouples the helper from branded-teams import)
//
//   Output:
//     WhatsApp-friendly text. Groups by round (Babak 1, Babak 2…).
//     For each match:
//       Upcoming/Active: 'Match N: CS vs RM'
//       Bye:             'Match N: BYE - Lord Sebelum Subuh'
//       Finished:        'Match N: CS 12 - 8 RM (CS menang)'
//     If no matches: emits a friendly 'Jadwal belum tersedia' line.
//     No trailing whitespace, no triple newlines.

type MatchRow = {
  round: number;
  matchNumber: number;
  teamAName?: string;
  teamBName?: string;
  byeTeamName?: string;
  teamAScore?: number;
  teamBScore?: number;
  winnerTeamName?: string;
  status: "Upcoming" | "Finished" | "Bye";
};

const codeMap: Record<string, string> = {
  "Cicilan Savage": "CS",
  "Ronda Midlane": "RM",
  "Bapak Turret": "BT",
  "Warkop Jungler": "WJ",
  "Satpam Lord": "SL",
  "Lord Sebelum Subuh": "LSS",
};

const resolveCode = (name?: string) => (name ? (codeMap[name] ?? name) : "");

describe("buildMatchScheduleText", () => {
  const roomTitle = "Mabar Sabtu Malam";
  const roomUrl = "https://tsplp.app/room/MABAR-001";

  it("renders the full template with one round of upcoming matches", () => {
    const matches: MatchRow[] = [
      {
        round: 1,
        matchNumber: 1,
        teamAName: "Cicilan Savage",
        teamBName: "Ronda Midlane",
        status: "Upcoming",
      },
      {
        round: 1,
        matchNumber: 2,
        teamAName: "Bapak Turret",
        teamBName: "Warkop Jungler",
        status: "Upcoming",
      },
    ];
    const text = buildMatchScheduleText({
      roomTitle,
      roomUrl,
      matches,
      resolveCode,
    });
    expect(text).toContain("🔥 JADWAL MATCH");
    expect(text).toContain("MABAR SABTU MALAM");
    expect(text).toContain("Babak 1");
    expect(text).toContain("Match 1: CS vs RM");
    expect(text).toContain("Match 2: BT vs WJ");
    expect(text).toContain("Cek roster:");
    expect(text).toContain(roomUrl);
  });

  it("groups matches by round and emits Babak headers in order", () => {
    const matches: MatchRow[] = [
      // Out of order on purpose.
      {
        round: 2,
        matchNumber: 1,
        teamAName: "Cicilan Savage",
        teamBName: "Bapak Turret",
        status: "Upcoming",
      },
      {
        round: 1,
        matchNumber: 2,
        teamAName: "Bapak Turret",
        teamBName: "Warkop Jungler",
        status: "Upcoming",
      },
      {
        round: 1,
        matchNumber: 1,
        teamAName: "Cicilan Savage",
        teamBName: "Ronda Midlane",
        status: "Upcoming",
      },
    ];
    const text = buildMatchScheduleText({
      roomTitle,
      roomUrl,
      matches,
      resolveCode,
    });
    const idx = (s: string) => text.indexOf(s);
    expect(idx("Babak 1")).toBeLessThan(idx("Babak 2"));
    // Within each round, matchNumber order is preserved.
    expect(idx("Match 1: CS vs RM")).toBeLessThan(idx("Match 2: BT vs WJ"));
  });

  it("renders bye matches with the BYE prefix and full team name", () => {
    const matches: MatchRow[] = [
      {
        round: 1,
        matchNumber: 3,
        byeTeamName: "Lord Sebelum Subuh",
        winnerTeamName: "Lord Sebelum Subuh",
        status: "Bye",
      },
    ];
    const text = buildMatchScheduleText({
      roomTitle,
      roomUrl,
      matches,
      resolveCode,
    });
    expect(text).toContain("Match 3: BYE - Lord Sebelum Subuh");
  });

  it("renders finished matches with score + winner code", () => {
    const matches: MatchRow[] = [
      {
        round: 1,
        matchNumber: 1,
        teamAName: "Cicilan Savage",
        teamBName: "Ronda Midlane",
        teamAScore: 12,
        teamBScore: 8,
        winnerTeamName: "Cicilan Savage",
        status: "Finished",
      },
    ];
    const text = buildMatchScheduleText({
      roomTitle,
      roomUrl,
      matches,
      resolveCode,
    });
    expect(text).toContain("Match 1: CS 12 - 8 RM (CS menang)");
  });

  it("empty matches list → friendly placeholder", () => {
    const text = buildMatchScheduleText({
      roomTitle,
      roomUrl,
      matches: [],
      resolveCode,
    });
    expect(text).toContain("🔥 JADWAL MATCH");
    expect(text).toContain("Jadwal belum tersedia");
    expect(text).toContain(roomUrl);
  });

  it("falls back to team-name when resolveCode returns empty", () => {
    // Defensive: unknown team names still render.
    const matches: MatchRow[] = [
      {
        round: 1,
        matchNumber: 1,
        teamAName: "Some Random Team",
        teamBName: "Another Team",
        status: "Upcoming",
      },
    ];
    const text = buildMatchScheduleText({
      roomTitle,
      roomUrl,
      matches,
      // Always returns empty → caller asks helper to use full names.
      resolveCode: () => "",
    });
    expect(text).toContain("Match 1: Some Random Team vs Another Team");
  });

  it("does not emit triple newlines", () => {
    const matches: MatchRow[] = [
      {
        round: 1,
        matchNumber: 1,
        teamAName: "Cicilan Savage",
        teamBName: "Ronda Midlane",
        status: "Upcoming",
      },
    ];
    const text = buildMatchScheduleText({
      roomTitle,
      roomUrl,
      matches,
      resolveCode,
    });
    expect(text).not.toContain("\n\n\n");
  });

  it("output ends without trailing whitespace", () => {
    const text = buildMatchScheduleText({
      roomTitle,
      roomUrl,
      matches: [],
      resolveCode,
    });
    expect(text).toBe(text.trimEnd());
  });

  it("is deterministic — same input → same output", () => {
    const matches: MatchRow[] = [
      {
        round: 1,
        matchNumber: 1,
        teamAName: "Cicilan Savage",
        teamBName: "Ronda Midlane",
        status: "Upcoming",
      },
    ];
    const a = buildMatchScheduleText({
      roomTitle,
      roomUrl,
      matches,
      resolveCode,
    });
    const b = buildMatchScheduleText({
      roomTitle,
      roomUrl,
      matches,
      resolveCode,
    });
    expect(a).toBe(b);
  });

  it("mixed upcoming + finished + bye in one round", () => {
    const matches: MatchRow[] = [
      {
        round: 1,
        matchNumber: 1,
        teamAName: "Cicilan Savage",
        teamBName: "Ronda Midlane",
        teamAScore: 12,
        teamBScore: 8,
        winnerTeamName: "Cicilan Savage",
        status: "Finished",
      },
      {
        round: 1,
        matchNumber: 2,
        teamAName: "Bapak Turret",
        teamBName: "Warkop Jungler",
        status: "Upcoming",
      },
      {
        round: 1,
        matchNumber: 3,
        byeTeamName: "Lord Sebelum Subuh",
        winnerTeamName: "Lord Sebelum Subuh",
        status: "Bye",
      },
    ];
    const text = buildMatchScheduleText({
      roomTitle,
      roomUrl,
      matches,
      resolveCode,
    });
    expect(text).toContain("Match 1: CS 12 - 8 RM (CS menang)");
    expect(text).toContain("Match 2: BT vs WJ");
    expect(text).toContain("Match 3: BYE - Lord Sebelum Subuh");
  });
});
