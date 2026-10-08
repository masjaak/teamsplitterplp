import type { Doc } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { registrationProjection } from "./tournament_api_db";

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
    tournamentName: tournament.name,
    tournamentStatus: tournament.status,
    participantMode,
    registrationStatus:
      tournament.status === "registration_open" &&
      room.status === "Open" &&
      registration.state === "open"
        ? "open"
        : "closed",
    registrationDeadline: registration.autoCloseAt ?? room.registrationDeadlineAt ?? null,
    teamGenerationExpectation:
      participantMode === "team"
        ? ("after_registration_closes" as const)
        : ("not_required" as const),
  };
}
