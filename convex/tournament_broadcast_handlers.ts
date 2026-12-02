import { ConvexError, type ObjectType } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { requireAdminAnyCapability } from "./admin_auth";
import { canonicalActor, getTournament, writeAudit } from "./tournament_api_db";
import { setTournamentMatchBroadcastArgs } from "./tournament_match_args";

type SetTournamentMatchBroadcastArgs = ObjectType<typeof setTournamentMatchBroadcastArgs>;

export async function setTournamentMatchBroadcastHandler(
  ctx: MutationCtx,
  args: SetTournamentMatchBroadcastArgs,
) {
  const { session } = await requireAdminAnyCapability(ctx, args.adminToken, [
    "tournament_management",
    "bracket_match",
  ]);
  const match = await ctx.db.get(args.matchId);
  if (!match || match.tournamentId !== args.tournamentId)
    throw new ConvexError("Match tidak ditemukan.");
  const tournament = await getTournament(ctx, match.tournamentId);
  if (["completed", "archived"].includes(tournament.status))
    throw new ConvexError("Tournament selesai atau arsip tidak dapat diubah.");
  if (!["scheduled", "conditional"].includes(match.status))
    throw new ConvexError("Siaran hanya dapat diatur untuk match yang belum selesai.");
  if (match.scheduledAt === undefined)
    throw new ConvexError("Jadwalkan match sebelum memilih match siaran.");
  if (Boolean(match.isBroadcast) === args.isBroadcast) return { updated: false };
  const now = Date.now();
  // One broadcast per session: choosing a match moves the selection from its simultaneous sibling.
  const released: string[] = [];
  if (args.isBroadcast) {
    const stageMatches = await ctx.db
      .query("tournamentMatches")
      .withIndex("by_stageId", (q) => q.eq("stageId", match.stageId))
      .take(4097);
    for (const other of stageMatches) {
      if (other._id === match._id || !other.isBroadcast || other.scheduledAt !== match.scheduledAt)
        continue;
      await ctx.db.patch(other._id, { isBroadcast: undefined, updatedAt: now });
      released.push(String(other._id));
    }
  }
  await ctx.db.patch(match._id, { isBroadcast: args.isBroadcast || undefined, updatedAt: now });
  await writeAudit(ctx, {
    roomId: tournament.roomId,
    tournamentId: tournament._id,
    actor: await canonicalActor(ctx, session),
    action: "tournament.match_broadcast.update",
    after: JSON.stringify({
      matchId: String(match._id),
      isBroadcast: args.isBroadcast,
      released,
    }),
  });
  return { updated: true, released };
}
