// Frontend wrapper for Convex `brackets` module.
import { anyApi } from "convex/server";
import { getConvexClient } from "./convex";
import { adminMutation } from "./admin-auth";
import { getTournamentFormat, type TournamentFormat } from "./tournament-format";
import type { TeamIdentity } from "./branded-teams";

const api = anyApi;

export type BracketRow = {
  _id: string;
  roomCode: string;
  title: string;
  mode: string;
  status: "Draft" | "Active" | "Finished";
  championTeamName?: string;
  createdAt: number;
  updatedAt: number;
  /** Legacy mirror of tournamentFormat. Missing legacy rows default via getTournamentFormat(). */
  bracketMode?: string;
  /** Canonical tournament format. Missing legacy rows default through getTournamentFormat(). */
  tournamentFormat?: string;
  /** "random" | "manual" | "seeded" */
  creationMode?: string;
  /** Phase 8.1 — Tournament Builder. */
  teamCount?: number;
  slotCount?: number;
};

export type RoundRobinStandingRow = {
  teamName: string;
  played: number;
  win: number;
  loss: number;
  points: number;
  gameWin: number;
  gameLoss: number;
  scoreDiff: number;
  rank: number;
};

export type BracketMatchRow = {
  _id: string;
  bracketId: string;
  roomCode: string;
  /** Canonical tournament key; absent on legacy room bracket rows. */
  matchKey?: string;
  /** Raw canonical status for conditional tournament nodes such as GF reset. */
  tournamentMatchStatus?: string;
  broadcast?: "live" | "off_stream" | "unassigned";
  scheduleSource?: "manual" | "auto";
  round: number;
  matchNumber: number;
  teamAName?: string;
  teamBName?: string;
  teamAParticipantId?: string;
  teamBParticipantId?: string;
  teamAIdentity?: TeamIdentity;
  teamBIdentity?: TeamIdentity;
  teamAScore?: number;
  teamBScore?: number;
  winnerTeamName?: string;
  loserTeamName?: string;
  byeTeamName?: string;
  byeTeamIdentity?: TeamIdentity;
  /** Optional MVP. Resolved client-side via the room's player list. */
  mvpPlayerId?: string;
  status: "Upcoming" | "Finished" | "Bye";
  /**
   * Match ID this match's WINNER advances into. Drives the Bracket
   * Board connector geometry — pairs of matches sharing a
   * `nextMatchId` form the visual fork that joins under the
   * receiving match. Optional because the final-round match has no
   * downstream target.
   */
  nextMatchId?: string;
  /** "A" or "B" — which slot of `nextMatchId` the winner lands in. */
  nextSlot?: string;
  /** Phase 8 — "winner" | "loser" | "grand_final" (absent = single-elim). */
  bracketSection?: string;
  /** Double-elim: match the LOSER drops into. */
  loserNextMatchId?: string;
  loserNextSlot?: string;
  /** Phase 8.1 — R1 seat marked BYE (auto-advances opponent at start). */
  slotABye?: boolean;
  slotBBye?: boolean;
  /** Optional admin-set scheduled time label (e.g. "21:00"). */
  matchTime?: string;
  createdAt: number;
  updatedAt: number;
};

function client() {
  const c = getConvexClient();
  if (!c) throw new Error("Missing Convex environment variable: VITE_CONVEX_URL");
  return c;
}

export async function getBracketBoard(roomCode: string): Promise<{
  bracket: BracketRow | null;
  matches: BracketMatchRow[];
  standings: RoundRobinStandingRow[];
}> {
  return (await client().query(api.brackets.getBracketBoard, { roomCode })) as {
    bracket: BracketRow | null;
    matches: BracketMatchRow[];
    standings: RoundRobinStandingRow[];
  };
}

export async function createBracketFromGeneratedTeams(input: {
  roomCode: string;
  title: string;
  teamNames: string[];
  /** Legacy mirror of tournamentFormat. */
  bracketMode?: TournamentFormat;
  tournamentFormat?: TournamentFormat;
  /** "random" | "manual" — `teamNames` order IS the seeding for manual. */
  creationMode?: "random" | "manual";
  replaceExisting?: boolean;
}): Promise<{ bracketId: string }> {
  return (await adminMutation(api.brackets.createBracketFromGeneratedTeams, input)) as {
    bracketId: string;
  };
}

export async function resetBracket(roomCode: string): Promise<void> {
  await adminMutation(api.brackets.resetBracket, { roomCode });
}

// ---------------------------------------------------------------------------
// Tournament Builder (Phase 8.1)
// ---------------------------------------------------------------------------

export async function createTournamentStructure(input: {
  roomCode: string;
  title: string;
  teamCount: number;
  bracketMode?: Exclude<TournamentFormat, "round_robin">;
  tournamentFormat?: Exclude<TournamentFormat, "round_robin">;
  creationMode?: "random" | "manual" | "seeded";
  replaceExisting?: boolean;
}): Promise<{ bracketId: string; slotCount: number; byeCount: number }> {
  return (await adminMutation(api.brackets.createTournamentStructure, input)) as {
    bracketId: string;
    slotCount: number;
    byeCount: number;
  };
}

export async function assignTeamToSlot(input: {
  matchId: string;
  slot: "A" | "B";
  teamName?: string | null;
}): Promise<void> {
  await adminMutation(api.brackets.assignTeamToSlot, {
    matchId: input.matchId,
    slot: input.slot,
    teamName: input.teamName ?? undefined,
  });
}

export async function autoAssignTeams(input: {
  roomCode: string;
  teamNames: string[];
  mode?: "random" | "seeded";
}): Promise<{ assigned: number }> {
  return (await adminMutation(api.brackets.autoAssignTeams, input)) as { assigned: number };
}

export async function startTournament(roomCode: string): Promise<void> {
  await adminMutation(api.brackets.startTournament, { roomCode });
}

export async function updateMatchResult(input: {
  matchId: string;
  teamAScore: number;
  teamBScore: number;
  winnerTeamName: string;
}): Promise<void> {
  await adminMutation(api.brackets.updateMatchResult, input);
}

/** Admin: set (or clear with "") a match's scheduled time label. */
export async function setMatchTime(matchId: string, matchTime: string): Promise<void> {
  await adminMutation(api.brackets.setMatchTime, { matchId, matchTime });
}

/** Admin: bulk-set match schedule labels (auto-schedule). */
export async function setMatchTimesBulk(
  items: Array<{ matchId: string; matchTime: string }>,
): Promise<void> {
  await adminMutation(api.brackets.setMatchTimesBulk, { items });
}

export async function resetMatchResult(matchId: string): Promise<void> {
  await adminMutation(api.brackets.resetMatchResult, { matchId });
}

/**
 * Set or clear the MVP for a single bracket match. Pass `null` to
 * clear. Convex mutation validates that the chosen player belongs
 * to teamA or teamB of this match.
 */
export async function setMatchMvp(matchId: string, mvpPlayerId: string | null): Promise<void> {
  await adminMutation(api.brackets.setMatchMvp, {
    matchId,
    mvpPlayerId: mvpPlayerId ?? undefined,
  });
}

// ---------------------------------------------------------------------------
// Pure helpers (UI / WhatsApp output)
// ---------------------------------------------------------------------------

export function groupByRound(matches: BracketMatchRow[]): Map<number, BracketMatchRow[]> {
  const out = new Map<number, BracketMatchRow[]>();
  for (const m of matches) {
    const arr = out.get(m.round) ?? [];
    arr.push(m);
    out.set(m.round, arr);
  }
  for (const [, arr] of out) {
    arr.sort((a, b) => a.matchNumber - b.matchNumber);
  }
  return out;
}

export function roundLabel(roundNumber: number, totalRounds: number): string {
  // Last round is Final, second-to-last is Semifinal, third-to-last is
  // Quarterfinal, fourth-to-last is Play-In (the qualifying round in
  // a single-elimination bracket with byes — e.g. 10-team bracket).
  // Earlier rounds use generic "Round N" naming.
  const fromEnd = totalRounds - roundNumber;
  if (fromEnd === 0) return "Final";
  if (fromEnd === 1) return "Semifinal";
  if (fromEnd === 2) return "Quarterfinal";
  if (fromEnd === 3) return "Play-In";
  return `Round ${roundNumber}`;
}

/**
 * Build a WhatsApp-ready schedule summary of the current state of the
 * bracket. Includes round labels, pairings, and the champion if finished.
 */
export function formatBracketWhatsApp(
  roomTitle: string,
  bracket: BracketRow | null,
  matches: BracketMatchRow[],
  bracketUrl: string,
): string {
  const lines: string[] = [];
  lines.push(`BRACKET ${roomTitle.toUpperCase()}`);
  lines.push("");
  if (!bracket || matches.length === 0) {
    lines.push("Bracket belum dibuat.");
    return lines.join("\n");
  }
  const grouped = groupByRound(matches);
  const totalRounds = Math.max(...grouped.keys());
  const isRoundRobin = getTournamentFormat(bracket) === "round_robin";
  const sortedRounds = [...grouped.keys()].sort((a, b) => a - b);
  for (const r of sortedRounds) {
    lines.push(isRoundRobin ? `Round ${r}` : roundLabel(r, totalRounds));
    const list = grouped.get(r) ?? [];
    for (const m of list) {
      if (m.status === "Bye") {
        lines.push(`BYE: ${m.byeTeamName}`);
        continue;
      }
      if (m.status === "Finished" && m.winnerTeamName) {
        lines.push(
          `${m.teamAName} ${m.teamAScore ?? 0} - ${m.teamBScore ?? 0} ${m.teamBName}  →  ${m.winnerTeamName}`,
        );
      } else {
        lines.push(`Match ${m.matchNumber}: ${m.teamAName} vs ${m.teamBName}`);
      }
    }
    lines.push("");
  }
  if (bracket.status === "Finished" && bracket.championTeamName) {
    lines.push(`Juara: ${bracket.championTeamName}`);
    lines.push("");
  }
  lines.push(`Link bracket:`);
  lines.push(bracketUrl);
  return lines.join("\n");
}

/**
 * Admin Swap Team in Match — fix a wrong team placement on an
 * Upcoming match before play starts. Validation in
 * `convex/swap_match_team_guard.ts` (10 specs).
 */
export async function swapMatchTeam(opts: {
  matchId: string;
  slot: "A" | "B";
  newTeamName: string;
}): Promise<void> {
  await adminMutation(api.brackets.swapMatchTeam, opts);
}
