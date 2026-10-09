import { ConvexError, type ObjectType } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import { requireAdminCapability, requireAdminAnyCapability } from "./admin_auth";
import { activeRoomTeamName, safeTournamentRosterMember } from "./tournament_team_helpers";
import {
  getTournament,
  listParticipants,
  listRoomPlayers,
  listStages,
  parseConfig,
  registrationProjection,
} from "./tournament_api_db";
import { computeStageStandings } from "./tournament_public_projection";
import {
  resolveMatchScoreCapability,
  projectTeamParticipantRows,
  resolveRoomTournamentEntrants,
  suggestParticipantMode,
} from "./tournament_management_core";
import { parseParticipantMode } from "./tournament_api_validation";
import { startReadiness, resolveTeamReadiness } from "./tournament_lifecycle_helpers";
import { tournamentParticipantIdentityKey } from "./tournamentParticipantIdentity";
import { resolveTournamentTeamIdentity } from "./tournamentTeamIdentity";
import { adminQueryArgs, adminTournamentQueryArgs } from "./tournament_admin_query_args";

type AdminQueryArgs = ObjectType<typeof adminQueryArgs>;
type AdminTournamentQueryArgs = ObjectType<typeof adminTournamentQueryArgs>;

export async function listAdminTournamentsHandler(ctx: QueryCtx, args: AdminQueryArgs) {
  await requireAdminAnyCapability(ctx, args.adminToken, ["tournament_management", "bracket_match"]);
  const tournaments = await ctx.db.query("tournaments").collect();
  const rows = await Promise.all(
    tournaments.map(async (tournament) => {
      const room = await ctx.db.get(tournament.roomId);
      const participants = await listParticipants(ctx, tournament._id);
      const stages = await listStages(ctx, tournament._id);
      return {
        ...tournament,
        registration: room ? registrationProjection(room) : null,
        room: room
          ? {
              roomCode: room.roomCode,
              title: room.title,
              status: room.status,
              matchAt: room.matchAt,
              matchTime: room.matchTime,
              registrationDeadlineAt: room.registrationDeadlineAt,
              registration: registrationProjection(room),
            }
          : null,
        participantCount: participants.filter(
          (participant: any) => participant.status === "selected",
        ).length,
        currentStage:
          stages.find((stage: any) => stage._id === tournament.activeStageId) ?? stages[0],
      };
    }),
  );
  return rows.sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function dashboardSummaryHandler(ctx: QueryCtx, args: AdminQueryArgs) {
  await requireAdminCapability(ctx, args.adminToken, "dashboard");
  const rooms = await ctx.db.query("rooms").collect();
  const tournaments = await ctx.db.query("tournaments").collect();
  const participants = await ctx.db.query("tournamentParticipants").collect();
  return {
    activeRooms: rooms.filter((room) => room.status === "Open" || room.status === "Closed").length,
    registrationOpen: rooms.filter((room) => registrationProjection(room).state === "open").length,
    upcomingTournaments: tournaments.filter((tournament) => {
      const room = rooms.find((candidate) => candidate._id === tournament.roomId);
      const eventTime = room?.matchAt ? new Date(room.matchAt).getTime() : Number.NaN;
      return (
        !["archived", "completed"].includes(tournament.status) &&
        (Number.isNaN(eventTime) || eventTime > Date.now())
      );
    }).length,
    participantCount: participants.filter((participant: any) => participant.status === "selected")
      .length,
    needsAttention: tournaments.filter((tournament) => tournament.status === "draft").length,
  };
}

export async function roomOptionsHandler(ctx: QueryCtx, args: AdminQueryArgs) {
  await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const rooms = await ctx.db.query("rooms").collect();
  const players = await ctx.db.query("players").collect();
  const brackets = await ctx.db.query("brackets").collect();
  return rooms
    .sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0))
    .map((room) => {
      const roomPlayers = players.filter(
        (player) => player.roomId === room._id || player.roomCode === room.roomCode,
      );
      const teamNames = new Set(
        roomPlayers
          .flatMap((player) => [player.registeredTeamName, player.teamName])
          .filter((name): name is string => Boolean(name?.trim()))
          .map((name) => name.trim().toLowerCase()),
      );
      return {
        _id: room._id,
        roomCode: room.roomCode,
        title: room.title,
        status: room.status,
        playerCount: roomPlayers.length,
        validPlayerCount: roomPlayers.filter((player) => player.isValid).length,
        detectedTeamCount: teamNames.size,
        existingBracket: brackets.some((bracket) => bracket.roomCode === room.roomCode),
        suggestedParticipantMode: suggestParticipantMode({ detectedTeamCount: teamNames.size }),
      };
    });
}

export async function getAdminTournamentHandler(ctx: QueryCtx, args: AdminTournamentQueryArgs) {
  await requireAdminAnyCapability(ctx, args.adminToken, ["tournament_management", "bracket_match"]);
  const tournament = await getTournament(ctx, args.tournamentId);
  const room: any = await ctx.db.get(tournament.roomId);
  if (!room) throw new ConvexError("Room tournament tidak ditemukan.");
  const participants = await listParticipants(ctx, tournament._id);
  const stages = await listStages(ctx, tournament._id);
  const matches = await ctx.db
    .query("tournamentMatches")
    .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
    .collect();
  const standings = (
    await Promise.all(stages.map((stage: any) => computeStageStandings(ctx, tournament._id, stage)))
  ).flat();
  const roomPlayers = await listRoomPlayers(ctx, room);
  const generations = await ctx.db
    .query("roomCompetitiveTeamGenerations")
    .withIndex("by_roomId", (q: any) => q.eq("roomId", room._id))
    .collect();
  const teamRows = projectTeamParticipantRows({
    requiredTeamSize: tournament.teamSize,
    participants: participants
      .filter((participant: any) => participant.sourceType === "team")
      .map((participant: any) => ({
        id: String(participant._id),
        sourceTeamName: participant.sourceTeamName,
        displayName: participant.displayName,
        status: participant.status,
        seed: participant.seed,
        rosterPlayerIds: participant.rosterPlayerIds?.map(String),
        rosterRoleAssignments: participant.rosterRoleAssignments?.map((assignment: any) => ({
          playerId: String(assignment.playerId),
          assignedRole: assignment.assignedRole,
          fallbackUsed: assignment.fallbackUsed,
        })),
      })),
    roomPlayers: roomPlayers.map((player: any) => ({
      id: String(player._id),
      isValid: Boolean(player.isValid),
      status: String(player.status ?? ""),
      teamName: player.teamName,
      registeredTeamName: player.registeredTeamName,
    })),
    snapshots: generations
      .sort((a: any, b: any) => (b.generatedAt ?? 0) - (a.generatedAt ?? 0))
      .map((generation: any) => ({
        teams: generation.teams.map((team: any) => ({
          teamName: team.teamName,
          players: team.players.map((player: any) => ({ playerId: String(player.playerId) })),
        })),
      })),
  });
  const roomPlayerById = new Map(roomPlayers.map((player: any) => [String(player._id), player]));
  const selectedRosterPlayerIds = new Set(
    teamRows.filter((row) => row.status === "selected").flatMap((row) => row.rosterPlayerIds),
  );
  const unassignedMembers = roomPlayers
    .filter(
      (player: any) =>
        player.isValid !== false &&
        !["Batal", "No-show", "Cadangan"].includes(player.status) &&
        !selectedRosterPlayerIds.has(String(player._id)),
    )
    .map((player) => safeTournamentRosterMember(player));
  const teamIdentityByParticipantId = new Map(
    participants.map((participant: any) => [
      String(participant._id),
      resolveTournamentTeamIdentity(participant),
    ]),
  );
  const projectedRosterByParticipantId = new Map(
    teamRows.map((row) => [row.id, row.rosterPlayerIds]),
  );
  const readinessParticipants = participants.map((participant: any) => ({
    ...participant,
    rosterPlayerIds:
      projectedRosterByParticipantId.get(String(participant._id)) ?? participant.rosterPlayerIds,
  }));
  const legacyTeams = new Map<string, { name: string; memberCount: number; nameSource: string }>();
  for (const player of roomPlayers) {
    const name = activeRoomTeamName(player);
    if (!name) continue;
    const nameSource = player.teamName?.trim() ? "generated" : "registered";
    const key = name.toLowerCase();
    const current = legacyTeams.get(key) ?? { name, memberCount: 0, nameSource };
    current.memberCount++;
    if (nameSource === "registered") current.nameSource = "registered";
    legacyTeams.set(key, current);
  }
  const activity = (
    await ctx.db
      .query("auditLogs")
      .withIndex("by_roomId_createdAt", (q) => q.eq("roomId", room._id))
      .order("desc")
      .take(100)
  )
    .filter((row) => row.targetId === String(tournament._id))
    .slice(0, 30)
    .map((row) => ({
      _id: row._id,
      actorLabel: row.actorLabel,
      action: row.action,
      targetType: row.targetType,
      before: row.before,
      after: row.after,
      createdAt: row.createdAt,
    }));
  const readiness = startReadiness(tournament, room, stages, participants, matches);
  const rosterReadiness = await resolveTeamReadiness(
    ctx,
    tournament,
    readinessParticipants,
    roomPlayers,
  );
  if (rosterReadiness && !rosterReadiness.canGenerateBracket) {
    readiness.canStart = false;
    readiness.blockers = [...new Set([...readiness.blockers, ...rosterReadiness.blockers])];
  }
  const stageById = new Map(stages.map((stage) => [stage._id, stage]));
  const roomEntrants = resolveRoomTournamentEntrants({
    participantMode: parseParticipantMode(tournament.participantMode),
    roomPlayers: roomPlayers.map((player: any) => ({
      id: String(player._id),
      name: player.name,
      nickname: player.nickname,
      mainRole: player.mainRole,
      secondaryRole: player.secondaryRole,
      rank: player.rank,
      status: player.status,
      isValid: player.isValid,
      createdAt: player.createdAt,
      canonicalId: tournamentParticipantIdentityKey(player),
      teamName: player.teamName,
      registeredTeamName: player.registeredTeamName,
    })),
    participants: participants.map((participant: any) => ({
      sourcePlayerId: participant.sourcePlayerId ? String(participant.sourcePlayerId) : undefined,
      sourceTeamName: participant.sourceTeamName,
      status: participant.status,
    })),
  });
  return {
    tournament,
    room,
    participants,
    stages: stages.map((stage: any) => ({ ...stage, config: parseConfig(stage.config) })),
    matches: matches.map((match) => ({
      ...match,
      scoreCapability: resolveMatchScoreCapability(
        tournament.status,
        stageById.get(match.stageId)?.status ?? "missing",
        match,
      ),
    })),
    startReadiness: readiness,
    teamReadiness: rosterReadiness ? { ...rosterReadiness, unassignedMembers } : rosterReadiness,
    standings,
    registration: registrationProjection(room),
    activity,
    playerCandidates: roomEntrants.map((entrant) => ({
      _id: entrant.id,
      name: entrant.name,
      nickname: entrant.nickname,
      mainRole: entrant.mainRole ?? "",
      secondaryRole: entrant.secondaryRole ?? "",
      rank: entrant.rank ?? "",
      status: entrant.status ?? "",
      isValid: entrant.valid,
      canonicalId: entrant.canonicalId,
      registered: entrant.registered,
      eligible: entrant.eligible,
      selected: entrant.selected,
      reserve: entrant.reserve,
      unresolved: entrant.unresolved,
      duplicate: entrant.duplicate,
      exclusionReason: entrant.exclusionReason,
    })),
    teamCandidates:
      teamRows.length > 0
        ? teamRows.map((row) => {
            const catalogIdentity = teamIdentityByParticipantId.get(row.id);
            const roleAssignmentsByPlayerId = new Map(
              (row.rosterRoleAssignments ?? []).map((assignment) => [
                assignment.playerId,
                assignment,
              ]),
            );
            return {
              participantId: row.id,
              name: row.displayName,
              sourceTeamName: row.sourceTeamName,
              memberCount: row.rosterCount,
              roster: row.rosterPlayerIds.flatMap((playerId) => {
                const player = roomPlayerById.get(String(playerId));
                return player
                  ? [
                      safeTournamentRosterMember(
                        player,
                        roleAssignmentsByPlayerId.get(String(player._id)),
                      ),
                    ]
                  : [];
              }),
              readiness: row.readiness,
              status: row.status,
              seed: row.seed,
              nameSource: catalogIdentity ? "catalog" : "tournament",
              logoSrc: catalogIdentity?.logoSrc,
            };
          })
        : [...legacyTeams.values()].sort((a, b) => a.name.localeCompare(b.name)),
  };
}
