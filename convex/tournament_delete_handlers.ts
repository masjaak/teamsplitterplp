import { ConvexError, type ObjectType } from "convex/values";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import { getTournament, listRoomPlayers, type DbCtx } from "./tournament_api_db";
import { hasCompetitiveResult, stablePreviewToken } from "./tournament_management_core";
import { deletePermanentArgs, previewPermanentDeleteArgs } from "./tournament_delete_args";

type PreviewPermanentDeleteArgs = ObjectType<typeof previewPermanentDeleteArgs>;
type DeletePermanentArgs = ObjectType<typeof deletePermanentArgs>;

async function permanentDeletePlan(ctx: DbCtx, tournament: any) {
  const room: any = await ctx.db.get(tournament.roomId);
  if (!room) throw new ConvexError("Room tournament tidak ditemukan.");
  const [
    participants,
    stages,
    matches,
    players,
    selections,
    generations,
    responses,
    attendance,
    calendar,
    auditLogs,
    legacyBrackets,
    legacyMatches,
    teamCatalog,
  ] = await Promise.all([
    ctx.db
      .query("tournamentParticipants")
      .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id))
      .collect(),
    ctx.db
      .query("tournamentStages")
      .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id))
      .collect(),
    ctx.db
      .query("tournamentMatches")
      .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id))
      .collect(),
    listRoomPlayers(ctx, room),
    ctx.db
      .query("roomCompetitiveSelections")
      .withIndex("by_roomId", (q: any) => q.eq("roomId", room._id))
      .collect(),
    ctx.db
      .query("roomCompetitiveTeamGenerations")
      .withIndex("by_roomId", (q: any) => q.eq("roomId", room._id))
      .collect(),
    ctx.db
      .query("tournamentResponses")
      .withIndex("by_roomId", (q: any) => q.eq("roomId", room._id))
      .collect(),
    ctx.db
      .query("matchAttendance")
      .withIndex("by_roomId", (q: any) => q.eq("roomId", room._id))
      .collect(),
    ctx.db
      .query("calendarEngagement")
      .withIndex("by_roomId", (q: any) => q.eq("roomId", room._id))
      .collect(),
    ctx.db
      .query("auditLogs")
      .withIndex("by_roomId_createdAt", (q: any) => q.eq("roomId", room._id))
      .collect(),
    ctx.db
      .query("brackets")
      .withIndex("by_roomCode", (q: any) => q.eq("roomCode", room.roomCode))
      .collect(),
    ctx.db
      .query("bracketMatches")
      .withIndex("by_roomCode", (q: any) => q.eq("roomCode", room.roomCode))
      .collect(),
    ctx.db.query("teamCatalog").collect(),
  ]);
  const rosterMemberships = participants.reduce(
    (total: number, participant: any) => total + (participant.rosterPlayerIds?.length ?? 0),
    0,
  );
  const resultCount = matches.filter(hasCompetitiveResult).length;
  const hasResult =
    tournament.status === "completed" ||
    room.status === "Finished" ||
    resultCount > 0 ||
    stages.some((stage: any) => stage.status === "completed");
  const blockers = hasResult
    ? ["Tournament memiliki hasil kompetitif dan tidak dapat dihapus melalui normal flow."]
    : [];
  const counts = {
    tournaments: 1,
    preservedRegistrations: players.length,
    tournamentParticipants: participants.length,
    teamInstances: participants.filter((participant: any) => participant.sourceType === "team")
      .length,
    rosterMemberships,
    tournamentStages: stages.length,
    tournamentMatches: matches.length,
    matches: matches.length,
    results: resultCount,
    preservedRoomCompetitiveSelections: selections.length,
    preservedTeamGenerations: generations.length,
    preservedTournamentResponses: responses.length,
    preservedAttendance: attendance.length,
    preservedCalendarEngagement: calendar.length,
    preservedLegacyBrackets: legacyBrackets.length,
    preservedLegacyBracketMatches: legacyMatches.length,
    auditLogs: auditLogs.filter((row: any) => row.targetId === String(tournament._id)).length,
  };
  const preservedProfiles = new Set(
    players
      .map((player: any) => player.profileId)
      .filter(Boolean)
      .map(String),
  ).size;
  const willDelete = {
    tournaments: 1,
    tournamentParticipants: counts.tournamentParticipants,
    teamInstances: counts.teamInstances,
    rosterMemberships: counts.rosterMemberships,
    tournamentStages: counts.tournamentStages,
    tournamentMatches: counts.tournamentMatches,
    auditLogs: counts.auditLogs,
  };
  const preserved = {
    registrationRoom: 1,
    registrations: counts.preservedRegistrations,
    memberProfiles: preservedProfiles,
    globalTeamCatalog: teamCatalog.length,
    roomCompetitiveSelections: counts.preservedRoomCompetitiveSelections,
    teamGenerations: counts.preservedTeamGenerations,
    legacyBrackets: counts.preservedLegacyBrackets,
    legacyBracketMatches: counts.preservedLegacyBracketMatches,
  };
  const previewToken = stablePreviewToken({
    tournamentId: String(tournament._id),
    roomId: String(room._id),
    counts,
    status: tournament.status,
  });
  return {
    room,
    players,
    participants,
    stages,
    matches,
    selections,
    generations,
    responses,
    attendance,
    calendar,
    auditLogs: auditLogs.filter((row: any) => row.targetId === String(tournament._id)),
    legacyBrackets,
    legacyMatches,
    preview: {
      canDelete: blockers.length === 0,
      requiresCascadeConfirmation: counts.matches > 0,
      blockers,
      warnings: counts.matches > 0 ? ["Data pertandingan terjadwal juga akan dihapus."] : [],
      room: { id: room._id, name: room.title, roomCode: room.roomCode },
      tournament: { id: tournament._id, name: tournament.name },
      counts,
      willDelete,
      preserved,
      previewToken,
    },
  };
}

export async function previewPermanentDeleteHandler(
  ctx: QueryCtx,
  args: PreviewPermanentDeleteArgs,
) {
  await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const tournament = await getTournament(ctx, args.tournamentId);
  return (await permanentDeletePlan(ctx, tournament)).preview;
}

export async function deletePermanentHandler(ctx: MutationCtx, args: DeletePermanentArgs) {
  await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const tournament = await getTournament(ctx, args.tournamentId);
  const plan = await permanentDeletePlan(ctx, tournament);
  if (!plan.preview.canDelete) {
    throw new ConvexError(plan.preview.blockers[0] ?? "Room tidak dapat dihapus.");
  }
  if (plan.preview.previewToken !== args.previewToken) {
    throw new ConvexError("Preview delete sudah berubah. Muat ulang sebelum menghapus.");
  }

  for (const row of plan.matches) await ctx.db.delete(row._id);
  for (const row of plan.stages) await ctx.db.delete(row._id);
  for (const row of plan.participants) await ctx.db.delete(row._id);
  for (const row of plan.auditLogs) await ctx.db.delete(row._id);
  await ctx.db.delete(tournament._id);
  return { deleted: true, counts: plan.preview.counts };
}
