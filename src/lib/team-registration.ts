import { type Player, type Rank, RANKS, rankWeight } from "./players";

export type TeamStatus = "FULL" | "PARTIAL";

export interface RegisteredTeam {
  teamName: string;
  captain: Player | null;
  mains: Player[]; // status Ready, registered (incl. captain)
  reserves: Player[]; // status Cadangan, registered
  averageRankLabel: string;
  averageRankWeight: number;
  status: TeamStatus;
  registeredAt: string; // earliest created_at among members
}

/** Average rank (across mains + reserves) mapped back to the nearest ladder label. */
function averageRank(players: Player[]): { label: string; weight: number } {
  if (players.length === 0) return { label: "—", weight: 0 };
  const avg = players.reduce((s, p) => s + rankWeight(p.rank), 0) / players.length;
  const idx = Math.max(0, Math.min(RANKS.length - 1, Math.round(avg)));
  return { label: RANKS[idx] as Rank, weight: avg };
}

/**
 * Groups a room's players into registered squads. Solo players (no
 * registeredTeamName) are ignored here. Reserves are identified by the
 * existing "Cadangan" status — no second reserve system.
 */
export function groupRegisteredTeams(players: Player[]): RegisteredTeam[] {
  const byTeam = new Map<string, Player[]>();
  for (const p of players) {
    const team = (p.registered_team_name ?? "").trim();
    if (!team) continue;
    const arr = byTeam.get(team) ?? [];
    arr.push(p);
    byTeam.set(team, arr);
  }

  const teams: RegisteredTeam[] = [];
  for (const [teamName, members] of byTeam) {
    const mains = members.filter((m) => m.status !== "Cadangan");
    const reserves = members.filter((m) => m.status === "Cadangan");
    const captain = members.find((m) => m.is_captain) ?? null;
    const { label, weight } = averageRank(members);
    const registeredAt = members
      .map((m) => m.created_at)
      .sort()[0] ?? new Date().toISOString();
    teams.push({
      teamName,
      captain,
      mains,
      reserves,
      averageRankLabel: label,
      averageRankWeight: weight,
      status: mains.length >= 5 ? "FULL" : "PARTIAL",
      registeredAt,
    });
  }

  // Strongest squads first, then alphabetical.
  return teams.sort(
    (a, b) => b.mains.length - a.mains.length || a.teamName.localeCompare(b.teamName),
  );
}

export interface RoomComposition {
  registeredTeams: number;
  soloPlayers: number;
  reservePlayers: number;
}

/** Room-level counts for the admin stats cards. */
export function roomComposition(players: Player[]): RoomComposition {
  const valid = players.filter((p) => p.is_valid);
  const teamNames = new Set<string>();
  let solo = 0;
  let reserves = 0;
  for (const p of valid) {
    const team = (p.registered_team_name ?? "").trim();
    if (team) teamNames.add(team);
    else solo++;
    if (p.status === "Cadangan") reserves++;
  }
  return { registeredTeams: teamNames.size, soloPlayers: solo, reservePlayers: reserves };
}
