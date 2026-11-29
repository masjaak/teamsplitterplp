import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { requireRoomEligibleMemberProfile } from "./authz";
import {
  assertRoomRegistrationAllowed,
  resolveOwnedRegistrationTransition,
} from "./room_registration";
import {
  assertEditablePlayer,
  assertExpectedLifecycle,
  assertTournamentRegistrationOpen,
  findOwnedPlayer,
  getTournamentRoom,
  hasAmbiguousNicknameRow,
  isMythicRank,
  latestTournamentForRoom,
  normalizeTournamentMemberValue,
  playerPatchFromProfile,
} from "./tournamentParticipationHelpers";

export async function joinTournamentSoloHandler(
  ctx: MutationCtx,
  {
    roomId,
    expectedActive,
  }: { clerkUserId: string; roomId: Id<"rooms">; expectedActive?: boolean },
) {
  const profile = await requireRoomEligibleMemberProfile(ctx);
  const tournament = await latestTournamentForRoom(ctx, roomId);
  const existing = await findOwnedPlayer(ctx, roomId, profile.clerkUserId);
  assertExpectedLifecycle(existing, expectedActive);
  if (existing) await assertEditablePlayer(ctx, roomId, existing);
  const transition = resolveOwnedRegistrationTransition(existing, "solo");
  if (!transition.allowed) {
    throw new ConvexError("Team lu sudah dibentuk. Kalau mau ubah, hubungi admin.");
  }
  assertTournamentRegistrationOpen(tournament);
  if (tournament?.registrationPolicy === "squad_v1") {
    throw new ConvexError("Turnamen ini didaftarkan per squad oleh kapten.");
  }
  if (tournament?.registrationPolicy === "solo_v2") {
    if (!profile.secondaryRole?.trim()) {
      throw new ConvexError("Lengkapi secondary role sebelum mendaftar turnamen.");
    }
    if (
      isMythicRank(profile.currentRank) &&
      (typeof profile.currentRankStars !== "number" ||
        !Number.isInteger(profile.currentRankStars) ||
        profile.currentRankStars < 0)
    ) {
      throw new ConvexError("Lengkapi jumlah rank star sebelum mendaftar turnamen.");
    }
  }
  const registration = await assertRoomRegistrationAllowed(ctx, {
    roomId,
    requestedSlots: 1,
    nicknames: [profile.ingameNickname],
    clerkUserId: profile.clerkUserId,
    profileId: profile._id,
    existingPlayerId: existing?._id,
    allowSmallCapacity: tournament?.registrationPolicy === "solo_v2",
    allowWaitlist: tournament?.registrationPolicy === "solo_v2",
    tournamentId: tournament?.registrationPolicy === "solo_v2" ? tournament._id : undefined,
  });
  const now = Date.now();

  if (tournament?.registrationPolicy === "solo_v2") {
    const remainsWaitlisted =
      existing?.tournamentRegistrationState === "waitlist" || registration.waitlisted;
    let queueOrder = remainsWaitlisted ? existing?.tournamentQueueOrder : undefined;
    if (remainsWaitlisted && queueOrder === undefined) {
      const lastWaitlisted = await ctx.db
        .query("players")
        .withIndex("by_tournamentId_registrationState_queueOrder", (q) =>
          q.eq("tournamentId", tournament._id).eq("tournamentRegistrationState", "waitlist"),
        )
        .order("desc")
        .first();
      queueOrder =
        Math.max(
          tournament.registrationWaitlistSequence ?? 0,
          lastWaitlisted?.tournamentQueueOrder ?? 0,
        ) + 1;
      await ctx.db.patch(tournament._id, {
        registrationWaitlistSequence: queueOrder,
        updatedAt: now,
      });
    }
    const playerPatch = {
      ...playerPatchFromProfile(profile, "solo"),
      roomId,
      roomCode: registration.room.roomCode,
      tournamentId: tournament._id,
      tournamentRegistrationState: remainsWaitlisted ? ("waitlist" as const) : ("main" as const),
      tournamentQueueOrder: remainsWaitlisted ? queueOrder : undefined,
      tournamentNicknameKey: normalizeTournamentMemberValue(profile.ingameNickname),
      status: remainsWaitlisted ? "Waitlist" : "Ready",
      isValid: true,
      preferredTeammateProfileIds: undefined,
      updatedAt: now,
    };
    const playerId = existing
      ? existing._id
      : await ctx.db.insert("players", { ...playerPatch, createdAt: now });
    if (existing) await ctx.db.patch(existing._id, playerPatch);

    if (tournament.participantMode === "individual") {
      const participant = await ctx.db
        .query("tournamentParticipants")
        .withIndex("by_tournamentId_sourcePlayerId", (q) =>
          q.eq("tournamentId", tournament._id).eq("sourcePlayerId", playerId),
        )
        .unique();
      if (remainsWaitlisted) {
        if (participant) {
          await ctx.db.patch(participant._id, { status: "invalid", updatedAt: now });
        }
      } else if (participant) {
        await ctx.db.patch(participant._id, {
          sourceProfileId: profile._id,
          displayName: playerPatch.nickname,
          profileUsername: profile.plpUsername ?? undefined,
          nameSource: "registered",
          identityStatus: "complete",
          status: "selected",
          updatedAt: now,
        });
      } else {
        await ctx.db.insert("tournamentParticipants", {
          tournamentId: tournament._id,
          sourceType: "player",
          sourcePlayerId: playerId,
          sourceProfileId: profile._id,
          displayName: playerPatch.nickname,
          profileUsername: profile.plpUsername ?? undefined,
          nameSource: "registered",
          identityStatus: "complete",
          status: "selected",
          createdAt: now,
          updatedAt: now,
        });
      }
    }

    await ctx.db.patch(tournament._id, {
      revision: tournament.revision + 1,
      updatedAt: now,
      updatedBy: "member_registration",
    });

    return {
      id: playerId,
      action: transition.action,
      registrationState: remainsWaitlisted ? "waitlist" : "main",
      queueOrder,
    };
  }

  if (existing) {
    await ctx.db.patch(existing._id, {
      ...playerPatchFromProfile(profile, "solo"),
      preferredTeammateProfileIds: undefined,
    });
    return { id: existing._id, action: transition.action };
  }

  const id = await ctx.db.insert("players", {
    ...playerPatchFromProfile(profile, "solo"),
    roomId,
    roomCode: registration.room.roomCode,
    createdAt: now,
    updatedAt: now,
  });
  return { id, action: transition.action };
}

export async function leaveTournamentHandler(
  ctx: MutationCtx,
  { roomId }: { clerkUserId: string; roomId: Id<"rooms"> },
) {
  const profile = await requireRoomEligibleMemberProfile(ctx);
  await getTournamentRoom(ctx, roomId);
  const tournament = await latestTournamentForRoom(ctx, roomId);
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
  if (tournament?.registrationPolicy === "solo_v2" && tournament.rosterStatus === "locked") {
    throw new ConvexError("Roster tournament sudah dikunci. Hubungi admin untuk substitusi.");
  }
  const now = Date.now();
  await ctx.db.patch(existing._id, {
    isValid: false,
    status: "Batal",
    preferredTeammateProfileIds: undefined,
    tournamentRegistrationState:
      tournament?.registrationPolicy === "solo_v2"
        ? "cancelled"
        : existing.tournamentRegistrationState,
    updatedAt: now,
  });
  if (tournament?.registrationPolicy === "solo_v2") {
    await ctx.db.patch(tournament._id, {
      revision: tournament.revision + 1,
      updatedAt: now,
      updatedBy: "member_cancellation",
    });
  }
  if (tournament?.registrationPolicy === "solo_v2" && tournament.participantMode === "individual") {
    const participant = await ctx.db
      .query("tournamentParticipants")
      .withIndex("by_tournamentId_sourcePlayerId", (q) =>
        q.eq("tournamentId", tournament._id).eq("sourcePlayerId", existing._id),
      )
      .unique();
    if (participant) await ctx.db.patch(participant._id, { status: "invalid", updatedAt: now });
  }
  return { id: existing._id, action: "cancelled" as const };
}
