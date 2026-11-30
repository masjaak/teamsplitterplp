import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { notifyMemberProfile } from "./notificationModel";

/** Profiles taking part in an event: selected players, published team rosters and approved squads. */
async function participantProfileIds(ctx: MutationCtx, tournamentId: Id<"tournaments">) {
  const ids = new Set<string>();
  const participants = await ctx.db
    .query("tournamentParticipants")
    .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournamentId))
    .collect();
  for (const participant of participants) {
    if (participant.status !== "selected") continue;
    if (participant.sourceProfileId) ids.add(String(participant.sourceProfileId));
    for (const playerId of participant.rosterPlayerIds ?? []) {
      const player = await ctx.db.get(playerId);
      if (player?.profileId) ids.add(String(player.profileId));
    }
  }
  const squads = await ctx.db
    .query("tournamentSquads")
    .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournamentId))
    .collect();
  for (const squad of squads.filter((row) => row.status === "approved"))
    for (const id of [...squad.playerProfileIds, ...squad.substituteProfileIds])
      ids.add(String(id));
  return [...ids] as Id<"profiles">[];
}

export async function notifyEventCompleted(
  ctx: MutationCtx,
  tournament: Doc<"tournaments">,
  championParticipantId: Id<"tournamentParticipants">,
) {
  const room = await ctx.db.get(tournament.roomId);
  if (!room) return;
  const champion = await ctx.db.get(championParticipantId);
  for (const profileId of await participantProfileIds(ctx, tournament._id)) {
    await notifyMemberProfile(ctx, profileId, {
      title: `${tournament.name} selesai`,
      body: `Juara: ${champion?.displayName ?? "sudah ditentukan"}. Lihat hasil lengkap dan bracket.`,
      actionType: "open_room",
      actionReference: room.roomCode,
      sourceType: "tournament_completed",
      sourceReference: String(tournament._id),
      dedupeKey: `tournament-completed:${tournament._id}:${profileId}`,
    });
  }
}
