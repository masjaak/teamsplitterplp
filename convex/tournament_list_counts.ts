import type { Doc } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { isMythicRank } from "./tournamentParticipationHelpers";

// Lists use registration snapshots and expose counts only, never member rows.
// Generation and promotion perform their own complete eligibility revalidation.
/** Squad events count squads, not players. Rejected/withdrawn squads take no slot. */
export async function squadCounts(ctx: QueryCtx, tournament: Doc<"tournaments">) {
  if (tournament.registrationPolicy !== "squad_v1") return {};
  const squads = await ctx.db
    .query("tournamentSquads")
    .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
    .collect();
  return {
    squadCapacity: tournament.squadCapacity,
    approvedSquads: squads.filter((squad) => squad.status === "approved").length,
    pendingSquads: squads.filter((squad) => squad.status === "pending").length,
  };
}

export async function tournamentListCounts(
  ctx: QueryCtx,
  tournament: Doc<"tournaments">,
  room: Doc<"rooms"> | null,
) {
  if (tournament.registrationPolicy === "squad_v1") return squadCounts(ctx, tournament);
  if (tournament.registrationPolicy !== "solo_v2" || !room) return {};
  const [main, waitlist] = await Promise.all([
    ctx.db
      .query("players")
      .withIndex("by_tournamentId_registrationState_queueOrder", (q) =>
        q.eq("tournamentId", tournament._id).eq("tournamentRegistrationState", "main"),
      )
      .take(257),
    ctx.db
      .query("players")
      .withIndex("by_tournamentId_registrationState_queueOrder", (q) =>
        q.eq("tournamentId", tournament._id).eq("tournamentRegistrationState", "waitlist"),
      )
      .take(4097),
  ]);
  const active = main.filter(
    (p) => p.isValid !== false && !["Batal", "No-show", "Cadangan"].includes(p.status ?? ""),
  );
  return {
    targetPlayers: room.maxPlayers,
    mainRegistrationCount: active.length,
    eligibleMainCount: active.filter(
      (p) =>
        p.mainRole?.trim() &&
        p.secondaryRole?.trim() &&
        p.rank?.trim() &&
        (!isMythicRank(p.rank) || (Number.isInteger(p.rankStars) && (p.rankStars ?? -1) >= 0)),
    ).length,
    waitlistCount:
      waitlist.length <= 4096 ? waitlist.filter((p) => p.isValid !== false).length : undefined,
    countsLimited: main.length > 256 || waitlist.length > 4096,
  };
}
