// Pure validator for the admin Pindah Team flow — move a player to
// a different team without regenerating the bracket. Same return
// shape as the rest of the active_team_guard family.
//
// Pure / no DB. The Convex mutation queries data and passes:
//   - targetTeamActiveCount: live count of OTHER active players on
//     the target team (excludes the moving player by id).
//   - targetTeamHasFinishedMatch: precomputed by walking
//     bracketMatches for any match.status === "Finished" whose
//     teamAName or teamBName matches the target.
//
// See `move_player_guard.test.ts` (9 specs) for the canonical
// contract.

const ACTIVE_ELIGIBLE_STATUSES = new Set<string>([
  "Ready",
  "Tentative",
  "Cadangan",
]);

export type MoveCheck =
  | { allowed: true }
  | { allowed: false; reason: string };

type PlayerLike = {
  isValid: boolean;
  teamName?: string;
  status: string;
};

export type CanMovePlayerOpts = {
  player: PlayerLike;
  targetTeamName: string;
  targetTeamActiveCount: number;
  targetTeamHasFinishedMatch: boolean;
  /** Default 5; expose for future 3v3 / custom modes. */
  max?: number;
};

export function canMovePlayer(opts: CanMovePlayerOpts): MoveCheck {
  const max = opts.max ?? 5;
  const target = opts.targetTeamName.trim();

  if (!target) {
    return { allowed: false, reason: "Nama team tujuan tidak boleh kosong." };
  }
  if (!opts.player.isValid) {
    return { allowed: false, reason: "Player ini sudah ditandai invalid." };
  }
  if (!ACTIVE_ELIGIBLE_STATUSES.has(opts.player.status)) {
    return {
      allowed: false,
      reason:
        "Player ini Batal/No-show. Gunakan flow Restore (ubah status) lebih dulu sebelum Pindah Team.",
    };
  }
  if ((opts.player.teamName ?? "").trim() === target) {
    return {
      allowed: false,
      reason: "Player sudah ada di team tujuan. Tidak ada yang dipindah.",
    };
  }
  if (opts.targetTeamActiveCount >= max) {
    return {
      allowed: false,
      reason: `Team tujuan sudah penuh (${max}/${max}). Pilih team lain atau tandai 1 player aktif sebagai Batal/No-show dulu.`,
    };
  }
  if (opts.targetTeamHasFinishedMatch) {
    return {
      allowed: false,
      reason:
        "Match team tujuan sudah selesai. Pindah ke team yang match-nya belum selesai.",
    };
  }
  return { allowed: true };
}
