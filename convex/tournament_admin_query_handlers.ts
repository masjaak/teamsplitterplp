import { tournamentListCounts } from "./tournament_list_counts";
import { projectMatchHistory } from "./tournament_match_history";
import { ConvexError, type ObjectType } from "convex/values";
import type { QueryCtx } from "./_generated/server";
import { requireAdminCapability, requireAdminAnyCapability } from "./admin_auth";
import { isEligibleMemberProfile } from "./authz";
import { hasAdminCapability } from "../src/lib/admin-access-state";
import type { Doc, Id } from "./_generated/dataModel";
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
import { isMythicRank } from "./tournamentParticipationHelpers";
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
        ...(await tournamentListCounts(ctx, tournament, room)),
        registration: room ? registrationProjection(room) : null,
        room: room
          ? {
              roomCode: room.roomCode,
              title: room.title,
              status: room.status,
              matchAt: room.matchAt,
              matchTime: room.matchTime,
              registrationDeadlineAt: room.registrationDeadlineAt,
              isTestEvent: room.isTestEvent,
              registration: registrationProjection(room),
            }
          : null,
        participantCount: participants.filter((participant) => participant.status === "selected")
          .length,
        currentStage: stages.find((stage) => stage._id === tournament.activeStageId) ?? stages[0],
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
    participantCount: participants.filter((participant) => participant.status === "selected")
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
  const access = await requireAdminAnyCapability(ctx, args.adminToken, [
    "tournament_management",
    "bracket_match",
  ]);
  const canManageTournament = hasAdminCapability(access, "tournament_management");
  const tournament = await getTournament(ctx, args.tournamentId);
  const room = await ctx.db.get(tournament.roomId);
  if (!room) throw new ConvexError("Room tournament tidak ditemukan.");
  const participants = await listParticipants(ctx, tournament._id);
  const stages = await listStages(ctx, tournament._id);
  const matches = await ctx.db
    .query("tournamentMatches")
    .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
    .collect();
  const standings = (
    await Promise.all(stages.map((stage) => computeStageStandings(ctx, tournament._id, stage)))
  ).flat();
  const roomPlayers = await listRoomPlayers(ctx, room);
  const isV2 = tournament.registrationPolicy === "solo_v2";
  const tournamentRoomPlayers = isV2
    ? roomPlayers.filter(
        (player) =>
          String(player.tournamentId ?? "") === String(tournament._id) &&
          player.tournamentRegistrationState === "main" &&
          player.isValid === true,
      )
    : roomPlayers;
  const waitlistPlayers = isV2
    ? roomPlayers
        .filter(
          (player) =>
            String(player.tournamentId ?? "") === String(tournament._id) &&
            player.tournamentRegistrationState === "waitlist",
        )
        .sort(
          (a, b) =>
            (a.tournamentQueueOrder ?? Number.MAX_SAFE_INTEGER) -
            (b.tournamentQueueOrder ?? Number.MAX_SAFE_INTEGER),
        )
    : [];
  const generations = await ctx.db
    .query("roomCompetitiveTeamGenerations")
    .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
    .collect();
  const teamRows = projectTeamParticipantRows({
    requiredTeamSize: tournament.teamSize,
    participants: participants
      .filter((participant) => participant.sourceType === "team")
      .map((participant) => ({
        id: String(participant._id),
        sourceTeamName: participant.sourceTeamName,
        displayName: participant.displayName,
        status: participant.status,
        seed: participant.seed,
        rosterPlayerIds: participant.rosterPlayerIds?.map(String),
        rosterRoleAssignments: participant.rosterRoleAssignments?.map((assignment) => ({
          playerId: String(assignment.playerId),
          assignedRole: assignment.assignedRole,
          fallbackUsed: assignment.fallbackUsed,
        })),
      })),
    roomPlayers: tournamentRoomPlayers.map((player) => ({
      id: String(player._id),
      isValid: Boolean(player.isValid),
      status: String(player.status ?? ""),
      teamName: player.teamName,
      registeredTeamName: player.registeredTeamName,
    })),
    snapshots: generations
      .sort((a, b) => (b.generatedAt ?? 0) - (a.generatedAt ?? 0))
      .map((generation) => ({
        teams: generation.teams.map((team) => ({
          teamName: team.teamName,
          players: team.players.map((player) => ({ playerId: String(player.playerId) })),
        })),
      })),
  });
  const roomPlayerById = new Map(
    roomPlayers.map((player) => [String(player._id), player] as const),
  );
  const selectedRosterPlayerIds = new Set(
    teamRows.filter((row) => row.status === "selected").flatMap((row) => row.rosterPlayerIds),
  );
  const unassignedMembers = tournamentRoomPlayers
    .filter(
      (player) =>
        player.isValid !== false &&
        !["Batal", "No-show", "Cadangan"].includes(player.status) &&
        !selectedRosterPlayerIds.has(String(player._id)),
    )
    .map((player) => safeTournamentRosterMember(player));
  const teamIdentityByParticipantId = new Map(
    participants.map(
      (participant) =>
        [String(participant._id), resolveTournamentTeamIdentity(participant)] as const,
    ),
  );
  const rosterSnapshotsByParticipantId = new Map(
    participants.map(
      (participant) =>
        [
          String(participant._id),
          new Map(
            (participant.rosterSnapshots ?? []).map(
              (snapshot) => [String(snapshot.playerId), snapshot] as const,
            ),
          ),
        ] as const,
    ),
  );
  const projectedRosterByParticipantId = new Map(
    teamRows.map((row) => [row.id, row.rosterPlayerIds] as const),
  );
  const readinessParticipants = participants.map((participant) => ({
    ...participant,
    rosterPlayerIds:
      projectedRosterByParticipantId.get(String(participant._id)) ?? participant.rosterPlayerIds,
  }));
  const legacyTeams = new Map<string, { name: string; memberCount: number; nameSource: string }>();
  for (const player of tournamentRoomPlayers) {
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
    tournamentRoomPlayers,
  );
  if (rosterReadiness && !rosterReadiness.canGenerateBracket) {
    readiness.canStart = false;
    readiness.blockers = [...new Set([...readiness.blockers, ...rosterReadiness.blockers])];
  }
  const stageById = new Map(stages.map((stage) => [stage._id, stage]));
  const visibleParticipants = canManageTournament
    ? participants
    : participants
        .filter(
          (participant) =>
            participant.status === "selected" &&
            (tournament.registrationPolicy !== "solo_v2" || tournament.rosterStatus === "locked"),
        )
        .map((participant) => ({
          _id: participant._id,
          sourceType: participant.sourceType,
          sourcePlayerId: participant.sourcePlayerId,
          sourceTeamName: participant.sourceTeamName,
          displayName: participant.displayName,
          status: participant.status,
          seed: participant.seed,
          group: participant.group,
          qualifyingRank: participant.qualifyingRank,
          catalogIdentity: participant.catalogIdentity,
          rosterPlayerIds: participant.rosterPlayerIds,
          rosterRoleAssignments: participant.rosterRoleAssignments,
          rosterSnapshots: participant.rosterSnapshots,
        }));
  const visibleTeamRows = teamRows.filter(
    (row) =>
      canManageTournament ||
      (row.status === "selected" &&
        (tournament.registrationPolicy !== "solo_v2" || tournament.rosterStatus === "locked")),
  );
  const tournamentView = {
    _id: tournament._id,
    name: tournament.name,
    participantMode: tournament.participantMode,
    teamSize: tournament.teamSize,
    formatPreset: tournament.formatPreset,
    status: tournament.status,
    activeStageId: tournament.activeStageId,
    revision: tournament.revision,
    registrationPolicy: tournament.registrationPolicy,
    rosterStatus: tournament.rosterStatus,
    rosterLockedAt: tournament.rosterLockedAt,
    completedAt: tournament.completedAt,
    archivedAt: tournament.archivedAt,
    archivedFromStatus: tournament.archivedFromStatus,
    championParticipantId: tournament.championParticipantId,
    squadCapacity: tournament.squadCapacity,
    teamDraft: tournament.teamDraft,
  };
  const roomView = {
    _id: room._id,
    roomCode: room.roomCode,
    title: room.title,
    status: room.status,
    maxPlayers: room.maxPlayers,
    registrationDeadline: room.registrationDeadline,
    registrationDeadlineAt: room.registrationDeadlineAt,
    matchTime: room.matchTime,
    matchAt: room.matchAt,
    timezoneLabel: room.timezoneLabel,
    closedMessage: room.closedMessage,
    createdAt: room.createdAt,
    updatedAt: room.updatedAt,
  };
  const roomEntrants = resolveRoomTournamentEntrants({
    participantMode: parseParticipantMode(tournament.participantMode),
    roomPlayers: tournamentRoomPlayers.map((player) => ({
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
    participants: participants.map((participant) => ({
      sourcePlayerId: participant.sourcePlayerId ? String(participant.sourcePlayerId) : undefined,
      sourceTeamName: participant.sourceTeamName,
      status: participant.status,
    })),
  });
  const waitlistCandidates = await Promise.all(
    waitlistPlayers.map(async (player) => {
      const profile = player.profileId
        ? ((await ctx.db.get(player.profileId as Id<"profiles">)) as Doc<"profiles"> | null)
        : null;
      const rankNeedsStars = profile ? isMythicRank(profile.currentRank) : false;
      const eligible = Boolean(
        profile &&
        isEligibleMemberProfile(profile) &&
        profile.participationStatus === "active" &&
        profile.secondaryRole?.trim() &&
        (!rankNeedsStars ||
          (typeof profile.currentRankStars === "number" &&
            Number.isInteger(profile.currentRankStars) &&
            profile.currentRankStars >= 0)),
      );
      return {
        _id: String(player._id),
        name: player.name,
        nickname: player.nickname,
        mainRole: player.mainRole ?? "",
        secondaryRole: player.secondaryRole ?? "",
        rank: player.rank ?? "",
        status: "waitlist",
        isValid: player.isValid === true,
        eligible,
        tournamentRegistrationState: "waitlist",
        tournamentQueueOrder: player.tournamentQueueOrder,
      };
    }),
  );
  return {
    tournament: tournamentView,
    room: roomView,
    participants: visibleParticipants,
    stages: stages.map((stage) => ({ ...stage, config: parseConfig(stage.config) })),
    matches: matches.map((match) => ({
      ...match,
      scoreCapability: resolveMatchScoreCapability(
        tournament.status,
        stageById.get(match.stageId)?.status ?? "missing",
        match,
      ),
    })),
    startReadiness: readiness,
    teamReadiness:
      canManageTournament && rosterReadiness
        ? { ...rosterReadiness, unassignedMembers }
        : undefined,
    standings,
    registration: registrationProjection(room),
    activity: canManageTournament ? activity : [],
    matchHistory: projectMatchHistory(activity, matches),
    playerCandidates: canManageTournament
      ? roomEntrants.map((entrant) => ({
          tournamentRegistrationState: roomPlayerById.get(entrant.id)?.tournamentRegistrationState,
          tournamentQueueOrder: roomPlayerById.get(entrant.id)?.tournamentQueueOrder,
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
        }))
      : [],
    waitlistCandidates: canManageTournament ? waitlistCandidates : [],
    teamCandidates:
      visibleTeamRows.length > 0
        ? visibleTeamRows.map((row) => {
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
                const snapshot = rosterSnapshotsByParticipantId.get(row.id)?.get(String(playerId));
                if (snapshot) {
                  return [
                    {
                      playerId: String(snapshot.playerId),
                      displayName: snapshot.displayName,
                      nickname: snapshot.nickname,
                      primaryRole: snapshot.primaryRole,
                      secondaryRole: snapshot.secondaryRole,
                      rank: snapshot.rank,
                      rankStars: snapshot.rankStars,
                      assignedRole: snapshot.assignedRole,
                      fallbackUsed: snapshot.fallbackUsed,
                    },
                  ];
                }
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
              teamIdentity: catalogIdentity,
            };
          })
        : canManageTournament
          ? [...legacyTeams.values()].sort((a, b) => a.name.localeCompare(b.name))
          : [],
  };
}
