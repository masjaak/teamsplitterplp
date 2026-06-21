// Logged-in tournament participation flow.
//
// This is a compatibility layer over the existing `players` table because
// admin Split Team, bracket generation, substitutes, and public rosters already
// use `players` as the room participant source of truth.

import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { resolveClerkUserId } from "./authz";

const MAX_PREFERRED_TEAMMATES = 4;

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

function assertEditablePlayer(player: { teamName?: string }) {
  if ((player.teamName ?? "").trim()) {
    throw new ConvexError("Team lu sudah dibentuk. Kalau mau ubah, hubungi admin.");
  }
}

async function getRoom(ctx: any, roomId: string) {
  const room = await ctx.db.get(roomId);
  if (!room) throw new ConvexError("Room turney tidak ditemukan.");
  if (room.status === "Archived" || room.status === "Finished") {
    throw new ConvexError("Turney ini sudah selesai atau diarsipkan.");
  }
  return room;
}

async function getProfile(ctx: any, clerkUserId: string) {
  if (!clerkUserId) throw new ConvexError("Login dulu pak.");
  const profile = await ctx.db
    .query("profiles")
    .withIndex("by_clerkUserId", (q: any) => q.eq("clerkUserId", clerkUserId))
    .unique();
  if (!profile) {
    throw new ConvexError("Lengkapi profil dulu pak sebelum ikut turney.");
  }
  return profile;
}

async function findMemberPlayer(ctx: any, roomId: string, profile: any) {
  const byUser = await ctx.db
    .query("players")
    .withIndex("by_roomId_clerkUserId", (q: any) =>
      q.eq("roomId", roomId).eq("clerkUserId", profile.clerkUserId),
    )
    .first();
  if (byUser) return byUser;

  // Absorb old anonymous registration with the same ML nickname so a Gmail
  // member does not create a duplicate participant row.
  const roomPlayers = await ctx.db
    .query("players")
    .withIndex("by_roomId", (q: any) => q.eq("roomId", roomId))
    .collect();
  const nick = normalize(profile.ingameNickname);
  return roomPlayers.find((p: any) => normalize(p.nickname) === nick) ?? null;
}

function playerPatchFromProfile(profile: any, mode: "solo" | "party") {
  return {
    name: profile.whatsappName,
    nickname: profile.ingameNickname,
    mainRole: mapProfileRole(profile.mainRole),
    secondaryRole: profile.secondaryRole ? mapProfileRole(profile.secondaryRole) : "",
    rank: profile.currentRank,
    status: "Ready",
    isValid: true,
    clerkUserId: profile.clerkUserId,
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
    rows.push({
      _id: profile._id,
      clerkUserId: profile.clerkUserId,
      whatsappName: profile.whatsappName,
      ingameNickname: profile.ingameNickname,
      avatar: profile.avatar ?? null,
      mainRole: profile.mainRole,
      currentRank: profile.currentRank,
    });
  }
  return rows;
}

export const getMyTournamentParticipation = query({
  args: { clerkUserId: v.optional(v.string()), roomId: v.id("rooms") },
  handler: async (ctx, { clerkUserId, roomId }) => {
    if (!clerkUserId) {
      return {
        isLoggedIn: false,
        memberProfile: null,
        participant: null,
        preferredTeammates: [],
        assignedTeam: null,
        participationMode: null,
        status: "guest",
        canEdit: false,
        canLeave: false,
      };
    }

    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .unique();
    if (!profile) {
      return {
        isLoggedIn: true,
        memberProfile: null,
        participant: null,
        preferredTeammates: [],
        assignedTeam: null,
        participationMode: null,
        status: "missing_profile",
        canEdit: false,
        canLeave: false,
      };
    }

    const participant = await findMemberPlayer(ctx, roomId, profile);
    if (!participant) {
      return {
        isLoggedIn: true,
        memberProfile: profile,
        participant: null,
        preferredTeammates: [],
        assignedTeam: null,
        participationMode: null,
        status: "not_joined",
        canEdit: true,
        canLeave: false,
      };
    }

    const assignedTeam = (participant.teamName ?? "").trim() || null;
    const active = participant.isValid !== false;
    const preferredTeammates = await hydratePreferredTeammates(
      ctx,
      participant.preferredTeammateProfileIds,
    );
    const mode = participant.participationMode === "party" ? "party" : "solo";
    return {
      isLoggedIn: true,
      memberProfile: profile,
      participant,
      preferredTeammates,
      assignedTeam,
      participationMode: mode,
      status: assignedTeam ? "assigned" : active ? "joined" : "cancelled",
      canEdit: active && !assignedTeam,
      canLeave: active && !assignedTeam,
    };
  },
});

export const listMemberPickerOptions = query({
  args: {
    clerkUserId: v.string(),
    roomId: v.id("rooms"),
    search: v.optional(v.string()),
  },
  handler: async (ctx, { clerkUserId, roomId, search }) => {
    const current = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .unique();
    const term = normalize(search ?? "");
    const profiles = await ctx.db.query("profiles").collect();
    const roomPlayers = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", roomId))
      .collect();
    const joinedByClerk = new Set(
      roomPlayers.filter((p) => p.isValid !== false && p.clerkUserId).map((p) => p.clerkUserId),
    );

    return profiles
      .filter((p) => p._id !== current?._id)
      .filter((p) => p.participationStatus !== "paused")
      .filter((p) => {
        if (!term) return true;
        return (
          normalize(p.whatsappName).includes(term) || normalize(p.ingameNickname).includes(term)
        );
      })
      .sort((a, b) => a.ingameNickname.localeCompare(b.ingameNickname))
      .slice(0, 40)
      .map((p) => ({
        _id: p._id,
        clerkUserId: p.clerkUserId,
        whatsappName: p.whatsappName,
        ingameNickname: p.ingameNickname,
        avatar: p.avatar ?? null,
        mainRole: p.mainRole,
        currentRank: p.currentRank,
        joinedThisTournament: joinedByClerk.has(p.clerkUserId),
      }));
  },
});

export const joinTournamentSolo = mutation({
  args: { clerkUserId: v.string(), roomId: v.id("rooms") },
  handler: async (ctx, { clerkUserId: clientClerkUserId, roomId }) => {
    const clerkUserId = await resolveClerkUserId(ctx, clientClerkUserId);
    const [room, profile] = await Promise.all([getRoom(ctx, roomId), getProfile(ctx, clerkUserId)]);
    const existing = await findMemberPlayer(ctx, roomId, profile);
    const now = Date.now();
    if (existing) {
      assertEditablePlayer(existing);
      await ctx.db.patch(existing._id, {
        ...playerPatchFromProfile(profile, "solo"),
        preferredTeammateProfileIds: undefined,
      });
      return { id: existing._id, action: "updated" as const };
    }

    const id = await ctx.db.insert("players", {
      ...playerPatchFromProfile(profile, "solo"),
      secondaryRole: profile.secondaryRole ? mapProfileRole(profile.secondaryRole) : "",
      roomId,
      roomCode: room.roomCode,
      createdAt: now,
      updatedAt: now,
    });
    return { id, action: "created" as const };
  },
});

export const joinTournamentWithParty = mutation({
  args: {
    clerkUserId: v.string(),
    roomId: v.id("rooms"),
    selectedMemberIds: v.array(v.id("profiles")),
  },
  handler: async (ctx, { clerkUserId: clientClerkUserId, roomId, selectedMemberIds }) => {
    const clerkUserId = await resolveClerkUserId(ctx, clientClerkUserId);
    const uniqueIds = Array.from(new Set(selectedMemberIds));
    if (uniqueIds.length === 0) {
      throw new ConvexError("Pilih minimal satu temen mabar dulu pak.");
    }
    if (uniqueIds.length > MAX_PREFERRED_TEAMMATES) {
      throw new ConvexError("Maksimal pilih 4 temen mabar.");
    }

    const [room, profile] = await Promise.all([getRoom(ctx, roomId), getProfile(ctx, clerkUserId)]);
    if (uniqueIds.includes(profile._id)) {
      throw new ConvexError("Lu otomatis ikut, gak perlu pilih diri sendiri.");
    }

    for (const id of uniqueIds) {
      const teammate = await ctx.db.get(id);
      if (!teammate) throw new ConvexError("Ada member pilihan yang tidak valid.");
      if (teammate.participationStatus === "paused") {
        throw new ConvexError(`${teammate.ingameNickname} lagi pause dari turney.`);
      }
    }

    const existing = await findMemberPlayer(ctx, roomId, profile);
    const now = Date.now();
    if (existing) {
      assertEditablePlayer(existing);
      await ctx.db.patch(existing._id, {
        ...playerPatchFromProfile(profile, "party"),
        preferredTeammateProfileIds: uniqueIds,
      });
      return { id: existing._id, action: "updated" as const };
    }

    const id = await ctx.db.insert("players", {
      ...playerPatchFromProfile(profile, "party"),
      roomId,
      roomCode: room.roomCode,
      preferredTeammateProfileIds: uniqueIds,
      createdAt: now,
      updatedAt: now,
    });
    return { id, action: "created" as const };
  },
});

export const leaveTournament = mutation({
  args: { clerkUserId: v.string(), roomId: v.id("rooms") },
  handler: async (ctx, { clerkUserId: clientClerkUserId, roomId }) => {
    const clerkUserId = await resolveClerkUserId(ctx, clientClerkUserId);
    await getRoom(ctx, roomId);
    const profile = await getProfile(ctx, clerkUserId);
    const existing = await findMemberPlayer(ctx, roomId, profile);
    if (!existing) return { action: "noop" as const };
    assertEditablePlayer(existing);
    await ctx.db.patch(existing._id, {
      isValid: false,
      status: "Batal",
      preferredTeammateProfileIds: undefined,
      updatedAt: Date.now(),
    });
    return { id: existing._id, action: "cancelled" as const };
  },
});
