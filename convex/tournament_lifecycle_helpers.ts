import { ConvexError } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { listRoomPlayers, registrationProjection, type DbCtx } from "./tournament_api_db";
import {
  resolveTournamentTeamReadiness,
  resolveTournamentStartReadiness,
  type TournamentTeamReadiness,
} from "./tournament_management_core";
import { tournamentParticipantIdentityKey } from "./tournamentParticipantIdentity";
import { parseParticipantMode } from "./tournament_api_validation";

export function startReadiness(
  tournament: Doc<"tournaments">,
  room: Doc<"rooms">,
  stages: Doc<"tournamentStages">[],
  participants: Doc<"tournamentParticipants">[],
  allMatches: Doc<"tournamentMatches">[],
) {
  const firstStage = stages[0];
  return resolveTournamentStartReadiness({
    tournamentState: tournament.status,
    registrationState: registrationProjection(room).state,
    participantMode: parseParticipantMode(tournament.participantMode),
    matchAt: room.matchAt,
    firstStage: firstStage
      ? {
          id: String(firstStage._id),
          status: firstStage.status,
          participantIds: firstStage.participantIds?.map(String),
          appliedRevision: firstStage.appliedRevision,
        }
      : undefined,
    participants: participants.map((participant) => ({
      id: String(participant._id),
      sourcePlayerId: participant.sourcePlayerId ? String(participant.sourcePlayerId) : undefined,
      sourceTeamName: participant.sourceTeamName,
      status: participant.status,
    })),
    matches: firstStage
      ? allMatches
          .filter((match) => match.stageId === firstStage._id)
          .map((match) => ({
            id: String(match._id),
            matchKey: match.matchKey,
            nextMatchKey: match.nextMatchKey,
            loserNextMatchKey: match.loserNextMatchKey,
            round: match.round,
            status: match.status,
            participantAId: match.participantAId ? String(match.participantAId) : undefined,
            participantBId: match.participantBId ? String(match.participantBId) : undefined,
            winnerParticipantId: match.winnerParticipantId
              ? String(match.winnerParticipantId)
              : undefined,
            revision: match.revision,
          }))
      : [],
  });
}
export async function resolveTeamReadiness(
  ctx: DbCtx,
  tournament: Doc<"tournaments">,
  participants: any[],
  providedRoomPlayers?: any[],
): Promise<TournamentTeamReadiness | undefined> {
  if (parseParticipantMode(tournament.participantMode) !== "team") return undefined;
  // squad_v1 rosters are profile-based and validated when an admin approves the squad.
  if (tournament.registrationPolicy === "squad_v1") return undefined;
  const room: any = await ctx.db.get(tournament.roomId);
  if (!room) throw new ConvexError("Room tournament tidak ditemukan.");
  const roomPlayers = providedRoomPlayers ?? (await listRoomPlayers(ctx, room));
  const selectedParticipants = participants.filter(
    (participant: any) => participant.status === "selected",
  );
  const hasTournamentRosterSnapshot = selectedParticipants.some((participant: any) =>
    Array.isArray(participant.rosterPlayerIds),
  );
  const rosterScopedPlayers = hasTournamentRosterSnapshot
    ? [
        ...roomPlayers,
        ...selectedParticipants.flatMap((participant: any) =>
          (participant.rosterPlayerIds ?? [])
            .filter(
              (id: any) => !roomPlayers.some((player: any) => String(player._id) === String(id)),
            )
            .map((id: any) => ({
              _id: id,
              isValid: true,
              status: "Ready",
              identityKey: String(id),
            })),
        ),
      ].map((player: any) => {
        const owner = selectedParticipants.find((participant: any) =>
          participant.rosterPlayerIds?.some((id: any) => String(id) === String(player._id)),
        );
        return owner
          ? {
              ...player,
              teamName: owner.sourceTeamName ?? owner.displayName,
              registeredTeamName: undefined,
            }
          : { ...player, teamName: undefined, registeredTeamName: undefined };
      })
    : roomPlayers;
  return resolveTournamentTeamReadiness({
    requiredTeamSize: tournament.teamSize,
    selectedTeams: selectedParticipants.map((participant: any) => ({
      id: String(participant._id),
      sourceTeamName: participant.sourceTeamName,
    })),
    roomPlayers: rosterScopedPlayers.map((player: any) => ({
      id: String(player._id),
      identityKey: tournamentParticipantIdentityKey(player),
      isValid: Boolean(player.isValid),
      status: String(player.status ?? ""),
      teamName: player.teamName,
      registeredTeamName: player.registeredTeamName,
    })),
  });
}
export function assertTeamReadiness(readiness?: TournamentTeamReadiness) {
  if (readiness && !readiness.canGenerateBracket) {
    throw new ConvexError(readiness.blockers[0] ?? "Team setup belum siap untuk bracket.");
  }
}
export function assertTeamRosterRevision(stage: any, readiness?: TournamentTeamReadiness) {
  if (!readiness || !stage?.teamRosterFingerprint) return;
  if (stage.teamRosterFingerprint !== readiness.rosterFingerprint) {
    throw new ConvexError(
      "Team setup berubah setelah bracket dibuat. Generate ulang setelah review.",
    );
  }
}
