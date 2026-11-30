import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import { canonicalActor, writeAudit } from "./tournament_api_db";
import { notifyMemberProfile } from "./notificationModel";
import {
  DEFAULT_SQUAD_RULES,
  nextSquadStatus,
  normalizeSquadName,
  validateSquadRoster,
  type SquadInvitation,
  type SquadStatus,
} from "./tournament_squad_rules";
import {
  squadTournament,
  REVIEWABLE_TOURNAMENT_STATES,
  transition,
  readiness,
  assertEligibleProfiles,
  assertNoConflicts,
  listSquads,
  rosterIds,
} from "./tournament_squad_handlers";

export async function reviewSquadHandler(
  ctx: MutationCtx,
  args: {
    adminToken: string;
    squadId: Id<"tournamentSquads">;
    decision: "approve" | "reject" | "hold" | "resume";
    confirmPending?: boolean;
    reason?: string;
  },
) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const squad = await ctx.db.get(args.squadId);
  if (!squad) throw new ConvexError("Squad tidak ditemukan.");
  const tournament = await squadTournament(ctx, squad.tournamentId);
  if (!REVIEWABLE_TOURNAMENT_STATES.includes(tournament.status)) {
    throw new ConvexError("Review squad hanya saat pendaftaran dibuka atau baru ditutup.");
  }
  const actor = await canonicalActor(ctx, session);
  const now = Date.now();
  if (
    (args.decision === "approve" && squad.status === "approved") ||
    (args.decision === "hold" && squad.status === "held") ||
    (args.decision === "reject" && squad.status === "rejected")
  )
    return { ok: true };
  if (args.decision === "hold" || args.decision === "resume") {
    if (args.decision === "hold" && !args.reason?.trim())
      throw new ConvexError("Alasan penahanan wajib diisi.");
    await transition(ctx, squad, args.decision, {
      holdReason: args.decision === "hold" ? args.reason!.trim().slice(0, 300) : undefined,
      reviewedAt: now,
      reviewedBy: actor,
    });
    if (args.decision === "resume" && readiness(squad, now).ready) {
      await assertEligibleProfiles(ctx, [...squad.playerProfileIds, ...squad.substituteProfileIds]);
      await ctx.db.patch(squad._id, { status: "pending" });
    }
  } else if (args.decision === "reject") {
    const reason = args.reason?.trim();
    if (!reason) throw new ConvexError("Alasan penolakan wajib diisi.");
    await transition(ctx, squad, "reject", {
      rejectionReason: reason.slice(0, 300),
      reviewedAt: now,
      reviewedBy: actor,
    });
  } else {
    // Mutations run serializably, so this count cannot be raced past the cap.
    const squads = await listSquads(ctx, tournament._id);
    const approved = squads.filter((row) => row.status === "approved").length;
    if (tournament.squadCapacity !== undefined && approved >= tournament.squadCapacity) {
      throw new ConvexError(`Kuota ${tournament.squadCapacity} squad sudah penuh.`);
    }
    nextSquadStatus(squad.status as SquadStatus, "approve");
    const identity = normalizeSquadName(squad.name);
    if (identity.key !== squad.nameKey || !(await ctx.db.get(squad.captainProfileId)))
      throw new ConvexError("Identitas squad tidak valid.");
    validateSquadRoster(
      squad.playerProfileIds.map(String),
      squad.substituteProfileIds.map(String),
      tournament.squadRules ?? DEFAULT_SQUAD_RULES,
    );
    const ready = readiness(squad, now);
    if (squad.disputedByProfileIds?.length)
      throw new ConvexError("Selesaikan laporan roster sebelum menyetujui squad.");
    if (!ready.ready && !args.confirmPending) {
      throw new ConvexError("Konfirmasi admin diperlukan untuk undangan yang masih menunggu.");
    }
    if (ready.rejected || ready.expired)
      throw new ConvexError(
        "Selesaikan undangan ditolak, dibatalkan, atau kedaluwarsa terlebih dahulu.",
      );
    const invitations = squad.invitations?.map((invite) => {
      const currentRole = squad.playerProfileIds.includes(invite.profileId)
        ? "player"
        : squad.substituteProfileIds.includes(invite.profileId)
          ? "substitute"
          : null;
      if (
        currentRole !== invite.role ||
        invite.status !== "pending" ||
        invite.adminConfirmedAt !== undefined
      )
        return invite;
      return {
        ...invite,
        confirmationSource: "admin" as const,
        adminConfirmedAt: now,
        adminConfirmedBy: actor,
        adminConfirmationReason: args.reason?.trim().slice(0, 300) || undefined,
      };
    });
    if (!readiness({ ...squad, invitations }, now).ready)
      throw new ConvexError("Undangan roster tidak lengkap. Perbaiki roster terlebih dahulu.");
    await assertEligibleProfiles(ctx, [...squad.playerProfileIds, ...squad.substituteProfileIds]);
    assertNoConflicts(squads, {
      id: squad._id,
      nameKey: squad.nameKey,
      roster: rosterIds(squad),
      nameClash: true,
    });
    const participantId = await ctx.db.insert("tournamentParticipants", {
      tournamentId: tournament._id,
      sourceType: "team",
      sourceTeamName: squad.name,
      displayName: squad.name,
      nameSource: "registered",
      avatarUrl: (await ctx.storage.getUrl(squad.logoStorageId)) ?? undefined,
      status: "selected",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.patch(squad._id, {
      status: "approved",
      participantId,
      invitations,
      rejectionReason: undefined,
      reviewedAt: now,
      reviewedBy: actor,
      updatedAt: now,
    });
  }
  await writeAudit(ctx, {
    roomId: tournament.roomId,
    tournamentId: tournament._id,
    actor,
    action: `tournament.squad_${args.decision}`,
    before: JSON.stringify({ squadId: squad._id, status: squad.status }),
    after: JSON.stringify({
      squadId: squad._id,
      name: squad.name,
      reason: args.reason,
      confirmPending: args.confirmPending ?? false,
    }),
  });
  const approved = args.decision === "approve";
  const room = await ctx.db.get(tournament.roomId);
  const title = approved
    ? "Squad disetujui"
    : args.decision === "reject"
      ? "Squad ditolak"
      : args.decision === "hold"
        ? "Squad ditahan"
        : "Review squad dilanjutkan";
  // Hold and resume are the PIC's business; approval and rejection change every member's status.
  const wholeRoster = args.decision === "approve" || args.decision === "reject";
  for (const profileId of new Set([
    squad.captainProfileId,
    ...(wholeRoster ? [...squad.playerProfileIds, ...squad.substituteProfileIds] : []),
  ]))
    await notifyMemberProfile(ctx, profileId, {
      title,
      body: approved
        ? `Squad ${squad.name} disetujui untuk ${tournament.name}.`
        : `Squad ${squad.name}: ${title.toLowerCase()} untuk ${tournament.name}.${args.reason ? ` Alasan: ${args.reason.trim().slice(0, 300)}` : ""}`,
      ...(room
        ? { actionType: "open_room", actionReference: room.roomCode }
        : { actionType: "open_inbox" }),
      sourceType: "tournament_squad",
      sourceReference: String(squad._id),
      dedupeKey: `squad-review:${squad._id}:${args.decision}:${profileId}:${now}`,
    });
  return { ok: true };
}
