// Logged-in tournament participation flow.
//
// This is a compatibility layer over the existing `players` table because
// admin Split Team, bracket generation, substitutes, and public rosters already
// use `players` as the room participant source of truth.

import { ConvexError, v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { mutation, query } from "./_generated/server";
import type { MutationCtx } from "./_generated/server";
import {
  isEligibleMemberProfile,
  MEMBER_ELIGIBILITY_ERROR,
  requireRoomEligibleMemberProfile,
} from "./authz";
import {
  resolvePublicDisplayName,
  toPreferredTeammateRow,
  toSafeMemberPickerOption,
} from "./dataStrip";
import {
  assertRoomRegistrationAllowed,
  registrationError,
  resolveOwnedRegistrationTransition,
} from "./room_registration";
import { effectiveTeamJoinEnabled } from "./roomJoinPolicy";
import { registrationProjection } from "./tournament_api_db";
import { resolveTournamentTeamIdentity } from "./tournamentTeamIdentity";

const MAX_PREFERRED_TEAMMATES = 4;
const ACTIVE_TOURNAMENT_ORDER = [
  "ongoing",
  "ready",
  "registration_closed",
  "registration_open",
  "draft",
] as const;

function memberProfileProjection(profile: any) {
  return {
    whatsappName: profile.whatsappName,
    ingameNickname: profile.ingameNickname,
    mainRole: profile.mainRole,
    currentRank: profile.currentRank,
  };
}

function normalize(value: string) {
  return value.trim().toLowerCase();
}

function mapProfileRole(role?: string): string {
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

function isMythicRank(rank?: string): boolean {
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

async function assertEditablePlayer(ctx: MutationCtx, roomId: Id<"rooms">, player: Doc<"players">) {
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

function partyAllowed(tournamentMode: string | null, room: { teamJoinEnabled?: boolean } | null) {
  return tournamentMode === "team" && room !== null && effectiveTeamJoinEnabled(room);
}

async function getRoom(ctx: any, roomId: string) {
  const room = await ctx.db.get(roomId);
  if (!room) throw new ConvexError("Room turney tidak ditemukan.");
  return room;
}

async function findOwnedPlayer(ctx: any, roomId: string, clerkUserId: string, profileId?: string) {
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

async function latestTournamentForRoom(ctx: any, roomId: string) {
  const tournaments = await ctx.db
    .query("tournaments")
    .withIndex("by_roomId", (q: any) => q.eq("roomId", roomId))
    .collect();
  return tournaments
    .filter((tournament: any) => tournament.status !== "archived")
    .sort((a: any, b: any) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0];
}

async function projectMyTournamentTeam(ctx: any, room: any, tournament: any, player: any) {
  if (!tournament || tournament.participantMode !== "team" || !player) return null;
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

  const roster = (
    await Promise.all(
      (team.rosterPlayerIds ?? []).map(async (playerId: any) => {
        const rosterPlayer = await ctx.db.get(playerId);
        if (!rosterPlayer) return null;
        if (rosterPlayer.roomId !== room._id && rosterPlayer.roomCode !== room.roomCode) {
          return null;
        }
        return {
          displayName: resolvePublicDisplayName({
            approvedNickname: rosterPlayer.nickname,
            legacyDisplayName: rosterPlayer.name,
          }),
          isCurrentMember: String(rosterPlayer._id) === String(player._id),
        };
      }),
    )
  ).filter(Boolean);
  const catalogIdentity = resolveTournamentTeamIdentity(team);
  return {
    tournamentId: String(tournament._id),
    roomId: String(room._id),
    teamId: String(team._id),
    teamName: catalogIdentity?.name ?? team.displayName?.trim() ?? "Team",
    catalogIdentity,
    rosterCount: roster.length,
    teamSize: tournament.teamSize,
    rosterReady: roster.length >= tournament.teamSize,
    roster,
  };
}

function assertExpectedLifecycle(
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

async function hasAmbiguousNicknameRow(ctx: any, roomId: string, nickname: string) {
  const roomPlayers = await ctx.db
    .query("players")
    .withIndex("by_roomId", (q: any) => q.eq("roomId", roomId))
    .collect();
  const nick = normalize(nickname);
  return roomPlayers.some((player: any) => normalize(player.nickname) === nick);
}

function playerPatchFromProfile(profile: any, mode: "solo" | "party") {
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

async function hydratePreferredTeammates(ctx: any, ids: string[] | undefined) {
  if (!ids || ids.length === 0) return [];
  const rows = [];
  for (const id of ids) {
    const profile = await ctx.db.get(id);
    if (!profile) continue;
    rows.push(toPreferredTeammateRow(profile));
  }
  return rows;
}

export const getMyTournamentParticipation = query({
  args: { clerkUserId: v.optional(v.string()), roomId: v.id("rooms") },
  handler: async (ctx, { roomId }) => {
    const profile = await requireRoomEligibleMemberProfile(ctx);
    const memberProfile = memberProfileProjection(profile);
    const room = await ctx.db.get(roomId);
    const tournament = room ? await latestTournamentForRoom(ctx, roomId) : undefined;
    const tournamentMode =
      tournament?.participantMode === "team" || tournament?.participantMode === "individual"
        ? tournament.participantMode
        : null;

    const participant = await findOwnedPlayer(ctx, roomId, profile.clerkUserId, profile._id);
    if (!participant) {
      return {
        isLoggedIn: true,
        memberProfile,
        participant: null,
        preferredTeammates: [],
        assignedTeam: null,
        team: null,
        tournamentId: tournament ? String(tournament._id) : undefined,
        tournamentMode,
        participationMode: null,
        status: "not_joined",
        canEdit: true,
        canLeave: false,
        // Legacy room toggles may default ON, but party mode also requires a team tournament.
        teamJoinEnabled: partyAllowed(tournamentMode, room),
      };
    }

    const teamMode = tournamentMode === "team";
    const active = participant.isValid !== false;
    const team =
      teamMode && active && room
        ? await projectMyTournamentTeam(ctx, room, tournament, participant)
        : null;
    const assignedTeam =
      teamMode && active ? (team?.teamName ?? ((participant.teamName ?? "").trim() || null)) : null;
    const preferredTeammates = await hydratePreferredTeammates(
      ctx,
      participant.preferredTeammateProfileIds,
    );
    const mode = teamMode && participant.participationMode === "party" ? "party" : "solo";
    return {
      isLoggedIn: true,
      memberProfile,
      participant: { isValid: participant.isValid },
      preferredTeammates,
      assignedTeam,
      team,
      tournamentId: tournament ? String(tournament._id) : undefined,
      tournamentMode,
      participationMode: mode,
      status: assignedTeam ? "assigned" : active ? "joined" : "cancelled",
      canEdit: active && !assignedTeam,
      canLeave: active && !assignedTeam,
      // Legacy room toggles may default ON, but party mode also requires a team tournament.
      teamJoinEnabled: partyAllowed(tournamentMode, room),
    };
  },
});

export const listMyActiveTournamentParticipations = query({
  args: {},
  handler: async (ctx) => {
    const profile = await requireRoomEligibleMemberProfile(ctx);
    const [byClerk, byProfile] = await Promise.all([
      ctx.db
        .query("players")
        .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", profile.clerkUserId))
        .collect(),
      ctx.db
        .query("players")
        .withIndex("by_profileId", (q) => q.eq("profileId", profile._id))
        .collect(),
    ]);
    const playerRows = Array.from(
      new Map(
        [...byClerk, ...byProfile].map((player) => [String(player._id), player] as const),
      ).values(),
    )
      .filter(
        (player) =>
          player.isValid !== false &&
          !["Batal", "No-show", "Cadangan"].includes(player.status ?? ""),
      )
      .sort(
        (a, b) =>
          (a.createdAt ?? 0) - (b.createdAt ?? 0) || String(a._id).localeCompare(String(b._id)),
      );
    const playersByRoom = new Map<
      string,
      Array<{ player: (typeof playerRows)[number]; room: Doc<"rooms"> }>
    >();
    for (const player of playerRows) {
      const legacyRoomCode = player.roomCode;
      const room = player.roomId
        ? await ctx.db.get(player.roomId)
        : legacyRoomCode
          ? await ctx.db
              .query("rooms")
              .withIndex("by_roomCode", (q) => q.eq("roomCode", legacyRoomCode))
              .first()
          : null;
      if (!room) continue;
      const key = String(room._id);
      playersByRoom.set(key, [...(playersByRoom.get(key) ?? []), { player, room }]);
    }

    const result: Array<{
      tournamentId: string;
      tournamentName: string;
      tournamentStatus: string;
      roomId: string;
      roomCode: string;
      roomTitle: string;
      participantMode: "individual" | "team";
      participationMode: "solo" | "party";
      registrationStatus: string;
      registrationDeadline: string | null;
      teamAssignmentState: "not_applicable" | "waiting" | "assigned";
      status: "joined" | "assigned";
      team: {
        teamId: string;
        teamName: string;
        logoSrc: string | null;
        catalogIdentity: {
          key: string;
          name: string;
          code: string;
          accent: string;
          logoSrc: string;
        } | null;
        assignedRole: null;
        rosterCount: number;
        rosterReady: boolean;
      } | null;
    }> = [];
    for (const registrations of playersByRoom.values()) {
      // Multiple active rows for the same member and room are ambiguous; never project both.
      if (registrations.length !== 1) continue;
      const { player, room } = registrations[0];
      const tournaments = await ctx.db
        .query("tournaments")
        .withIndex("by_roomId", (q) => q.eq("roomId", room._id))
        .collect();
      for (const tournament of tournaments) {
        if (!(ACTIVE_TOURNAMENT_ORDER as readonly string[]).includes(tournament.status)) continue;
        const participantMode =
          tournament.participantMode === "individual" || tournament.participantMode === "team"
            ? tournament.participantMode
            : null;
        if (!participantMode) continue;

        let team: Doc<"tournamentParticipants"> | null = null;
        if (participantMode === "team") {
          const participants = await ctx.db
            .query("tournamentParticipants")
            .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
            .collect();
          team =
            participants
              .filter(
                (participant) =>
                  participant.sourceType === "team" &&
                  participant.status === "selected" &&
                  (participant.rosterPlayerIds ?? []).some(
                    (playerId) => String(playerId) === String(player._id),
                  ),
              )
              .sort(
                (a, b) =>
                  (a.seed ?? Number.MAX_SAFE_INTEGER) - (b.seed ?? Number.MAX_SAFE_INTEGER) ||
                  String(a._id).localeCompare(String(b._id)),
              )[0] ?? null;
        }

        const registration = registrationProjection(room);
        let teamProjection: (typeof result)[number]["team"] = null;
        if (team) {
          const rosterIds = team.rosterPlayerIds ?? [];
          const roster = await Promise.all(rosterIds.map((id) => ctx.db.get(id)));
          const validRosterCount = roster.filter(
            (row) =>
              row &&
              (row.roomId === room._id || row.roomCode === room.roomCode) &&
              row.isValid !== false &&
              !["Batal", "No-show", "Cadangan"].includes(row.status ?? ""),
          ).length;
          const identity = team.catalogIdentity?.key
            ? {
                key: team.catalogIdentity.key,
                name: team.catalogIdentity.name,
                code: team.catalogIdentity.code,
                accent: team.catalogIdentity.accent,
                logoSrc: team.catalogIdentity.logoSrc,
              }
            : null;
          teamProjection = {
            teamId: String(team._id),
            teamName:
              identity?.name ?? team.displayName?.trim() ?? team.sourceTeamName?.trim() ?? "Team",
            logoSrc: identity?.logoSrc ?? null,
            catalogIdentity: identity,
            assignedRole: null,
            rosterCount: validRosterCount,
            rosterReady:
              rosterIds.length === tournament.teamSize &&
              new Set(rosterIds).size === rosterIds.length &&
              validRosterCount === tournament.teamSize,
          };
        }
        result.push({
          tournamentId: String(tournament._id),
          tournamentName: tournament.name,
          tournamentStatus: tournament.status,
          roomId: String(room._id),
          roomCode: room.roomCode,
          roomTitle: room.title,
          participantMode,
          participationMode:
            participantMode === "team" && player.participationMode === "party" ? "party" : "solo",
          registrationStatus: registration.state,
          registrationDeadline: registration.autoCloseAt ?? room.registrationDeadlineAt ?? null,
          teamAssignmentState:
            participantMode === "individual" ? "not_applicable" : team ? "assigned" : "waiting",
          status: team ? "assigned" : "joined",
          team: teamProjection,
        });
      }
    }
    return result.sort((a, b) => {
      const order =
        ACTIVE_TOURNAMENT_ORDER.indexOf(
          a.tournamentStatus as (typeof ACTIVE_TOURNAMENT_ORDER)[number],
        ) -
        ACTIVE_TOURNAMENT_ORDER.indexOf(
          b.tournamentStatus as (typeof ACTIVE_TOURNAMENT_ORDER)[number],
        );
      return (
        order ||
        a.tournamentName.localeCompare(b.tournamentName) ||
        a.tournamentId.localeCompare(b.tournamentId)
      );
    });
  },
});

export const listMemberPickerOptions = query({
  args: {
    clerkUserId: v.string(),
    roomId: v.id("rooms"),
    search: v.optional(v.string()),
  },
  handler: async (ctx, { roomId, search }) => {
    const current = await requireRoomEligibleMemberProfile(ctx);
    const term = normalize(search ?? "");
    const profiles = await ctx.db.query("profiles").collect();
    const roomPlayers = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", roomId))
      .collect();
    const ownedPlayer = roomPlayers.find((player) => player.clerkUserId === current.clerkUserId);
    const joinedByClerk = new Set(
      roomPlayers.filter((p) => p.isValid !== false && p.clerkUserId).map((p) => p.clerkUserId),
    );
    const joinedByProfile = new Set(
      roomPlayers
        .filter((player) => player.isValid !== false && player.profileId)
        .map((player) => String(player.profileId)),
    );
    return profiles
      .filter((p) => p._id !== current?._id)
      .filter((p) => isEligibleMemberProfile(p) && p.participationStatus === "active")
      .filter((p) => {
        if (!term) return true;
        return (
          normalize(p.whatsappName).includes(term) || normalize(p.ingameNickname).includes(term)
        );
      })
      .sort((a, b) => a.ingameNickname.localeCompare(b.ingameNickname))
      .slice(0, 40)
      .map((p) =>
        toSafeMemberPickerOption(
          p,
          joinedByClerk.has(p.clerkUserId) || joinedByProfile.has(String(p._id)),
        ),
      );
  },
});

export const joinTournamentSolo = mutation({
  args: {
    clerkUserId: v.string(),
    roomId: v.id("rooms"),
    expectedActive: v.optional(v.boolean()),
  },
  handler: async (ctx, { roomId, expectedActive }) => {
    const profile = await requireRoomEligibleMemberProfile(ctx);
    const existing = await findOwnedPlayer(ctx, roomId, profile.clerkUserId);
    assertExpectedLifecycle(existing, expectedActive);
    if (existing) await assertEditablePlayer(ctx, roomId, existing);
    const transition = resolveOwnedRegistrationTransition(existing, "solo");
    if (!transition.allowed) {
      throw new ConvexError("Team lu sudah dibentuk. Kalau mau ubah, hubungi admin.");
    }
    const registration = await assertRoomRegistrationAllowed(ctx, {
      roomId,
      requestedSlots: 1,
      nicknames: [profile.ingameNickname],
      clerkUserId: profile.clerkUserId,
      profileId: profile._id,
      existingPlayerId: existing?._id,
    });
    const now = Date.now();

    if (existing) {
      await ctx.db.patch(existing._id, {
        ...playerPatchFromProfile(profile, "solo"),
        preferredTeammateProfileIds: undefined,
      });
      return { id: existing._id, action: transition.action };
    }

    const id = await ctx.db.insert("players", {
      ...playerPatchFromProfile(profile, "solo"),
      secondaryRole: profile.secondaryRole ? mapProfileRole(profile.secondaryRole) : "",
      roomId,
      roomCode: registration.room.roomCode,
      createdAt: now,
      updatedAt: now,
    });
    return { id, action: transition.action };
  },
});

export const joinTournamentWithParty = mutation({
  args: {
    clerkUserId: v.string(),
    roomId: v.id("rooms"),
    selectedMemberIds: v.array(v.id("profiles")),
    expectedActive: v.optional(v.boolean()),
  },
  handler: async (ctx, { roomId, selectedMemberIds, expectedActive }) => {
    const profile = await requireRoomEligibleMemberProfile(ctx);
    await getRoom(ctx, roomId);
    const tournament = await latestTournamentForRoom(ctx, roomId);
    if (tournament?.participantMode !== "team") {
      registrationError(
        "TOURNAMENT_PARTY_NOT_ALLOWED",
        "Bareng Teman hanya tersedia untuk turnamen mode team.",
      );
    }
    const uniqueIds = Array.from(new Set(selectedMemberIds));
    if (uniqueIds.length !== selectedMemberIds.length) {
      registrationError("DUPLICATE_REGISTRATION", "Member party tidak boleh dipilih dua kali.");
    }
    if (uniqueIds.length === 0) {
      throw new ConvexError("Pilih minimal satu temen mabar dulu pak.");
    }
    if (uniqueIds.length > MAX_PREFERRED_TEAMMATES) {
      throw new ConvexError("Maksimal pilih 4 temen mabar.");
    }

    if (uniqueIds.includes(profile._id)) {
      throw new ConvexError("Lu otomatis ikut, gak perlu pilih diri sendiri.");
    }

    for (const id of uniqueIds) {
      const teammate = await ctx.db.get(id);
      if (!teammate) throw new ConvexError("Ada member pilihan yang tidak valid.");
      if (!isEligibleMemberProfile(teammate) || teammate.participationStatus !== "active") {
        throw new ConvexError(MEMBER_ELIGIBILITY_ERROR);
      }
    }

    const existing = await findOwnedPlayer(ctx, roomId, profile.clerkUserId);
    assertExpectedLifecycle(existing, expectedActive);
    if (existing) await assertEditablePlayer(ctx, roomId, existing);
    const transition = resolveOwnedRegistrationTransition(existing, "party");
    if (!transition.allowed) {
      throw new ConvexError("Team lu sudah dibentuk. Kalau mau ubah, hubungi admin.");
    }
    const registration = await assertRoomRegistrationAllowed(ctx, {
      roomId,
      requestedSlots: 1,
      nicknames: [profile.ingameNickname],
      clerkUserId: profile.clerkUserId,
      profileId: profile._id,
      existingPlayerId: existing?._id,
      joinMode: "party",
    });
    const now = Date.now();

    if (existing) {
      await ctx.db.patch(existing._id, {
        ...playerPatchFromProfile(profile, "party"),
        preferredTeammateProfileIds: uniqueIds,
      });
      return { id: existing._id, action: transition.action };
    }

    const id = await ctx.db.insert("players", {
      ...playerPatchFromProfile(profile, "party"),
      roomId,
      roomCode: registration.room.roomCode,
      preferredTeammateProfileIds: uniqueIds,
      createdAt: now,
      updatedAt: now,
    });
    return { id, action: transition.action };
  },
});

export const leaveTournament = mutation({
  args: { clerkUserId: v.string(), roomId: v.id("rooms") },
  handler: async (ctx, { roomId }) => {
    const profile = await requireRoomEligibleMemberProfile(ctx);
    await getRoom(ctx, roomId);
    const existing = await findOwnedPlayer(ctx, roomId, profile.clerkUserId);
    if (!existing) {
      if (await hasAmbiguousNicknameRow(ctx, roomId, profile.ingameNickname)) {
        throw new ConvexError(
          "Kepemilikan participant belum terverifikasi. Hubungi admin PLP untuk rekonsiliasi.",
        );
      }
      return { action: "noop" as const };
    }
    await assertEditablePlayer(ctx, roomId, existing);
    await ctx.db.patch(existing._id, {
      isValid: false,
      status: "Batal",
      preferredTeammateProfileIds: undefined,
      updatedAt: Date.now(),
    });
    return { id: existing._id, action: "cancelled" as const };
  },
});
