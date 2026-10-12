import { ConvexError } from "convex/values";
import { findBrandedTeamByName } from "../src/lib/branded-teams";
import {
  COMPETITIVE_CORE_ROLES,
  cleanRankStars,
  getFinalCompetitiveRankScore,
  getCompetitiveRankScore,
  type CompetitiveTeamSourcePlayer,
} from "./competitive_selection";
import { listParticipants, listRoomPlayers, type DbCtx } from "./tournament_api_db";

export function activeRoomTeamName(player: any): string | undefined {
  return player.teamName?.trim() || player.registeredTeamName?.trim() || undefined;
}
export function safeTournamentRosterMember(
  player: any,
  roleAssignment?: { assignedRole?: string; fallbackUsed?: boolean },
) {
  return {
    displayName: player.name?.trim() || player.nickname?.trim() || "Member PLP",
    nickname: player.nickname?.trim() || "",
    assignedRole: roleAssignment?.assignedRole ?? null,
    ...(roleAssignment ? { fallbackUsed: roleAssignment.fallbackUsed ?? false } : {}),
    primaryRole: player.mainRole?.trim() || "",
    secondaryRole: player.secondaryRole?.trim() || "",
    rank: player.rank?.trim() || "",
    ...(typeof player.rankStars === "number" ? { rankStars: player.rankStars } : {}),
  };
}
export function teamRoster(roomPlayers: any[], sourceTeamName: string): any[] {
  const key = sourceTeamName.trim().toLowerCase();
  return roomPlayers
    .filter((player) => activeRoomTeamName(player)?.toLowerCase() === key)
    .sort(
      (a, b) =>
        Number(Boolean(b.isCaptain)) - Number(Boolean(a.isCaptain)) ||
        (a.createdAt ?? 0) - (b.createdAt ?? 0) ||
        String(a._id).localeCompare(String(b._id)),
    );
}
export function generatedTeamDisplayName(
  roster: any[],
  used: Set<string>,
  position: number,
): string {
  const captain = roster[0];
  const captainName = captain?.nickname?.trim() || captain?.name?.trim();
  const safeCaptain =
    captainName && !/^[a-z]$/i.test(captainName) ? captainName : `Tournament ${position}`;
  const base = `Tim ${safeCaptain}`;
  let candidate = base;
  let suffix = 2;
  while (used.has(candidate.toLowerCase())) candidate = `${base} ${suffix++}`;
  used.add(candidate.toLowerCase());
  return candidate;
}
export async function teamNameRegenerationPlan(ctx: DbCtx, tournament: any) {
  const room = await ctx.db.get(tournament.roomId);
  if (!room) throw new ConvexError("Room tournament tidak ditemukan.");
  const roomPlayers = await listRoomPlayers(ctx, room);
  const participants = (await listParticipants(ctx, tournament._id)).filter(
    (participant: any) => participant.sourceType === "team",
  );
  const used = new Set(
    participants
      .filter((participant: any) => ["registered", "admin"].includes(participant.nameSource))
      .map((participant: any) => participant.displayName.trim().toLowerCase()),
  );
  const changes = [];
  for (let index = 0; index < participants.length; index++) {
    const participant = participants[index];
    const sourceTeamName = participant.sourceTeamName?.trim();
    if (!sourceTeamName || participant.nameSource === "admin") continue;
    const roster = teamRoster(roomPlayers, sourceTeamName);
    const registered = roster.some(
      (player) => player.registeredTeamName?.trim().toLowerCase() === sourceTeamName.toLowerCase(),
    );
    if (registered || participant.nameSource === "registered") {
      used.add(participant.displayName.trim().toLowerCase());
      continue;
    }
    const catalogIdentity = findBrandedTeamByName(sourceTeamName);
    const newName =
      catalogIdentity.index > 0
        ? catalogIdentity.name
        : generatedTeamDisplayName(roster, used, index + 1);
    used.add(newName.trim().toLowerCase());
    if (participant.displayName === newName) continue;
    changes.push({
      participantId: participant._id,
      oldName: participant.displayName,
      newName,
      rosterCount: roster.length,
      seed: participant.seed,
    });
  }
  return { room, participants, changes };
}
export function fallbackCompetitivePlayers(roomPlayers: any[]): CompetitiveTeamSourcePlayer[] {
  const candidates: Array<
    CompetitiveTeamSourcePlayer & { profileId?: string; preferredProfileIds: string[] }
  > = roomPlayers
    .filter(
      (player) =>
        player.isValid !== false && !["Batal", "No-show", "Cadangan"].includes(player.status),
    )
    .map((player) => {
      const mainRole =
        typeof player.mainRole === "string" ? player.mainRole.trim().slice(0, 40) : "";
      const secondaryRole =
        typeof player.secondaryRole === "string" ? player.secondaryRole.trim().slice(0, 40) : "";
      const mainRoleIsCompetitive = (COMPETITIVE_CORE_ROLES as readonly string[]).includes(
        mainRole,
      );
      const secondaryRoleIsCompetitive = (COMPETITIVE_CORE_ROLES as readonly string[]).includes(
        secondaryRole,
      );
      const competitiveRole = mainRoleIsCompetitive
        ? mainRole
        : secondaryRoleIsCompetitive
          ? secondaryRole
          : "Flex";
      const rank = typeof player.rank === "string" ? player.rank.trim().slice(0, 80) : "";
      const rankStars = cleanRankStars(player.rankStars, rank || null);
      const rankScore = getFinalCompetitiveRankScore(getCompetitiveRankScore(rank) ?? 0, rankStars);
      return {
        playerId: String(player._id),
        profileId: player.profileId ? String(player.profileId) : undefined,
        preferredProfileIds: (player.preferredTeammateProfileIds ?? []).map((id: unknown) =>
          String(id),
        ),
        name: player.name?.trim() ?? "",
        nickname: player.nickname?.trim() ?? "",
        mainRole,
        competitiveRole,
        fallbackUsed: competitiveRole !== mainRole,
        mainRoleSnapshot: mainRole || null,
        secondaryRoleSnapshot: player.secondaryRole?.trim() || null,
        rank,
        rankStars,
        rankScore,
        createdAt:
          typeof player.createdAt === "number" ? player.createdAt : Number.MAX_SAFE_INTEGER,
      };
    })
    .filter((player) => player.playerId && player.name && player.nickname);
  const playerIdByProfileId = new Map<string, string>(
    candidates
      .filter((player) => player.profileId)
      .map((player) => [player.profileId as string, player.playerId]),
  );

  return candidates.map(
    ({ profileId, preferredProfileIds, ...player }): CompetitiveTeamSourcePlayer => {
      const preferredTeammatePlayerIds = Array.from(
        new Set<string>(
          preferredProfileIds
            .map((profileId) => playerIdByProfileId.get(profileId))
            .filter((playerId): playerId is string =>
              Boolean(playerId && playerId !== player.playerId),
            ),
        ),
      );
      return preferredTeammatePlayerIds.length ? { ...player, preferredTeammatePlayerIds } : player;
    },
  );
}
