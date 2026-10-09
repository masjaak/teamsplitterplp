import type { BracketMatchRow } from "./brackets";

export function findOpponentTeamName(
  myTeamName: string,
  matches: BracketMatchRow[],
): string | null {
  for (const m of matches) {
    if (m.status === "Bye") continue;
    if (m.teamAName === myTeamName && m.teamBName) return m.teamBName;
    if (m.teamBName === myTeamName && m.teamAName) return m.teamAName;
  }
  return null;
}
