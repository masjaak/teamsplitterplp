import { toCsv } from "./member-admin";

export type TournamentTeamExportMember = {
  displayName?: string | null;
  primaryRole?: string | null;
  rank?: string | null;
};

export type TournamentTeamExportRow = {
  name: string;
  seed?: number | null;
  readiness?: string | null;
  selection?: string | null;
  roster: readonly TournamentTeamExportMember[];
};

const EMPTY = "Belum diisi";

const cleanText = (value: unknown): string => (typeof value === "string" ? value.trim() : "");

function normalizedMemberCount(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.floor(value)) : 0;
}

export function tournamentTeamExportColumns(memberCount: number): string[] {
  const memberColumns = Array.from({ length: normalizedMemberCount(memberCount) }, (_, index) => {
    const position = index + 1;
    return [`Member ${position} Name`, `Member ${position} Role`, `Member ${position} Rank`];
  }).flat();

  return ["Team Name", "Seed", "Readiness", ...memberColumns, "Selection"];
}

export function buildTournamentTeamExportCsv(
  teams: readonly TournamentTeamExportRow[],
  teamSize: number,
): string {
  const maxRosterSize = Math.max(
    normalizedMemberCount(teamSize),
    ...teams.map((team) => team.roster.length),
    0,
  );
  const columns = tournamentTeamExportColumns(maxRosterSize);
  const rows = teams.map((team) => {
    const row: Record<string, unknown> = {
      "Team Name": cleanText(team.name) || EMPTY,
      Seed: typeof team.seed === "number" && Number.isFinite(team.seed) ? team.seed : "",
      Readiness:
        team.readiness === "complete"
          ? "Ready"
          : team.readiness === "incomplete"
            ? "Belum Lengkap"
            : cleanText(team.readiness) || EMPTY,
      Selection: cleanText(team.selection),
    };

    for (let index = 0; index < maxRosterSize; index++) {
      const member = team.roster[index];
      const position = index + 1;
      row[`Member ${position} Name`] = member ? cleanText(member.displayName) : "";
      row[`Member ${position} Role`] = member ? cleanText(member.primaryRole) || EMPTY : "";
      row[`Member ${position} Rank`] = member ? cleanText(member.rank) || EMPTY : "";
    }

    return row;
  });

  return toCsv(rows, columns);
}
