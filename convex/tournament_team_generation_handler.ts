import { ConvexError, type ObjectType } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import {
  canonicalActor,
  getTournament,
  listParticipants,
  listRoomPlayers,
  listStages,
  registrationProjection,
  writeAudit,
} from "./tournament_api_db";
import {
  buildCompetitiveTeamInputFromSavedSelection,
  generateBalancedCompetitiveTeams,
} from "./competitive_selection";
import { resolveRoomTournamentEntrants } from "./tournament_management_core";
import { tournamentParticipantIdentityKey } from "./tournamentParticipantIdentity";
import { loadActiveTeamCatalog } from "./teams";
import { snapshotTournamentTeamIdentity } from "./tournamentTeamIdentity";
import { fallbackCompetitivePlayers } from "./tournament_team_helpers";
import { parseParticipantMode } from "./tournament_api_validation";
import { generateTeamsArgs } from "./tournament_team_generation_args";

type GenerateTeamsArgs = ObjectType<typeof generateTeamsArgs>;

export async function generateTeamsHandler(ctx: MutationCtx, args: GenerateTeamsArgs) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const tournament = await getTournament(ctx, args.tournamentId);
  if (parseParticipantMode(tournament.participantMode) !== "team") {
    throw new ConvexError("Generate Team hanya tersedia untuk tournament team.");
  }
  if (tournament.status !== "registration_closed") {
    throw new ConvexError("Tutup pendaftaran tournament sebelum membuat team.");
  }
  const stages = await listStages(ctx, tournament._id);
  if (
    stages.some((stage: any) => ["ready", "active", "completed", "locked"].includes(stage.status))
  ) {
    throw new ConvexError("Team terkunci setelah stage diterapkan.");
  }
  const room: any = await ctx.db.get(tournament.roomId);
  if (!room) throw new ConvexError("Room tidak ditemukan.");
  if (registrationProjection(room).state !== "closed") {
    throw new ConvexError("Tutup pendaftaran room sebelum membuat team.");
  }
  const roomPlayers = await listRoomPlayers(ctx, room);
  const existing = await listParticipants(ctx, tournament._id);
  const existingTeams = existing.filter((participant: any) => participant.sourceType === "team");
  if (
    existingTeams.some((participant: any) => participant.status === "selected") &&
    !args.regenerate
  ) {
    throw new ConvexError("Team sudah tersedia. Gunakan Review Team untuk memeriksanya.");
  }
  if (args.regenerate) {
    const matches = await ctx.db
      .query("tournamentMatches")
      .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id))
      .collect();
    if (matches.length > 0) {
      throw new ConvexError("Hapus atau selesaikan draft bracket sebelum regenerate team.");
    }
  }

  const selectedPlayerIds = new Set(
    existing
      .filter(
        (participant: any) =>
          participant.sourceType === "player" &&
          participant.status === "selected" &&
          participant.sourcePlayerId,
      )
      .map((participant: any) => String(participant.sourcePlayerId)),
  );
  const roomEntrants = resolveRoomTournamentEntrants({
    participantMode: "team",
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
    participants: existing.map((participant: any) => ({
      sourcePlayerId: participant.sourcePlayerId ? String(participant.sourcePlayerId) : undefined,
      sourceTeamName: participant.sourceTeamName,
      status: participant.status,
    })),
  });
  const generationEntrants = roomEntrants.filter(
    (entrant) => entrant.eligible && (!selectedPlayerIds.size || selectedPlayerIds.has(entrant.id)),
  );
  if (
    new Set(generationEntrants.map((entrant) => entrant.canonicalId)).size !==
    generationEntrants.length
  ) {
    throw new ConvexError("Ada peserta dengan identitas member ganda. Periksa data peserta dulu.");
  }
  const roomPlayerById = new Map(roomPlayers.map((player: any) => [String(player._id), player]));
  const eligibleRoomPlayers = generationEntrants
    .map((entrant) => roomPlayerById.get(entrant.id))
    .filter(Boolean);
  const hasPartyPreferences = eligibleRoomPlayers.some(
    (player) => (player.preferredTeammateProfileIds ?? []).length > 0,
  );
  const generationRoomPlayers = hasPartyPreferences
    ? await Promise.all(
        eligibleRoomPlayers.map(async (player) => {
          if (player.profileId || !player.clerkUserId) return player;
          const profile = await ctx.db
            .query("profiles")
            .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", player.clerkUserId))
            .first();
          return profile ? { ...player, profileId: profile._id } : player;
        }),
      )
    : eligibleRoomPlayers;
  const savedSelections = await ctx.db
    .query("roomCompetitiveSelections")
    .withIndex("by_roomId", (q: any) => q.eq("roomId", room._id))
    .collect();
  const savedSource = buildCompetitiveTeamInputFromSavedSelection({
    roomId: String(room._id),
    savedSelections: savedSelections.map((row: any) => ({
      playerId: String(row.playerId),
      selectionStatus: row.selectionStatus,
      roleUsed: row.roleUsed,
      fallbackUsed: row.fallbackUsed,
      mainRoleSnapshot: row.mainRoleSnapshot,
      secondaryRoleSnapshot: row.secondaryRoleSnapshot,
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
  const sourcePlayers = savedSource.players.length
    ? savedSource.players
    : fallbackCompetitivePlayers(generationRoomPlayers);
  if (sourcePlayers.length < tournament.teamSize * 2) {
    throw new ConvexError(
      `Minimal ${tournament.teamSize * 2} peserta eligible untuk membuat dua team penuh.`,
    );
  }
  const catalog = await loadActiveTeamCatalog(ctx);
  const generated = generateBalancedCompetitiveTeams(sourcePlayers, {
    teamSize: tournament.teamSize,
    includeFlex: true,
    includeWaitlist: false,
    catalog,
  });
  const now = Date.now();
  const existingBySource = new Map(
    existingTeams.map((participant: any) => [
      String(participant.sourceTeamName ?? "")
        .trim()
        .toLowerCase(),
      participant,
    ]),
  );
  for (const participant of existingTeams) {
    if (participant.status === "reserve") continue;
    await ctx.db.patch(participant._id, { status: "reserve", seed: undefined, updatedAt: now });
  }
  for (const team of generated.teams) {
    const key = team.teamName.toLowerCase();
    const catalogTeam = catalog[team.teamIndex - 1];
    if (!catalogTeam) throw new ConvexError("Identity catalog team tidak ditemukan.");
    const fields = {
      sourceType: "team",
      sourceTeamName: team.teamName,
      displayName: team.teamName,
      nameSource: "catalog",
      catalogIdentity: snapshotTournamentTeamIdentity(catalogTeam),
      status: "selected",
      seed: team.teamIndex,
      rosterPlayerIds: team.players.map((player) => player.playerId as Id<"players">),
      rosterRoleAssignments: team.players.map((player) => ({
        playerId: player.playerId as Id<"players">,
        assignedRole: player.assignedCompetitiveRole,
        fallbackUsed: player.fallbackUsed,
      })),
      updatedAt: now,
    };
    const current = existingBySource.get(key);
    if (current) await ctx.db.patch(current._id, fields);
    else {
      await ctx.db.insert("tournamentParticipants", {
        tournamentId: tournament._id,
        ...fields,
        createdAt: now,
      });
    }
  }
  const actor = await canonicalActor(ctx, session);
  const revision = tournament.revision + 1;
  await ctx.db.patch(tournament._id, { revision, updatedAt: now, updatedBy: actor });
  await writeAudit(ctx, {
    roomId: room._id,
    tournamentId: tournament._id,
    actor,
    action: "tournament.teams.generate",
    after: JSON.stringify({
      teamCount: generated.teams.length,
      playerCount: sourcePlayers.length,
    }),
  });
  return {
    revision,
    teamCount: generated.teams.length,
    assignedPlayerCount: generated.teams.reduce((sum, team) => sum + team.players.length, 0),
    warnings: generated.warnings,
  };
}
