import { ConvexError } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { memberNickname, resolvePublicDisplayName, toPreferredTeammateRow } from "./dataStrip";
import { registrationError } from "./room_registration";
import { effectiveTeamJoinEnabled } from "./roomJoinPolicy";
import { registrationProjection } from "./tournament_api_db";
import { resolveTournamentTeamIdentity } from "./tournamentTeamIdentity";

export const ACTIVE_TOURNAMENT_ORDER = [
  "ongoing",
  "ready",
  "registration_closed",
  "registration_open",
  "draft",
] as const;

export function memberProfileProjection(profile: any) {
  return {
    whatsappName: profile.whatsappName,
    ingameNickname: memberNickname(profile),
    mainRole: profile.mainRole,
    currentRank: profile.currentRank,
  };
}

/** What this profile still lacks for solo tournament registration, or null when it can register. */
export function soloRegistrationBlocker(profile: any): string | null {
  if (!profile.secondaryRole?.trim()) {
    return "Lengkapi secondary role sebelum mendaftar turnamen.";
  }
  const stars = profile.currentRankStars;
  if (isMythicRank(profile.currentRank) && !(Number.isInteger(stars) && stars >= 0)) {
    return "Lengkapi jumlah rank star sebelum mendaftar turnamen.";
  }
  return null;
}

export function normalizeTournamentMemberValue(value: string) {
  return value.trim().toLowerCase();
}

export function mapProfileRole(role?: string): string {
  switch ((role ?? "").trim()) {
    case "EXP":
      return "Explaner";
    case "Mid":
      return "Midlaner";
    case "Jungle":
      return "Jungler";
    case "Gold":
      return "Goldlaner";
    case "Roam":
      return "Roamer";
    default:
      return "Flex";
  }
}

export function isMythicRank(rank?: string): boolean {
  return (
    rank === "Mythic" ||
    rank === "Mythical Honor" ||
    rank === "Mythical Glory" ||
    rank === "Mythical Immortal"
  );
}

function rankStarsFromProfile(profile: any): number | undefined {
  if (!isMythicRank(profile.currentRank)) return undefined;
  const stars = profile.currentRankStars;
  return Number.isInteger(stars) && stars >= 0 && stars <= 9999 ? stars : 0;
}

export async function assertEditablePlayer(
  ctx: MutationCtx,
  roomId: Id<"rooms">,
  player: Doc<"players">,
) {
  if ((player.teamName ?? "").trim()) {
    throw new ConvexError("Team lu sudah dibentuk. Kalau mau ubah, hubungi admin.");
  }
  const tournaments = await ctx.db
    .query("tournaments")
    .withIndex("by_roomId", (q) => q.eq("roomId", roomId))
    .collect();
  for (const tournament of tournaments) {
    const participants = await ctx.db
      .query("tournamentParticipants")
      .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
      .collect();
    if (
      participants.some(
        (participant) =>
          participant.sourceType === "team" &&
          participant.status === "selected" &&
          (participant.rosterPlayerIds ?? []).some(
            (playerId) => String(playerId) === String(player._id),
          ),
      )
    ) {
      throw new ConvexError("Team lu sudah dibentuk. Kalau mau ubah, hubungi admin.");
    }
  }
}

export function tournamentRegistrationOpen(tournament: any, room: any) {
  const registrationStartsAt = room?.registrationStartsAt
    ? new Date(room.registrationStartsAt).getTime()
    : Number.NaN;
  return (
    Boolean(room) &&
    room.status === "Open" &&
    (room.registrationStartsAt === undefined ||
      (Number.isFinite(registrationStartsAt) && registrationStartsAt <= Date.now())) &&
    (!tournament || tournament.status === "registration_open") &&
    registrationProjection(room).state === "open"
  );
}

export function assertTournamentRegistrationOpen(tournament: any) {
  if (tournament && tournament.status !== "registration_open") {
    registrationError(
      "REGISTRATION_CLOSED",
      "Pendaftaran turnamen belum dibuka atau sudah ditutup.",
    );
  }
}

export function partyAllowed(
  tournamentMode: string | null,
  room: { teamJoinEnabled?: boolean } | null,
  canRegister: boolean,
) {
  return (
    tournamentMode === "team" && room !== null && canRegister && effectiveTeamJoinEnabled(room)
  );
}

export async function getTournamentRoom(ctx: any, roomId: string) {
  const room = await ctx.db.get(roomId);
  if (!room) throw new ConvexError("Room turney tidak ditemukan.");
  return room;
}

export async function findOwnedPlayer(
  ctx: any,
  roomId: string,
  clerkUserId: string,
  profileId?: string,
) {
  const byClerk = await ctx.db
    .query("players")
    .withIndex("by_roomId_clerkUserId", (q: any) =>
      q.eq("roomId", roomId).eq("clerkUserId", clerkUserId),
    )
    .first();
  if (byClerk || !profileId) return byClerk;
  const byProfile = await ctx.db
    .query("players")
    .withIndex("by_roomId", (q: any) => q.eq("roomId", roomId))
    .collect();
  return byProfile.find((player: any) => String(player.profileId ?? "") === String(profileId));
}

export async function latestTournamentForRoom(ctx: any, roomId: string) {
  const tournaments = await ctx.db
    .query("tournaments")
    .withIndex("by_roomId", (q: any) => q.eq("roomId", roomId))
    .collect();
  return tournaments
    .filter((tournament: any) => tournament.status !== "archived")
    .sort((a: any, b: any) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0];
}

export function assignedTournamentRole(team: any, playerId: any): string | null {
  return (
    team.rosterRoleAssignments?.find(
      (assignment: any) => String(assignment.playerId) === String(playerId),
    )?.assignedRole ?? null
  );
}

export async function projectMyTournamentTeam(ctx: any, room: any, tournament: any, player: any) {
  if (!tournament || tournament.participantMode !== "team" || !player) return null;
  if (tournament.registrationPolicy === "solo_v2" && tournament.rosterStatus !== "locked") {
    return null;
  }
  const participants = await ctx.db
    .query("tournamentParticipants")
    .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id))
    .collect();
  const team = participants.find(
    (participant: any) =>
      participant.sourceType === "team" &&
      participant.status === "selected" &&
      (participant.rosterPlayerIds ?? []).some(
        (playerId: any) => String(playerId) === String(player._id),
      ),
  );
  if (!team) return null;

  const roleAssignments = (team.rosterRoleAssignments ?? []) as Array<{
    playerId: unknown;
    assignedRole: string;
    fallbackUsed: boolean;
  }>;
  const roleAssignmentsByPlayerId = new Map(
    roleAssignments.map((assignment) => [String(assignment.playerId), assignment] as const),
  );
  type RosterSnapshot = NonNullable<Doc<"tournamentParticipants">["rosterSnapshots"]>[number];
  const rosterSnapshotsByPlayerId = new Map<string, RosterSnapshot>(
    (team.rosterSnapshots ?? []).map(
      (snapshot: RosterSnapshot) => [String(snapshot.playerId), snapshot] as const,
    ),
  );
  const roster = (
    await Promise.all(
      (team.rosterPlayerIds ?? []).map(async (playerId: any) => {
        const rosterPlayer = await ctx.db.get(playerId);
        if (!rosterPlayer) return null;
        if (rosterPlayer.roomId !== room._id && rosterPlayer.roomCode !== room.roomCode) {
          return null;
        }
        const snapshot = rosterSnapshotsByPlayerId.get(String(rosterPlayer._id));
        const roleAssignment = roleAssignmentsByPlayerId.get(String(rosterPlayer._id));
        if (snapshot) {
          return {
            playerId: String(snapshot.playerId),
            displayName: snapshot.nickname || snapshot.displayName,
            nickname: snapshot.nickname,
            primaryRole: snapshot.primaryRole,
            secondaryRole: snapshot.secondaryRole,
            rank: snapshot.rank,
            rankStars: snapshot.rankStars,
            assignedRole: snapshot.assignedRole,
            fallbackUsed: snapshot.fallbackUsed,
            isCurrentMember: String(rosterPlayer._id) === String(player._id),
            isCaptain: String(rosterPlayer._id) === String(team.captainPlayerId),
          };
        }
        return {
          playerId: String(rosterPlayer._id),
          displayName: resolvePublicDisplayName({
            approvedNickname: rosterPlayer.nickname,
            legacyDisplayName: rosterPlayer.name,
          }),
          isCurrentMember: String(rosterPlayer._id) === String(player._id),
          isCaptain: String(rosterPlayer._id) === String(team.captainPlayerId),
          assignedRole: roleAssignment?.assignedRole ?? null,
          ...(roleAssignment ? { fallbackUsed: roleAssignment.fallbackUsed ?? false } : {}),
        };
      }),
    )
  ).filter(Boolean);
  const catalogIdentity = resolveTournamentTeamIdentity(team);
  return {
    tournamentId: String(tournament._id),
    roomId: String(room._id),
    teamId: String(team._id),
    // The admin-published name wins, as in the public bracket.
    teamName: team.displayName?.trim() || catalogIdentity?.name || "Team",
    catalogIdentity,
    rosterCount: roster.length,
    teamSize: tournament.teamSize,
    rosterReady: roster.length >= tournament.teamSize,
    roster,
  };
}

export function assertExpectedLifecycle(
  existing: { isValid?: boolean } | null,
  expectedActive: boolean | undefined,
) {
  if (expectedActive === undefined) return;
  if (!existing || existing.isValid !== expectedActive) {
    registrationError(
      "INVALID_REGISTRATION_STATE",
      "Status pendaftaran sudah berubah. Muat ulang lalu coba lagi.",
    );
  }
}

export async function hasAmbiguousNicknameRow(ctx: any, roomId: string, nickname: string) {
  const roomPlayers = await ctx.db
    .query("players")
    .withIndex("by_roomId", (q: any) => q.eq("roomId", roomId))
    .collect();
  const nick = normalizeTournamentMemberValue(nickname);
  return roomPlayers.some(
    (player: any) => normalizeTournamentMemberValue(player.nickname) === nick,
  );
}

export function playerPatchFromProfile(profile: any, mode: "solo" | "party") {
  const nickname = resolvePublicDisplayName({
    approvedNickname: profile.ingameNickname,
    plpUsername: profile.plpUsername,
    displayName: profile.displayName,
  });
  const name = resolvePublicDisplayName({
    approvedNickname: profile.ingameNicknameDisplay,
    plpUsername: profile.plpUsername,
    displayName: profile.displayName,
    legacyDisplayName: nickname,
  });
  return {
    name,
    nickname,
    mainRole: mapProfileRole(profile.mainRole),
    secondaryRole: profile.secondaryRole ? mapProfileRole(profile.secondaryRole) : "",
    rank: profile.currentRank,
    rankStars: rankStarsFromProfile(profile),
    status: "Ready",
    isValid: true,
    clerkUserId: profile.clerkUserId,
    profileId: profile._id,
    participationMode: mode,
    registeredTeamName: undefined,
    isCaptain: undefined,
    updatedAt: Date.now(),
  };
}

export async function hydratePreferredTeammates(ctx: any, ids: string[] | undefined) {
  if (!ids || ids.length === 0) return [];
  const rows = [];
  for (const id of ids) {
    const profile = await ctx.db.get(id);
    if (!profile) continue;
    rows.push(toPreferredTeammateRow(profile));
  }
  return rows;
}
