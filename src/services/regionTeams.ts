// Lightweight, self-contained team + bracket generation for the analytics
// layer. Snapshot members are names only (no roles/ranks), so "balanced"
// means evenly-sized teams. This does NOT touch the room/player workflow.

export interface RegionTeam {
  name: string;
  members: string[];
}

export interface BracketMatch {
  round: number;
  teamA: string;
  teamB: string | null; // null = bye
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Splits members into balanced teams of `teamSize` (last team may be smaller). */
export function generateTeams(members: string[], teamSize = 5): RegionTeam[] {
  if (members.length === 0 || teamSize < 1) return [];
  const pool = shuffle(members);
  const teamCount = Math.max(1, Math.ceil(pool.length / teamSize));
  const teams: RegionTeam[] = Array.from({ length: teamCount }, (_, i) => ({
    name: `Team ${i + 1}`,
    members: [],
  }));
  // Round-robin deal so sizes stay balanced.
  pool.forEach((m, i) => teams[i % teamCount].members.push(m));
  return teams;
}

/** Builds a single-elimination round-1 pairing (with byes if odd). */
export function generateBracket(teams: RegionTeam[]): BracketMatch[] {
  const names = teams.map((t) => t.name);
  const matches: BracketMatch[] = [];
  for (let i = 0; i < names.length; i += 2) {
    matches.push({ round: 1, teamA: names[i], teamB: names[i + 1] ?? null });
  }
  return matches;
}

export function teamsToText(province: string, teams: RegionTeam[]): string {
  const lines = [`Teams — ${province}`, ""];
  for (const t of teams) {
    lines.push(`${t.name} (${t.members.length})`);
    t.members.forEach((m, i) => lines.push(`  ${i + 1}. ${m}`));
    lines.push("");
  }
  return lines.join("\n").trim();
}
