import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { notifyMemberProfile } from "./notificationModel";

/** Profiles behind one tournament participant: solo profile, team roster players or approved squad. */
async function participantProfiles(ctx: MutationCtx, participant: Doc<"tournamentParticipants">) {
  const ids = new Set<string>();
  if (participant.sourceProfileId) ids.add(String(participant.sourceProfileId));
  for (const playerId of participant.rosterPlayerIds ?? []) {
    const player = await ctx.db.get(playerId);
    if (player?.profileId) ids.add(String(player.profileId));
  }
  const squads = await ctx.db
    .query("tournamentSquads")
    .withIndex("by_tournamentId", (q) => q.eq("tournamentId", participant.tournamentId))
    .collect();
  for (const squad of squads.filter((row) => row.participantId === participant._id))
    for (const id of [...squad.playerProfileIds, ...squad.substituteProfileIds]) ids.add(String(id));
  return ids;
}

/** Profiles taking part in an event: selected players, published team rosters and approved squads. */
async function participantProfileIds(ctx: MutationCtx, tournamentId: Id<"tournaments">) {
  const ids = new Set<string>();
  const participants = await ctx.db
    .query("tournamentParticipants")
    .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournamentId))
    .collect();
  for (const participant of participants) {
    if (participant.status !== "selected") continue;
    for (const id of await participantProfiles(ctx, participant)) ids.add(id);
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

/** Everyone still registered for a room: valid room players, event participants and live squads. */
async function roomAudienceProfileIds(ctx: MutationCtx, roomId: Id<"rooms">) {
  const ids = new Set<string>();
  const players = await ctx.db
    .query("players")
    .withIndex("by_roomId", (q) => q.eq("roomId", roomId))
    .collect();
  for (const player of players)
    if (player.isValid !== false && player.profileId) ids.add(String(player.profileId));
  const tournaments = await ctx.db
    .query("tournaments")
    .withIndex("by_roomId", (q) => q.eq("roomId", roomId))
    .collect();
  for (const tournament of tournaments) {
    for (const id of await participantProfileIds(ctx, tournament._id)) ids.add(String(id));
    const squads = await ctx.db
      .query("tournamentSquads")
      .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
      .collect();
    for (const squad of squads.filter((row) => !["rejected", "withdrawn"].includes(row.status)))
      for (const id of [...squad.playerProfileIds, ...squad.substituteProfileIds])
        ids.add(String(id));
  }
  return [...ids] as Id<"profiles">[];
}

type RoomTiming = { status: string; matchAt?: string; matchTime?: string };
const LIVE_ROOM = new Set(["Open", "Closed"]);

/**
 * Member-facing notice for a room change. Transition table: convex/room_lifecycle_notices.test.ts.
 * Archiving a live (Open/Closed) room is a cancellation; moving a live room's time is a reschedule.
 */
export function roomLifecycleNotice(
  before: RoomTiming,
  after: RoomTiming,
): "cancelled" | "rescheduled" | null {
  if (!LIVE_ROOM.has(before.status)) return null;
  if (after.status === "Archived") return "cancelled";
  if (!LIVE_ROOM.has(after.status)) return null;
  const moved = before.matchAt !== after.matchAt || before.matchTime !== after.matchTime;
  return moved ? "rescheduled" : null;
}

export async function notifyRoomLifecycle(
  ctx: MutationCtx,
  before: Doc<"rooms">,
  after: Doc<"rooms">,
) {
  const notice = roomLifecycleNotice(before, after);
  if (!notice) return;
  // Dedupe per new time; references only allow a safe character set.
  const when = String(after.matchAt ?? after.matchTime).replace(/[^A-Za-z0-9]/g, "");
  for (const profileId of await roomAudienceProfileIds(ctx, after._id)) {
    await notifyMemberProfile(ctx, profileId, {
      title: notice === "cancelled" ? `${after.title} dibatalkan` : `Jadwal ${after.title} berubah`,
      body:
        notice === "cancelled"
          ? "Event ini dibatalkan oleh admin. Pendaftaranmu tidak diproses lebih lanjut."
          : `Jadwal baru: ${after.matchTime} ${after.timezoneLabel ?? "WIB"}. Cek detail event.`,
      actionType: "open_room",
      actionReference: after.roomCode,
      sourceType: notice === "cancelled" ? "event_cancelled" : "event_rescheduled",
      sourceReference: String(after._id),
      dedupeKey:
        notice === "cancelled"
          ? `event-cancelled:${after._id}:${profileId}`
          : `event-rescheduled:${after._id}:${when}:${profileId}`,
    });
  }
}

export async function notifyGroupsAssigned(
  ctx: MutationCtx,
  tournament: Doc<"tournaments">,
  groups: Array<{ name: string; participantIds: string[] }>,
) {
  const room = await ctx.db.get(tournament.roomId);
  if (!room) return;
  for (const group of groups) {
    for (const participantId of group.participantIds) {
      const participant = await ctx.db.get(participantId as Id<"tournamentParticipants">);
      if (!participant || participant.status !== "selected") continue;
      for (const profileId of await participantProfiles(ctx, participant)) {
        await notifyMemberProfile(ctx, profileId as Id<"profiles">, {
          title: `${participant.displayName} masuk Grup ${group.name}`,
          body: `${tournament.name}: ${participant.displayName} bermain di Grup ${group.name}. Lihat jadwal dan lawan.`,
          actionType: "open_room",
          actionReference: room.roomCode,
          sourceType: "tournament_group_assigned",
          sourceReference: String(tournament._id),
          dedupeKey: `group-assigned:${tournament._id}:${participantId}:${group.name}:${profileId}`,
        });
      }
    }
  }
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
