// Pure presentational derivation for the read-only Bracket View
// nodes in the admin dashboard. Returns a flat object so JSX stays
// branch-free; the renderer just maps fields to elements.
//
// Status state machine (mirrors `BracketMatchRow.status`):
//   "Bye"        → kind=bye, no score, no winner check
//   "Upcoming"   → kind=upcoming, score=null, winnerSide=null
//   "Finished"   → kind=finished, score+winnerSide derived
//
// Defensive: missing fields fall through to safe defaults so the
// node never throws or renders garbage even for half-populated rows.

import type { BracketMatchRow } from "./brackets";
import type { Player } from "./players";
import type { TeamIdentity } from "./branded-teams";

export type MatchNodeKind = "bye" | "upcoming" | "finished";
export type MatchNodeSide = "A" | "B";

export type MatchNodeView = {
  matchId: string;
  matchNumber: number;
  round: number;
  label: string;
  isGrandFinalReset: boolean;
  resetStatusLabel: string | null;
  kind: MatchNodeKind;
  broadcast?: BracketMatchRow["broadcast"];
  teamAName: string;
  teamBName: string;
  teamAParticipantId?: string;
  teamBParticipantId?: string;
  teamAIdentity?: TeamIdentity;
  teamBIdentity?: TeamIdentity;
  avatarAUrl: string | null;
  avatarBUrl: string | null;
  /** Bye-team display name when kind === "bye". Empty otherwise. */
  byeTeamName: string;
  byeTeamIdentity?: TeamIdentity;
  byeAvatarUrl: string | null;
  /** "2 – 1" when finished, null otherwise. */
  scoreLabel: string | null;
  /** "A" / "B" / null. Bye matches return null (walkover, no winner check). */
  winnerSide: MatchNodeSide | null;
  /** Resolved MVP nickname when set + present in players. Null otherwise. */
  mvpNickname: string | null;
  /** Admin-set scheduled time label (e.g. "21:00"), or null. */
  matchTime: string | null;
  scheduleSource?: "manual" | "auto";
};

const EM_DASH = "–";

export function getMatchNodeView(match: BracketMatchRow, players: Player[]): MatchNodeView {
  const isGrandFinalReset = match.matchKey === "de-gf-reset";
  const teamAName = match.teamAName ?? "";
  const teamBName = match.teamBName ?? "";
  const byeTeamName = match.byeTeamName ?? "";
  const avatarFor = (name: string) =>
    players.find((player) => player.nickname === name || player.name === name)?.avatar_url ?? null;

  let kind: MatchNodeKind;
  if (match.status === "Bye") kind = "bye";
  else if (match.status === "Finished") kind = "finished";
  else kind = "upcoming";

  const resetStatusLabel = isGrandFinalReset
    ? match.tournamentMatchStatus === "not_required"
      ? "Tidak diperlukan"
      : match.tournamentMatchStatus === "scheduled"
        ? "Reset aktif"
        : match.tournamentMatchStatus === "finished"
          ? "Selesai"
          : "Menunggu GF1"
    : null;

  let scoreLabel: string | null = null;
  let winnerSide: MatchNodeSide | null = null;
  if (kind === "finished") {
    const a = match.teamAScore ?? 0;
    const b = match.teamBScore ?? 0;
    scoreLabel = `${a} ${EM_DASH} ${b}`;
    if (match.winnerTeamName) {
      if (match.winnerTeamName === teamAName) winnerSide = "A";
      else if (match.winnerTeamName === teamBName) winnerSide = "B";
    }
  }

  let mvpNickname: string | null = null;
  if (match.mvpPlayerId) {
    const player = players.find((p) => p.id === match.mvpPlayerId);
    mvpNickname = player ? player.nickname : null;
  }

  return {
    matchId: match._id,
    matchNumber: match.matchNumber,
    round: match.round,
    label: isGrandFinalReset ? "Grand Final Reset" : `Match ${match.matchNumber}`,
    isGrandFinalReset,
    resetStatusLabel,
    kind,
    teamAName,
    teamBName,
    teamAParticipantId: match.teamAParticipantId,
    teamBParticipantId: match.teamBParticipantId,
    teamAIdentity: match.teamAIdentity,
    teamBIdentity: match.teamBIdentity,
    avatarAUrl: avatarFor(teamAName),
    avatarBUrl: avatarFor(teamBName),
    byeTeamName,
    byeTeamIdentity: match.byeTeamIdentity,
    byeAvatarUrl: avatarFor(byeTeamName),
    scoreLabel,
    winnerSide,
    mvpNickname,
    matchTime: (match.matchTime ?? "").trim() || null,
    scheduleSource: match.scheduleSource,
    broadcast: match.broadcast,
  };
}
