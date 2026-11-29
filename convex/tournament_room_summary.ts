import type { Doc } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { registrationProjection } from "./tournament_api_db";
import { squadCounts } from "./tournament_list_counts";
import { tournamentRegistrationOpen } from "./tournamentParticipationHelpers";

export async function projectRoomTournamentSummary(ctx: QueryCtx, room: Doc<"rooms">) {
  const tournaments = await ctx.db
    .query("tournaments")
    .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
    .collect();
  const tournament = tournaments
    .filter((row) => !["draft", "archived"].includes(row.status))
    .sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0];
  if (!tournament) return null;
  const participantMode =
    tournament.participantMode === "team" || tournament.participantMode === "individual"
      ? tournament.participantMode
      : null;
  if (!participantMode) return null;

  const registration = registrationProjection(room);
  return {
    tournamentId: tournament._id,
    tournamentName: tournament.name,
    tournamentStatus: tournament.status,
    participantMode,
    registrationPolicy: tournament.registrationPolicy,
    ...(await squadCounts(ctx, tournament)),
    registrationStatus: tournamentRegistrationOpen(tournament, room) ? "open" : "closed",
    registrationDeadline: registration.autoCloseAt ?? room.registrationDeadlineAt ?? null,
    teamGenerationExpectation:
      participantMode === "team"
        ? ("after_registration_closes" as const)
        : ("not_required" as const),
  };
}
