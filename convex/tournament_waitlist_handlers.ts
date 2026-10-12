import { ConvexError, type ObjectType } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { isEligibleMemberProfile } from "./authz";
import { requireAdminCapability } from "./admin_auth";
import { canonicalActor, getTournament, writeAudit } from "./tournament_api_db";
import {
  isMythicRank,
  normalizeTournamentMemberValue,
  playerPatchFromProfile,
} from "./tournamentParticipationHelpers";
import { promoteWaitlistEntryArgs } from "./tournament_waitlist_args";

type PromoteWaitlistEntryArgs = ObjectType<typeof promoteWaitlistEntryArgs>;

export async function promoteWaitlistEntryHandler(
  ctx: MutationCtx,
  args: PromoteWaitlistEntryArgs,
) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const tournament = await getTournament(ctx, args.tournamentId);
  if (tournament.registrationPolicy !== "solo_v2") {
    throw new ConvexError("Promosi waitlist hanya tersedia untuk event Tournament V2.");
  }
  if (tournament.revision !== args.expectedRevision) {
    throw new ConvexError("Data tournament sudah berubah. Muat ulang sebelum promosi.");
  }
  if (!["registration_open", "registration_closed"].includes(tournament.status)) {
    throw new ConvexError("Roster sudah dikunci. Gunakan alur substitusi pemain.");
  }
  if (tournament.rosterStatus === "locked") {
    throw new ConvexError("Roster sudah dikunci. Gunakan alur substitusi pemain.");
  }

  const room = await ctx.db.get(tournament.roomId);
  if (!room || ["Archived", "Finished"].includes(room.status)) {
    throw new ConvexError("Room tournament tidak tersedia untuk promosi waitlist.");
  }
  if (!Number.isInteger(room.maxPlayers) || room.maxPlayers < 2) {
    throw new ConvexError("Kapasitas utama tournament tidak valid.");
  }

  const player = await ctx.db.get(args.playerId);
  if (
    !player ||
    player.tournamentId !== tournament._id ||
    player.roomId !== room._id ||
    player.tournamentRegistrationState !== "waitlist" ||
    player.isValid === false ||
    player.participationMode !== "solo"
  ) {
    throw new ConvexError("Peserta tidak lagi memenuhi syarat sebagai kandidat waitlist.");
  }

  const queueOrder = player.tournamentQueueOrder;
  if (typeof queueOrder !== "number" || !Number.isInteger(queueOrder) || queueOrder < 1) {
    throw new ConvexError("Urutan waitlist peserta tidak valid.");
  }
  const queueHead = await ctx.db
    .query("players")
    .withIndex("by_tournamentId_registrationState_queueOrder", (q) =>
      q.eq("tournamentId", tournament._id).eq("tournamentRegistrationState", "waitlist"),
    )
    .order("asc")
    .first();
  const bypassesQueue = queueHead?._id !== player._id;
  const reason = args.reason?.trim();
  if (bypassesQueue && !reason) {
    throw new ConvexError("Alasan diperlukan untuk melewati urutan waitlist.");
  }
  if (reason && reason.length > 500) {
    throw new ConvexError("Alasan promosi maksimal 500 karakter.");
  }

  const mainEntries = await ctx.db
    .query("players")
    .withIndex("by_tournamentId_registrationState", (q) =>
      q.eq("tournamentId", tournament._id).eq("tournamentRegistrationState", "main"),
    )
    .collect();
  const mainCount = mainEntries.filter((entry) => entry.isValid !== false).length;
  if (mainCount >= room.maxPlayers) {
    throw new ConvexError("Belum ada slot kosong pada kuota utama.");
  }

  const profile = player.profileId
    ? await ctx.db.get(player.profileId)
    : player.clerkUserId
      ? await ctx.db
          .query("profiles")
          .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", player.clerkUserId!))
          .unique()
      : null;
  if (
    !profile ||
    (player.clerkUserId && profile.clerkUserId !== player.clerkUserId) ||
    !isEligibleMemberProfile(profile) ||
    profile.participationStatus !== "active"
  ) {
    throw new ConvexError("Profil peserta tidak lagi memenuhi syarat untuk promosi.");
  }
  if (!profile.secondaryRole?.trim()) {
    throw new ConvexError("Lengkapi secondary role sebelum mempromosikan peserta.");
  }
  if (
    isMythicRank(profile.currentRank) &&
    (typeof profile.currentRankStars !== "number" ||
      !Number.isInteger(profile.currentRankStars) ||
      profile.currentRankStars < 0)
  ) {
    throw new ConvexError("Lengkapi jumlah rank star sebelum mempromosikan peserta.");
  }

  const now = Date.now();
  const profileSnapshot = playerPatchFromProfile(profile, "solo");
  await ctx.db.patch(player._id, {
    ...profileSnapshot,
    roomId: room._id,
    roomCode: room.roomCode,
    tournamentId: tournament._id,
    tournamentRegistrationState: "main",
    tournamentQueueOrder: undefined,
    tournamentNicknameKey: normalizeTournamentMemberValue(profileSnapshot.nickname),
    status: "Ready",
    isValid: true,
    preferredTeammateProfileIds: undefined,
    updatedAt: now,
  });

  if (tournament.participantMode === "individual") {
    const participant = await ctx.db
      .query("tournamentParticipants")
      .withIndex("by_tournamentId_sourcePlayerId", (q) =>
        q.eq("tournamentId", tournament._id).eq("sourcePlayerId", player._id),
      )
      .unique();
    if (participant) {
      await ctx.db.patch(participant._id, {
        sourceProfileId: profile._id,
        displayName: profileSnapshot.nickname,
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
        sourcePlayerId: player._id,
        sourceProfileId: profile._id,
        displayName: profileSnapshot.nickname,
        profileUsername: profile.plpUsername ?? undefined,
        nameSource: "registered",
        identityStatus: "complete",
        status: "selected",
        createdAt: now,
        updatedAt: now,
      });
    }
  }

  const actor = await canonicalActor(ctx, session);
  await ctx.db.patch(tournament._id, {
    revision: tournament.revision + 1,
    updatedAt: now,
    updatedBy: actor,
  });
  await writeAudit(ctx, {
    roomId: room._id,
    tournamentId: tournament._id,
    actor,
    action: "tournament.waitlist.promote",
    before: JSON.stringify({ playerId: String(player._id), queueOrder }),
    after: JSON.stringify({
      playerId: String(player._id),
      registrationState: "main",
      queueBypass: bypassesQueue,
      ...(reason ? { reason } : {}),
    }),
  });

  return { playerId: player._id, registrationState: "main" as const, queueBypass: bypassesQueue };
}
