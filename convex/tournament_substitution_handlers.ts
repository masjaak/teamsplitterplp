import { ConvexError, type ObjectType } from "convex/values";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { isEligibleMemberProfile } from "./authz";
import { requireAdminCapability } from "./admin_auth";
import { canonicalActor, getTournament, writeAudit } from "./tournament_api_db";
import { resolveTeamReadiness } from "./tournament_lifecycle_helpers";
import {
  isMythicRank,
  normalizeTournamentMemberValue,
  playerPatchFromProfile,
} from "./tournamentParticipationHelpers";
import { applySubstitutionArgs, substitutionArgs } from "./tournament_substitution_args";
import { assignSubstituteRoles, type SubstitutionSnapshot } from "./tournament_substitution";

type Args = ObjectType<typeof substitutionArgs>;
type ApplyArgs = ObjectType<typeof applySubstitutionArgs>;
type PlanCtx = QueryCtx | MutationCtx;

async function substitutionPlan(ctx: PlanCtx, args: Args) {
  const tournament = await getTournament(ctx, args.tournamentId);
  if (tournament.revision !== args.expectedRevision)
    throw new ConvexError(
      "Data roster berubah. Buat ulang preview substitusi sebelum melanjutkan.",
    );
  if (tournament.registrationPolicy !== "solo_v2" || tournament.rosterStatus !== "locked")
    throw new ConvexError(
      "Substitusi hanya tersedia untuk roster Tournament V2 yang sudah terkunci.",
    );
  if (tournament.status !== "ongoing")
    throw new ConvexError("Substitusi hanya tersedia saat tournament berlangsung.");
  const room = await ctx.db.get(tournament.roomId);
  if (!room) throw new ConvexError("Room tournament tidak ditemukan.");
  const [participant, outgoing, replacement] = await Promise.all([
    ctx.db.get(args.participantId),
    ctx.db.get(args.outgoingPlayerId),
    ctx.db.get(args.replacementPlayerId),
  ]);
  if (
    !participant ||
    participant.tournamentId !== tournament._id ||
    participant.status !== "selected"
  )
    throw new ConvexError("Peserta roster tidak ditemukan.");
  if (
    !outgoing ||
    outgoing.tournamentId !== tournament._id ||
    outgoing.tournamentRegistrationState !== "main" ||
    outgoing.isValid === false
  )
    throw new ConvexError("Pemain yang diganti tidak lagi berada di kuota utama.");
  if (
    !replacement ||
    replacement.tournamentId !== tournament._id ||
    replacement.roomId !== room._id ||
    replacement.tournamentRegistrationState !== "waitlist" ||
    replacement.isValid === false ||
    replacement.participationMode !== "solo"
  )
    throw new ConvexError("Pemain pengganti harus berasal dari waitlist event ini.");
  const oldQueueOrder = replacement.tournamentQueueOrder;
  if (!Number.isInteger(oldQueueOrder) || !oldQueueOrder || oldQueueOrder < 1)
    throw new ConvexError("Urutan waitlist pemain pengganti tidak valid.");
  const queueRows = await ctx.db
    .query("players")
    .withIndex("by_tournamentId_registrationState_queueOrder", (q) =>
      q.eq("tournamentId", tournament._id).eq("tournamentRegistrationState", "waitlist"),
    )
    .order("asc")
    .take(1);
  const bypassesQueue = queueRows[0]?._id !== replacement._id;
  const reason = args.reason?.trim();
  if (bypassesQueue && !reason)
    throw new ConvexError("Alasan wajib diisi untuk melewati urutan waitlist saat substitusi.");
  if (reason && reason.length > 500)
    throw new ConvexError("Alasan substitusi maksimal 500 karakter.");
  const profile = replacement.profileId
    ? await ctx.db.get(replacement.profileId)
    : replacement.clerkUserId
      ? await ctx.db
          .query("profiles")
          .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", replacement.clerkUserId!))
          .unique()
      : null;
  if (
    !profile ||
    (replacement.clerkUserId && profile.clerkUserId !== replacement.clerkUserId) ||
    !isEligibleMemberProfile(profile) ||
    profile.participationStatus !== "active"
  )
    throw new ConvexError("Profil pemain pengganti tidak lagi memenuhi syarat.");
  if (!profile.secondaryRole?.trim())
    throw new ConvexError("Pemain pengganti harus memiliki secondary role.");
  if (
    isMythicRank(profile.currentRank) &&
    (typeof profile.currentRankStars !== "number" ||
      !Number.isInteger(profile.currentRankStars) ||
      profile.currentRankStars < 0)
  )
    throw new ConvexError("Rank stars pemain pengganti tidak valid.");
  const currentRoster = participant.rosterSnapshots ?? [];
  let nextRoster: SubstitutionSnapshot[] | undefined;
  let individualSnapshot: SubstitutionSnapshot | undefined;
  if (tournament.participantMode === "team") {
    if (
      participant.sourceType !== "team" ||
      !(participant.rosterPlayerIds ?? []).some((id) => String(id) === String(outgoing._id)) ||
      currentRoster.length !== 5
    )
      throw new ConvexError("Pemain yang diganti bukan bagian dari snapshot roster team.");
    const profilePatch = playerPatchFromProfile(profile, "solo");
    const candidate: SubstitutionSnapshot = {
      playerId: String(replacement._id),
      displayName: profilePatch.name,
      nickname: profilePatch.nickname,
      primaryRole: profilePatch.mainRole,
      secondaryRole: profilePatch.secondaryRole,
      rank: profilePatch.rank,
      rankStars: profilePatch.rankStars ?? 0,
      assignedRole: "",
      fallbackUsed: false,
    };
    const rows = currentRoster.map((snapshot) =>
      String(snapshot.playerId) === String(outgoing._id)
        ? candidate
        : {
            ...snapshot,
            playerId: String(snapshot.playerId),
            assignedRole: snapshot.assignedRole,
            fallbackUsed: snapshot.fallbackUsed,
          },
    );
    nextRoster = assignSubstituteRoles(rows);
  } else if (tournament.participantMode === "individual") {
    if (
      participant.sourceType !== "player" ||
      String(participant.sourcePlayerId) !== String(outgoing._id)
    )
      throw new ConvexError("Pemain yang diganti bukan entrant individual ini.");
    const patch = playerPatchFromProfile(profile, "solo");
    individualSnapshot = {
      playerId: String(replacement._id),
      displayName: patch.name,
      nickname: patch.nickname,
      primaryRole: patch.mainRole,
      secondaryRole: patch.secondaryRole,
      rank: patch.rank,
      rankStars: patch.rankStars ?? 0,
      assignedRole: "Individual",
      fallbackUsed: false,
    };
  } else throw new ConvexError("Mode participant tournament tidak valid.");
  const stages = await ctx.db
    .query("tournamentStages")
    .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
    .order("asc")
    .collect();
  const activeStage = stages.find(
    (stage) => stage._id === tournament.activeStageId && stage.status === "active",
  );
  if (!activeStage) throw new ConvexError("Stage aktif tournament tidak ditemukan.");
  const fingerprint = JSON.stringify({
    tournamentId: tournament._id,
    revision: tournament.revision,
    participantId: participant._id,
    outgoingId: outgoing._id,
    replacementId: replacement._id,
    queueOrder: oldQueueOrder,
    queueHead: queueRows[0]?._id,
    participant,
    roster: currentRoster,
    profile: {
      id: profile._id,
      nickname: profile.ingameNickname,
      mainRole: profile.mainRole,
      secondaryRole: profile.secondaryRole,
      rank: profile.currentRank,
      rankStars: profile.currentRankStars,
    },
  });
  return {
    tournament,
    room,
    participant,
    outgoing,
    replacement,
    profile,
    queueOrder: oldQueueOrder,
    bypassesQueue,
    nextRoster,
    individualSnapshot,
    fingerprint,
  };
}

export async function previewTournamentSubstitutionHandler(ctx: QueryCtx, args: Args) {
  await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const plan = await substitutionPlan(ctx, args);
  return {
    expectedRevision: plan.tournament.revision,
    fingerprint: plan.fingerprint,
    bypassesQueue: plan.bypassesQueue,
    requiresReason: plan.bypassesQueue,
    queueOrder: plan.queueOrder,
    participantId: String(plan.participant._id),
    outgoingName: plan.outgoing.nickname ?? plan.outgoing.name,
    replacementName: plan.profile.ingameNickname,
    assignedRole:
      plan.nextRoster?.find((p) => p.playerId === String(plan.replacement._id))?.assignedRole ??
      "Individual",
    rank: plan.profile.currentRank,
    rankStars: plan.profile.currentRankStars ?? 0,
  };
}
export async function applyTournamentSubstitutionHandler(ctx: MutationCtx, args: ApplyArgs) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const tournament = await getTournament(ctx, args.tournamentId);
  if (tournament.lastRosterSubstitutionFingerprint === args.fingerprint)
    return { updated: false, idempotent: true, revision: tournament.revision };
  if (!args.confirm) throw new ConvexError("Konfirmasi substitusi wajib diaktifkan.");
  if (args.expectedRevision !== tournament.revision)
    throw new ConvexError("Data tournament berubah. Tinjau ulang substitusi.");
  const plan = await substitutionPlan(ctx, args);
  if (plan.fingerprint !== args.fingerprint)
    throw new ConvexError("Preview substitusi berubah. Buat ulang sebelum menerapkan.");
  const reason = args.reason?.trim();
  if (plan.bypassesQueue && !reason)
    throw new ConvexError("Alasan wajib diisi untuk melewati urutan waitlist saat substitusi.");
  const now = Date.now(),
    actor = await canonicalActor(ctx, session),
    playerPatch = playerPatchFromProfile(plan.profile, "solo");
  const roleById = new Map((plan.nextRoster ?? []).map((row) => [row.playerId, row]));
  await ctx.db.patch(plan.outgoing._id, {
    isValid: false,
    status: "Batal",
    tournamentRegistrationState: "cancelled",
    updatedAt: now,
  });
  await ctx.db.patch(plan.replacement._id, {
    ...playerPatch,
    roomId: plan.room._id,
    roomCode: plan.room.roomCode,
    tournamentId: plan.tournament._id,
    tournamentRegistrationState: "main",
    tournamentQueueOrder: undefined,
    tournamentNicknameKey: normalizeTournamentMemberValue(playerPatch.nickname),
    preferredTeammateProfileIds: undefined,
    updatedAt: now,
  });
  if (plan.nextRoster) {
    const rosterIds = (plan.participant.rosterPlayerIds ?? []).map((id) =>
      String(id) === String(plan.outgoing._id) ? plan.replacement._id : id,
    );
    const snapshots = plan.nextRoster.map((row) => ({ ...row, playerId: row.playerId as never }));
    await ctx.db.patch(plan.participant._id, {
      rosterPlayerIds: rosterIds as never,
      rosterSnapshots: snapshots as never,
      rosterRoleAssignments: plan.nextRoster.map((row) => ({
        playerId: row.playerId as never,
        assignedRole: row.assignedRole,
        fallbackUsed: row.fallbackUsed,
      })),
      updatedAt: now,
    });
  } else if (plan.individualSnapshot) {
    await ctx.db.patch(plan.participant._id, {
      sourcePlayerId: plan.replacement._id,
      sourceProfileId: plan.profile._id,
      displayName: playerPatch.nickname,
      profileUsername: plan.profile.plpUsername ?? undefined,
      avatarUrl: plan.profile.avatar ?? undefined,
      updatedAt: now,
    });
  }
  const participants = await ctx.db
    .query("tournamentParticipants")
    .withIndex("by_tournamentId", (q) => q.eq("tournamentId", plan.tournament._id))
    .collect();
  const readiness = await resolveTeamReadiness(ctx, plan.tournament, participants);
  const firstStage = await ctx.db
    .query("tournamentStages")
    .withIndex("by_tournamentId", (q) => q.eq("tournamentId", plan.tournament._id))
    .order("asc")
    .first();
  if (firstStage && readiness)
    await ctx.db.patch(firstStage._id, {
      teamRosterFingerprint: readiness.rosterFingerprint,
      updatedAt: now,
    });
  await ctx.db.patch(plan.tournament._id, {
    revision: plan.tournament.revision + 1,
    updatedAt: now,
    updatedBy: actor,
    lastRosterSubstitutionFingerprint: args.fingerprint,
  });
  await writeAudit(ctx, {
    roomId: plan.room._id,
    tournamentId: plan.tournament._id,
    actor,
    action: "tournament.roster.substitute",
    before: JSON.stringify({
      participantId: plan.participant._id,
      outgoingPlayerId: plan.outgoing._id,
      outgoingName: plan.outgoing.nickname ?? plan.outgoing.name,
      roster: plan.participant.rosterSnapshots ?? [],
    }),
    after: JSON.stringify({
      participantId: plan.participant._id,
      replacementPlayerId: plan.replacement._id,
      replacementName: plan.profile.ingameNickname,
      queueOrder: plan.queueOrder,
      bypassesQueue: plan.bypassesQueue,
      ...(reason ? { reason } : {}),
      roster: plan.nextRoster ?? plan.individualSnapshot,
    }),
  });
  return {
    updated: true,
    idempotent: false,
    revision: plan.tournament.revision + 1,
    participantId: plan.participant._id,
  };
}
