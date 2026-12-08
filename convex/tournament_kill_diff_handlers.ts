import { ConvexError, type ObjectType } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { requireAdminAnyCapability } from "./admin_auth";
import { canonicalActor, getTournament, listStages, writeAudit } from "./tournament_api_db";
import { setMatchKillDiffArgs } from "./tournament_match_args";
import { assertStandingsNotConsumed } from "./tournament_match_handlers";

type SetMatchKillDiffArgs = ObjectType<typeof setMatchKillDiffArgs>;

/** Both empty clears the entry; otherwise both must be integers that cancel out (+8 / −8). */
export function validateKillDiffPair(
  killDiffA: number | null,
  killDiffB: number | null,
): { killDiffA: number; killDiffB: number } | null {
  if (killDiffA === null && killDiffB === null) return null;
  if (killDiffA === null || killDiffB === null) {
    throw new ConvexError("Kill Diff kedua tim harus diisi, atau kosongkan keduanya.");
  }
  if (!Number.isInteger(killDiffA) || !Number.isInteger(killDiffB)) {
    throw new ConvexError("Kill Diff harus bilangan bulat, misalnya +8 atau −8.");
  }
  if (killDiffA + killDiffB !== 0) {
    throw new ConvexError(
      `Kill Diff harus berlawanan: ${killDiffA} untuk tim A berarti ${-killDiffA} untuk tim B.`,
    );
  }
  return { killDiffA, killDiffB };
}

export async function setMatchKillDiffHandler(ctx: MutationCtx, args: SetMatchKillDiffArgs) {
  const { session } = await requireAdminAnyCapability(ctx, args.adminToken, [
    "tournament_management",
    "bracket_match",
  ]);
  const next = validateKillDiffPair(args.killDiffA, args.killDiffB);
  const match = await ctx.db.get(args.matchId);
  if (!match) throw new ConvexError("Match tidak ditemukan.");
  const tournament = await getTournament(ctx, match.tournamentId);
  const stage = await ctx.db.get(match.stageId);
  if (!stage || stage.tournamentId !== tournament._id || stage.type !== "round_robin") {
    throw new ConvexError("Kill Diff hanya dicatat untuk match Group Stage / Round Robin.");
  }
  if (match.status !== "finished") {
    throw new ConvexError("Simpan skor resmi match terlebih dahulu sebelum mengisi Kill Diff.");
  }
  if (tournament.status !== "ongoing" || !["active", "completed"].includes(stage.status)) {
    throw new ConvexError("Kill Diff hanya dapat diubah saat tournament berjalan.");
  }
  const resultRevision = match.resultRevision ?? 0;
  if (args.expectedResultRevision !== resultRevision) {
    throw new ConvexError("Hasil match berubah. Muat ulang sebelum menyimpan Kill Diff.");
  }
  const previous =
    match.killDiffA === undefined || match.killDiffB === undefined
      ? null
      : { killDiffA: match.killDiffA, killDiffB: match.killDiffB };
  if (JSON.stringify(previous) === JSON.stringify(next)) {
    return { updated: false, resultRevision };
  }
  const reason = args.reason?.trim() ?? "";
  if (previous && !reason) {
    throw new ConvexError("Alasan koreksi wajib diisi untuk mengubah Kill Diff yang tersimpan.");
  }
  if (reason.length > 240) throw new ConvexError("Alasan koreksi maksimal 240 karakter.");
  await assertStandingsNotConsumed(ctx, await listStages(ctx, tournament._id), stage);

  const now = Date.now();
  await ctx.db.patch(match._id, {
    killDiffA: next?.killDiffA,
    killDiffB: next?.killDiffB,
    resultRevision: resultRevision + 1,
    updatedAt: now,
  });
  await writeAudit(ctx, {
    roomId: tournament.roomId,
    tournamentId: tournament._id,
    actor: await canonicalActor(ctx, session),
    action: "tournament.match.kill_diff",
    before: JSON.stringify({ matchId: String(match._id), matchKey: match.matchKey, ...previous }),
    after: JSON.stringify({
      matchId: String(match._id),
      matchKey: match.matchKey,
      killDiffA: next?.killDiffA ?? null,
      killDiffB: next?.killDiffB ?? null,
      ...(reason ? { reason } : {}),
    }),
  });
  return { updated: true, resultRevision: resultRevision + 1 };
}
