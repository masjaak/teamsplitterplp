// Pure derivation for the Player Card "Result Mode".
//
// Looks up the player's match in the bracket and produces a small
// view-model the share card can render directly. Does NOT touch
// Convex, the React tree, or any UI.
//
// See `player-match-result.test.ts` for the documented state machine
// and per-state invariants (priority, fallbacks, score perspective,
// MVP gating).

import { isExcludedFromActive } from "./player-status";

type MatchLike = {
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

export type PlayerMatchResult = {
  /** none = no team / Cadangan-style status / no match found.
   *  pending = match exists but not Finished.
   *  finished = match Finished; result populated. */
  status: "none" | "pending" | "finished";
  /** WIN / LOSE from the player's perspective. Null otherwise. */
  result: "WIN" | "LOSE" | null;
  /** Score from the player's perspective. Null when not finished. */
  scoreLabel: string | null;
  /** Always present when status !== 'none' (the player's team code). */
  teamCode: string | null;
  /** Opponent code; null when status === 'none'. */
  opponentCode: string | null;
  /** True iff status='finished' AND match.mvpPlayerId === playerId. */
  isMvp: boolean;
  /** Match's mvpPlayerId regardless of whether the current player
   *  is the MVP. Useful for the caller if it wants to tell. */
  mvpPlayerId?: string;
  /** Match id when found (any status, except bye). */
  matchId?: string;
};

export type DerivePlayerMatchResultOpts = {
  playerId: string;
  /** The team the player is currently assigned to (player.team_name). */
  playerTeamName: string;
  /** Player's operational status (Ready / Tentative / Cadangan / Batal /
   *  No-show). Excluded statuses always resolve to status='none'. */
  playerStatus: string;
  matches: MatchLike[];
  /** Maps a team's full name to its short code (e.g. RM, CS).
   *  Returning empty string falls back to the full name. */
  resolveCode: (name?: string) => string;
};

function code(resolve: (n?: string) => string, name?: string): string {
  if (!name) return "";
  const c = (resolve(name) || "").trim();
  return c || name;
}

function emptyResult(): PlayerMatchResult {
  return {
    status: "none",
    result: null,
    scoreLabel: null,
    teamCode: null,
    opponentCode: null,
    isMvp: false,
  };
}

export function derivePlayerMatchResult(
  opts: DerivePlayerMatchResultOpts,
): PlayerMatchResult {
  const team = (opts.playerTeamName ?? "").trim();
  // Players with no team OR in an excluded status (Batal / No-show)
  // never get a result card section.
  if (!team) return emptyResult();
  if (isExcludedFromActive(opts.playerStatus)) return emptyResult();

  // Find the first non-Bye match this team plays in. Caller may
  // sort matches by round desc beforehand if they want the latest;
  // otherwise array order wins.
  const m = opts.matches.find(
    (mm) =>
      mm.status !== "Bye" &&
      (mm.teamAName === team || mm.teamBName === team),
  );
  if (!m) return emptyResult();

  const isTeamA = m.teamAName === team;
  const myCode = code(opts.resolveCode, team);
  const opName = isTeamA ? m.teamBName : m.teamAName;
  const opCode = code(opts.resolveCode, opName);

  if (m.status !== "Finished") {
    return {
      status: "pending",
      result: null,
      scoreLabel: null,
      teamCode: myCode || null,
      opponentCode: opCode || null,
      isMvp: false,
      mvpPlayerId: m.mvpPlayerId,
      matchId: m._id,
    };
  }

  // Finished — derive WIN/LOSE from winnerTeamName.
  const winner = (m.winnerTeamName ?? "").trim();
  const result: "WIN" | "LOSE" | null = winner
    ? winner === team
      ? "WIN"
      : "LOSE"
    : null;

  const myScore = isTeamA ? m.teamAScore ?? 0 : m.teamBScore ?? 0;
  const opScore = isTeamA ? m.teamBScore ?? 0 : m.teamAScore ?? 0;

  return {
    status: "finished",
    result,
    scoreLabel: `${myCode} ${myScore} - ${opScore} ${opCode}`,
    teamCode: myCode || null,
    opponentCode: opCode || null,
    isMvp: !!m.mvpPlayerId && m.mvpPlayerId === opts.playerId,
    mvpPlayerId: m.mvpPlayerId,
    matchId: m._id,
  };
}
