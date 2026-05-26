// Pure validator for admin "Swap Team in Match" — fixes a wrong
// team placement on an Upcoming match BEFORE play starts.
//
// Conservative v1: only allows swapping a real (non-empty) team
// in an Upcoming match with no recorded score / winner / MVP.
// Refuses to break placeholder progression (e.g. swapping the
// "Pemenang Match X" slot in a downstream round) because that
// would orphan the upstream match's nextMatchId pointer.
//
// Pure — no DB. The Convex mutation calls this with the full
// matches array so the cross-match duplicate check works.
//
// See `swap_match_team_guard.test.ts` (10 specs) for the canonical
// contract.

import type { BracketMatchRow } from "../src/lib/brackets";

export type SwapCheck =
  | { allowed: true }
  | { allowed: false; reason: string };

export type CanSwapMatchTeamOpts = {
  match: BracketMatchRow;
  slot: "A" | "B";
  newTeamName: string;
  /** Every match in the room (used for duplicate-team detection). */
  allMatches: BracketMatchRow[];
};

export function canSwapMatchTeam(opts: CanSwapMatchTeamOpts): SwapCheck {
  const { match, slot, newTeamName, allMatches } = opts;
  const trimmedNew = newTeamName.trim();

  if (!trimmedNew) {
    return { allowed: false, reason: "Nama team baru tidak boleh kosong." };
  }
  if (match.status !== "Upcoming") {
    return {
      allowed: false,
      reason:
        "Hanya match Upcoming yang bisa di-swap. Match yang sudah selesai tidak boleh diubah.",
    };
  }
  if (
    match.teamAScore !== undefined ||
    match.teamBScore !== undefined ||
    match.winnerTeamName ||
    match.mvpPlayerId
  ) {
    return {
      allowed: false,
      reason:
        "Match ini sudah punya skor / winner / MVP tersimpan. Reset hasil dulu sebelum swap team.",
    };
  }

  const currentSlotValue = (
    slot === "A" ? match.teamAName : match.teamBName
  )?.trim();
  if (!currentSlotValue) {
    return {
      allowed: false,
      reason:
        "Slot ini masih placeholder (menunggu pemenang round sebelumnya). Tidak bisa di-swap manual; tunggu match upstream selesai.",
    };
  }
  if (currentSlotValue === trimmedNew) {
    return {
      allowed: false,
      reason: "Team baru sama dengan team saat ini. Tidak ada yang berubah.",
    };
  }

  const otherSlotValue = (
    slot === "A" ? match.teamBName : match.teamAName
  )?.trim();
  if (otherSlotValue === trimmedNew) {
    return {
      allowed: false,
      reason: "Akan jadi duplikat (team yang sama di slot A dan B).",
    };
  }

  // Reject if the new team is already active in another UPCOMING
  // match — moving them out of one slot orphans that match. Finished
  // matches don't lock a team out (they've already played).
  for (const other of allMatches) {
    if (other._id === match._id) continue;
    if (other.status !== "Upcoming") continue;
    if (
      (other.teamAName?.trim() ?? "") === trimmedNew ||
      (other.teamBName?.trim() ?? "") === trimmedNew
    ) {
      return {
        allowed: false,
        reason: `Team "${trimmedNew}" sudah dijadwalkan di Match ${other.matchNumber}. Reset / swap match itu dulu sebelum pindah ke sini.`,
      };
    }
  }

  return { allowed: true };
}
