import { describe, expect, it } from "vitest";
import {
  buildTournamentTeamExportCsv,
  tournamentTeamExportColumns,
  type TournamentTeamExportRow,
} from "./tournament-participant-export";

const member = (index: number, overrides: Record<string, unknown> = {}) => ({
  displayName: `Player ${index}`,
  primaryRole: ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner"][index - 1],
  rank: "Mythical Glory",
  ...overrides,
});

const team = (name: string, overrides: Partial<TournamentTeamExportRow> = {}) => ({
  name,
  seed: 1,
  readiness: "complete" as const,
  selection: "selected",
  roster: [1, 2, 3, 4, 5].map((index) => member(index)),
  ...overrides,
});

describe("tournament team participant export", () => {
  it("emits five roster members with name, role, and rank columns", () => {
    const csv = buildTournamentTeamExportCsv([team("Team A")], 5);

    expect(tournamentTeamExportColumns(5)).toEqual([
      "Team Name",
      "Seed",
      "Readiness",
      "Member 1 Name",
      "Member 1 Role",
      "Member 1 Rank",
      "Member 2 Name",
      "Member 2 Role",
      "Member 2 Rank",
      "Member 3 Name",
      "Member 3 Role",
      "Member 3 Rank",
      "Member 4 Name",
      "Member 4 Role",
      "Member 4 Rank",
      "Member 5 Name",
      "Member 5 Role",
      "Member 5 Rank",
      "Selection",
    ]);
    expect(csv).toContain('"Player 1","Roamer","Mythical Glory"');
    expect(csv).toContain('"Player 5","Explaner","Mythical Glory"');
  });

  it("keeps member data associated with the correct team", () => {
    const csv = buildTournamentTeamExportCsv(
      [
        team("Team A", { roster: [member(1, { rank: "Mythic" })] }),
        team("Team B", {
          seed: 2,
          roster: [member(1, { displayName: "Player B", primaryRole: "Jungler" })],
        }),
      ],
      1,
    );
    const rows = csv.split("\r\n");

    expect(rows[1]).toContain('"Team A"');
    expect(rows[1]).toContain('"Player 1","Roamer","Mythic"');
    expect(rows[1]).not.toContain("Player B");
    expect(rows[2]).toContain('"Team B"');
    expect(rows[2]).toContain('"Player B","Jungler","Mythical Glory"');
    expect(rows[2]).not.toContain("Player 1");
  });

  it("uses safe empty labels for missing role and rank", () => {
    const csv = buildTournamentTeamExportCsv(
      [
        team("Future Room, Équipe O'Neil", {
          roster: [member(1, { primaryRole: "", rank: null })],
        }),
      ],
      1,
    );

    expect(csv).toContain('"Future Room, Équipe O\'Neil"');
    expect(csv).toContain('"Player 1","Belum diisi","Belum diisi"');
    expect(csv).not.toContain("undefined");
    expect(csv).not.toContain("null");
  });

  it("keeps configured columns for an incomplete roster", () => {
    const csv = buildTournamentTeamExportCsv(
      [team("Incomplete", { readiness: "incomplete", roster: [member(1), member(2), member(3)] })],
      5,
    );
    const header = csv.split("\r\n")[0];
    const row = csv.split("\r\n")[1];

    expect(header).toContain('"Member 5 Name"');
    expect(row).toContain('"Player 3"');
    expect(row).toContain('"Belum Lengkap"');
    expect(row.endsWith(',"","","","selected"')).toBe(true);
  });

  it("generates only the configured dynamic member slots", () => {
    const columns = tournamentTeamExportColumns(3);
    const csv = buildTournamentTeamExportCsv(
      [team("Small Room", { roster: [member(1), member(2), member(3)] })],
      3,
    );

    expect(columns).toContain("Member 3 Rank");
    expect(columns).not.toContain("Member 4 Name");
    expect(csv).not.toContain("Member 4");
  });
});
