import { ConvexError } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import {
  buildCompetitiveTeamInputFromSavedSelection,
  generateBalancedCompetitiveTeams,
} from "./competitive_selection";
import {
  getTournament,
  listParticipants,
  listRoomPlayers,
  listStages,
  registrationProjection,
} from "./tournament_api_db";
import { resolveRoomTournamentEntrants } from "./tournament_management_core";
import { tournamentParticipantIdentityKey } from "./tournamentParticipantIdentity";
import { loadActiveTeamCatalog } from "./teams";
import { snapshotTournamentTeamIdentity } from "./tournamentTeamIdentity";
import { fallbackCompetitivePlayers } from "./tournament_team_helpers";
import { parseParticipantMode } from "./tournament_api_validation";
import { applyManualTeamAssignments } from "./tournament_team_generation_manual";
import { generateTournamentV2Teams, TOURNAMENT_BALANCE_VERSION } from "./tournament_team_balance";

export async function prepareTeamGenerationPlan(
  ctx: QueryCtx | MutationCtx,
  args: {
    tournamentId: Id<"tournaments">;
    regenerate?: boolean;
    teamAssignments?: Array<{ teamIndex: number; playerIds: string[] }>;
  },
) {
  const tournament = await getTournament(ctx, args.tournamentId);
  if (parseParticipantMode(tournament.participantMode) !== "team") {
    throw new ConvexError("Generate Team hanya tersedia untuk tournament team.");
  }
  if (tournament.status !== "registration_closed") {
    throw new ConvexError("Tutup pendaftaran tournament sebelum membuat team.");
  }
  if (tournament.rosterStatus === "locked") {
    throw new ConvexError("Roster sudah dikunci dan tidak dapat digenerate ulang.");
  }
  const stages = await listStages(ctx, tournament._id);
  if (stages.some((stage) => ["ready", "active", "completed", "locked"].includes(stage.status))) {
    throw new ConvexError("Team terkunci setelah stage diterapkan.");
  }
  const room = await ctx.db.get(tournament.roomId);
  if (!room) throw new ConvexError("Room tidak ditemukan.");
  if (registrationProjection(room).state !== "closed") {
    throw new ConvexError("Tutup pendaftaran room sebelum membuat team.");
  }

  const roomPlayers = await listRoomPlayers(ctx, room);
  const tournamentRoomPlayers =
    tournament.registrationPolicy === "solo_v2"
      ? roomPlayers.filter(
          (player) =>
            String(player.tournamentId ?? "") === String(tournament._id) &&
            player.tournamentRegistrationState === "main" &&
            player.isValid === true,
        )
      : roomPlayers;
  const existing = await listParticipants(ctx, tournament._id);
  const existingTeams = existing.filter((participant) => participant.sourceType === "team");
  if (existingTeams.some((participant) => participant.status === "selected") && !args.regenerate) {
    throw new ConvexError("Team sudah tersedia. Gunakan Review Team untuk memeriksanya.");
  }
  if (args.regenerate) {
    const matches = await ctx.db
      .query("tournamentMatches")
      .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
      .collect();
    if (matches.length > 0) {
      throw new ConvexError("Hapus atau selesaikan draft bracket sebelum regenerate team.");
    }
  }

  const selectedPlayerIds = new Set(
    existing
      .filter(
        (participant) =>
          participant.sourceType === "player" &&
          participant.status === "selected" &&
          participant.sourcePlayerId,
      )
      .map((participant) => String(participant.sourcePlayerId)),
  );
  const roomEntrants = resolveRoomTournamentEntrants({
    participantMode: "team",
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
    participants: existing.map((participant) => ({
      sourcePlayerId: participant.sourcePlayerId ? String(participant.sourcePlayerId) : undefined,
      sourceTeamName: participant.sourceTeamName,
      status: participant.status,
    })),
  });
  const generationEntrants = roomEntrants.filter(
    (entrant) => entrant.eligible && (!selectedPlayerIds.size || selectedPlayerIds.has(entrant.id)),
  );
  if (
    tournament.registrationPolicy === "solo_v2" &&
    generationEntrants.length !== room.maxPlayers
  ) {
    throw new ConvexError(
      `Kuota peserta utama harus tepat ${room.maxPlayers}. Saat ini ${generationEntrants.length}.`,
    );
  }
  if (
    new Set(generationEntrants.map((entrant) => entrant.canonicalId)).size !==
    generationEntrants.length
  ) {
    throw new ConvexError("Ada peserta dengan identitas member ganda. Periksa data peserta dulu.");
  }

  const roomPlayerById = new Map(
    tournamentRoomPlayers.map((player) => [String(player._id), player]),
  );
  const eligibleRoomPlayers = generationEntrants
    .map((entrant) => roomPlayerById.get(entrant.id))
    .filter((player): player is Doc<"players"> => player !== undefined);
  const hasPartyPreferences = eligibleRoomPlayers.some(
    (player) => (player.preferredTeammateProfileIds ?? []).length > 0,
  );
  const generationRoomPlayers = hasPartyPreferences
    ? await Promise.all(
        eligibleRoomPlayers.map(async (player) => {
          const clerkUserId = player.clerkUserId;
          if (player.profileId || !clerkUserId) return player;
          const profile = await ctx.db
            .query("profiles")
            .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
            .first();
          return profile ? { ...player, profileId: profile._id } : player;
        }),
      )
    : eligibleRoomPlayers;
  const savedSelections = await ctx.db
    .query("roomCompetitiveSelections")
    .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
    .collect();
  const savedSource = buildCompetitiveTeamInputFromSavedSelection({
    roomId: String(room._id),
    savedSelections: savedSelections.map((row) => ({
      playerId: String(row.playerId),
      selectionStatus: row.selectionStatus,
      roleUsed: row.roleUsed,
      fallbackUsed: row.fallbackUsed,
      mainRoleSnapshot: row.mainRoleSnapshot,
      secondaryRoleSnapshot: row.secondaryRoleSnapshot,
      rankUsed: row.rankUsed,
      rankStars: row.rankStars,
      rankScore: row.rankScore,
      generatedAt: row.generatedAt,
    })),
    players: generationRoomPlayers.map((player) => ({
      _id: String(player._id),
      name: player.name,
      nickname: player.nickname,
      mainRole: player.mainRole,
      secondaryRole: player.secondaryRole,
      rank: player.rank,
      rankStars: player.rankStars,
      status: player.status,
      isValid: player.isValid,
      createdAt: player.createdAt,
      roomId: String(player.roomId ?? room._id),
      profileId: player.profileId ? String(player.profileId) : null,
      preferredTeammateProfileIds: player.preferredTeammateProfileIds?.map(String) ?? [],
    })),
  });
  const sourcePlayers =
    tournament.registrationPolicy === "solo_v2"
      ? fallbackCompetitivePlayers(generationRoomPlayers)
      : savedSource.players.length
        ? savedSource.players
        : fallbackCompetitivePlayers(generationRoomPlayers);
  if (sourcePlayers.length < tournament.teamSize * 2) {
    throw new ConvexError(
      `Minimal ${tournament.teamSize * 2} peserta eligible untuk membuat dua team penuh.`,
    );
  }
  const catalog = await loadActiveTeamCatalog(ctx);
  let generated =
    tournament.registrationPolicy === "solo_v2"
      ? generateTournamentV2Teams(sourcePlayers, catalog)
      : generateBalancedCompetitiveTeams(sourcePlayers, {
          teamSize: tournament.teamSize,
          includeFlex: true,
          includeWaitlist: false,
          catalog,
        });
  if (args.teamAssignments) {
    const reassigned = applyManualTeamAssignments({
      generatedTeams: generated.teams,
      assignments: args.teamAssignments,
      teamSize: tournament.teamSize,
    });
    const warnings = generated.warnings.filter(
      (warning) => warning !== "Score gap antar team masih tinggi.",
    );
    if (reassigned.scoreGap > 250_000) warnings.push("Score gap antar team masih tinggi.");
    warnings.push("Pembagian team diubah manual dan role coverage sudah divalidasi ulang.");
    generated = {
      ...generated,
      ...reassigned,
      warnings: [...new Set(warnings)],
    };
  }
  const fingerprint = JSON.stringify({
    algorithmVersion:
      tournament.registrationPolicy === "solo_v2" ? TOURNAMENT_BALANCE_VERSION : "legacy",
    tournamentId: String(tournament._id),
    revision: tournament.revision,
    capacity: room.maxPlayers,
    regenerate: args.regenerate === true,
    source: sourcePlayers
      .map((player) => [
        player.playerId,
        player.mainRoleSnapshot,
        player.secondaryRoleSnapshot,
        player.rank,
        player.rankStars,
        player.rankScore,
      ])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    teams: generated.teams.map((team) => [
      team.teamIndex,
      team.teamName,
      team.players.map((player) => [player.playerId, player.assignedCompetitiveRole]),
    ]),
  });
  const preview = {
    expectedRevision: tournament.revision,
    fingerprint,
    teamCount: generated.teams.length,
    assignedPlayerCount: generated.teams.reduce((sum, team) => sum + team.players.length, 0),
    averageScore: generated.averageScore,
    scoreGap: generated.scoreGap,
    warnings: generated.warnings,
    teams: generated.teams.map((team) => {
      const identity = catalog[team.teamIndex - 1];
      if (!identity) throw new ConvexError("Identity catalog team tidak ditemukan.");
      return {
        teamIndex: team.teamIndex,
        teamName: team.teamName,
        teamIdentity: snapshotTournamentTeamIdentity(identity),
        totalScore: team.totalScore,
        averageScore: team.averageScore,
        scoreGapFromAverage: team.scoreGapFromAverage,
        roleCoverage: team.roleCoverage,
        players: team.players.map((player) => ({
          playerId: player.playerId,
          displayName: player.name,
          nickname: player.nickname,
          primaryRole: player.mainRole,
          secondaryRole: player.secondaryRoleSnapshot ?? "",
          rank: player.rank,
          rankStars: player.rankStars,
          assignedRole: player.assignedCompetitiveRole,
          fallbackUsed: player.fallbackUsed,
        })),
      };
    }),
  };

  return { tournament, room, existingTeams, catalog, generated, fingerprint, preview };
}
