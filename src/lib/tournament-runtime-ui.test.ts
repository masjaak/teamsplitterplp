import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getMatchNodeView } from "./bracket-node-view";
import { tournamentMatchesToBracketRows } from "./tournament-bridge";

describe("tournament runtime UI contract", () => {
  it("carries selected broadcast state into the published bracket card", () => {
    const [row] = tournamentMatchesToBracketRows([{ _id: "m1", stageId: "s1", matchKey: "gA-m1", round: 1, matchNumber: 1, status: "scheduled", broadcast: "live" }], new Map());
    expect(row.broadcast).toBe("live");
    expect(getMatchNodeView(row, []).broadcast).toBe("live");
  });
  it("maps canonical nextMatchKey to the destination document id", () => {
    const rows = tournamentMatchesToBracketRows(
      [
        {
          _id: "source-id",
          stageId: "stage-id",
          matchKey: "se-m1",
          round: 1,
          matchNumber: 1,
          participantAId: "p1",
          participantBId: "p2",
          status: "finished",
          winnerParticipantId: "p1",
          nextMatchKey: "se-m3",
          nextSlot: "A",
        },
        {
          _id: "destination-id",
          stageId: "stage-id",
          matchKey: "se-m3",
          round: 2,
          matchNumber: 3,
          participantAId: "p1",
          status: "scheduled",
        },
      ],
      new Map([
        ["p1", "Player 1"],
        ["p2", "Player 2"],
      ]),
    );

    expect(rows[0].nextMatchId).toBe("destination-id");
    expect(rows[1].teamAName).toBe("Player 1");
  });

  it("keeps malformed participant references local instead of throwing", () => {
    expect(() =>
      tournamentMatchesToBracketRows(
        [
          {
            _id: "malformed",
            stageId: "stage-id",
            matchKey: "se-m1",
            round: 1,
            matchNumber: 1,
            participantAId: "missing",
            participantBId: "p2",
            status: "scheduled",
          },
        ],
        new Map([["p2", "Player 2"]]),
      ),
    ).not.toThrow();
  });

  it("keeps an unresolved future match upcoming and carries its canonical schedule", () => {
    const [row] = tournamentMatchesToBracketRows(
      [
        {
          _id: "later",
          stageId: "stage",
          matchKey: "se-m3",
          round: 2,
          matchNumber: 3,
          status: "scheduled",
          scheduledAt: Date.parse("2027-01-10T13:00:00Z"),
          scheduleSource: "manual",
        },
      ],
      new Map(),
    );
    expect(row.status).toBe("Upcoming");
    expect(row.matchTime).toBe("2027-01-10T13:00:00.000Z");
    expect(row.scheduleSource).toBe("manual");
  });

  it("renders the conditional Grand Final Reset as pending, not as a BYE", () => {
    const [row] = tournamentMatchesToBracketRows(
      [
        {
          _id: "reset-id",
          stageId: "stage-id",
          matchKey: "de-gf-reset",
          bracketSection: "grand_final",
          round: 2,
          matchNumber: 7,
          status: "conditional",
        },
      ],
      new Map(),
    );

    expect(row.status).toBe("Upcoming");
    expect(row.matchKey).toBe("de-gf-reset");
    expect(getMatchNodeView(row, [])).toMatchObject({
      label: "Grand Final Reset",
      resetStatusLabel: "Menunggu GF1",
    });
  });

  it("labels an Upper Champion Grand Final Reset as not required", () => {
    const [row] = tournamentMatchesToBracketRows(
      [
        {
          _id: "reset-id",
          stageId: "stage-id",
          matchKey: "de-gf-reset",
          bracketSection: "grand_final",
          round: 2,
          matchNumber: 7,
          participantAId: "upper",
          participantBId: "lower",
          status: "not_required",
        },
      ],
      new Map([
        ["upper", "Upper Champion"],
        ["lower", "Lower Champion"],
      ]),
    );

    expect(getMatchNodeView(row, [])).toMatchObject({
      resetStatusLabel: "Tidak diperlukan",
    });
  });

  it("keeps each canonical team logo attached to its own bracket entrant", () => {
    const rows = tournamentMatchesToBracketRows(
      [
        {
          _id: "match",
          stageId: "stage",
          matchKey: "m1",
          round: 1,
          matchNumber: 1,
          participantAId: "team-a",
          participantBId: "team-b",
          status: "scheduled",
        },
      ],
      new Map([
        ["team-a", "Similar Name"],
        ["team-b", "Similar Name"],
      ]),
      new Map([
        [
          "team-a",
          { key: "a", name: "Similar Name", code: "A", accent: "#111", logoSrc: "/a.png" },
        ],
        [
          "team-b",
          { key: "b", name: "Similar Name", code: "B", accent: "#222", logoSrc: "/b.png" },
        ],
      ]),
    );

    expect(rows[0].teamAIdentity?.logoSrc).toBe("/a.png");
    expect(rows[0].teamBIdentity?.logoSrc).toBe("/b.png");
    expect(rows[0].teamAParticipantId).toBe("team-a");
    expect(rows[0].teamBParticipantId).toBe("team-b");
  });

  it("subscribes the member room to the typed canonical bracket query", () => {
    const route = readFileSync("src/features/room/RoomRegistrationPage.tsx", "utf8");
    const bracketSection = readFileSync(
      "src/features/tournament-participation/TournamentMemberBracketSection.tsx",
      "utf8",
    );
    expect(route).toContain("api.tournaments.getPublishedBracketForRoom");
    expect(route).toContain("Bracket belum dipublikasikan oleh admin.");
    expect(bracketSection).toContain("tournamentMatchesToBracketRows");
  });

  it("shows the server-owned reason for disabled score controls", () => {
    const matches = readFileSync(
      "src/features/admin/tournaments/tabs/TournamentMatchesTab.tsx",
      "utf8",
    );
    expect(matches).toContain("match.scoreCapability.canEditScore");
    expect(matches).toContain("match.scoreCapability.reason");
    expect(matches).toContain("Mulai tournament terlebih dahulu untuk mengisi score.");
  });

  it("exposes direct correction controls for finished matches", () => {
    const matches = readFileSync(
      "src/features/admin/tournaments/tabs/TournamentMatchesTab.tsx",
      "utf8",
    );
    expect(matches).toContain("correctTournamentMatchResult");
    expect(matches).toContain("Edit Hasil");
    expect(matches).toContain("Simpan Perubahan");
    expect(matches).toContain("Batal");
    expect(matches).not.toContain("Match selesai hanya dapat diubah melalui koreksi hasil.");
  });
});
