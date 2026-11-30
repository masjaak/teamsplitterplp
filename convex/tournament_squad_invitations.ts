// Member-consent handlers for squad invitations (state machine: tournament_squad_rules.ts).
import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { requireRoomEligibleMemberProfile } from "./authz";
import {
  LIVE,
  RESEND_COOLDOWN_MS,
  REVIEWABLE_TOURNAMENT_STATES,
  ROLE_LABEL,
  assertEligibleProfiles,
  assertNoConflicts,
  assertRegistrationOpen,
  committedIds,
  inviteDeadline,
  listSquads,
  liveInvite,
  memberName,
  notifyCaptain,
  readiness,
  rosterIds,
  sendInvitation,
  squadTournament,
  transition,
  type Invitation,
} from "./tournament_squad_handlers";
import {
  effectiveInviteStatus,
  nextInviteStatus,
  nextSquadStatus,
  type InviteRole,
  type SquadInvitation,
  type SquadStatus,
} from "./tournament_squad_rules";

export async function respondSquadInvitationHandler(
  ctx: MutationCtx,
  { squadId, accept }: { squadId: Id<"tournamentSquads">; accept: boolean },
) {
  const member = await requireRoomEligibleMemberProfile(ctx);
  const squad = await ctx.db.get(squadId);
  if (!squad) throw new ConvexError("Undangan tidak ditemukan.");
  if (squad.captainProfileId === member._id) {
    throw new ConvexError("PIC tidak perlu merespons undangan squad sendiri.");
  }
  const invite =
    liveInvite(squad, member._id) ?? squad.invitations?.find((row) => row.profileId === member._id);
  if (!invite || squad.status === "withdrawn") throw new ConvexError("Undangan tidak ditemukan.");
  const tournament = await squadTournament(ctx, squad.tournamentId);
  if (accept && ["held", "rejected"].includes(squad.status))
    throw new ConvexError("Squad belum menerima konfirmasi. Hubungi PIC atau admin.");
  const now = Date.now();
  const current = effectiveInviteStatus(invite as unknown as SquadInvitation, now);
  const next = nextInviteStatus(current, accept ? "accept" : "reject");
  if (next === current) return { status: current };
  if (accept) await assertRegistrationOpen(ctx, tournament);
  else if (!REVIEWABLE_TOURNAMENT_STATES.includes(tournament.status)) {
    throw new ConvexError("Roster sudah dikunci. Hubungi admin.");
  }

  const squads = await listSquads(ctx, tournament._id);
  if (accept) {
    // Serializable mutation: two concurrent accepts for one member cannot both pass this check.
    const elsewhere = squads.find(
      (row) => row._id !== squad._id && committedIds(row).includes(String(member._id)),
    );
    if (elsewhere) throw new ConvexError("Lu sudah bergabung di squad lain di event ini.");
  }
  const invitations = squad.invitations!.map((row) =>
    row === invite
      ? {
          ...row,
          status: next,
          respondedAt: now,
          confirmationSource: "member" as const,
          adminConfirmedAt: undefined,
          adminConfirmedBy: undefined,
          adminConfirmationReason: undefined,
        }
      : row,
  );
  if (!accept && (squad.status === "pending" || squad.status === "approved")) {
    // A confirmed member leaving before lock sends the squad back for fresh consent.
    await transition(ctx, squad, "invite", { invitations, finalizedAt: undefined });
  } else {
    await ctx.db.patch(squad._id, { invitations, updatedAt: now });
  }

  const name = await memberName(ctx, member._id);
  const roleLabel = ROLE_LABEL[invite.role as InviteRole];
  await notifyCaptain(
    ctx,
    tournament,
    squad,
    accept ? "Undangan squad diterima" : "Undangan squad ditolak",
    `${name} ${accept ? "menerima" : "menolak"} undangan ${squad.name} sebagai ${roleLabel}.`,
    `${member._id}:${next}:${now}`,
  );
  if (accept && squad.status === "draft" && readiness({ ...squad, invitations }, now).ready) {
    await assertEligibleProfiles(ctx, [...squad.playerProfileIds, ...squad.substituteProfileIds]);
    assertNoConflicts(squads, { id: squad._id, nameKey: squad.nameKey, roster: rosterIds(squad) });
    await transition(ctx, squad, "finalize", { invitations, finalizedAt: now });
    await notifyCaptain(
      ctx,
      tournament,
      squad,
      "Squad menunggu persetujuan Admin",
      `Semua pemain ${squad.name} sudah menerima undangan. Pendaftaran otomatis masuk review admin.`,
      `ready:${now}`,
    );
  }
  if (accept) await declineOtherInvitations(ctx, squads, squad._id, member._id, name, now);
  return { status: next };
}

// One squad per member per event: the member's other open invitations are declined.
async function declineOtherInvitations(
  ctx: MutationCtx,
  squads: Awaited<ReturnType<typeof listSquads>>,
  joinedSquadId: Id<"tournamentSquads">,
  profileId: Id<"profiles">,
  name: string,
  now: number,
) {
  for (const other of squads) {
    if (other._id === joinedSquadId || !LIVE.includes(other.status as SquadStatus)) continue;
    const open = liveInvite(other, profileId);
    if (!open || effectiveInviteStatus(open as unknown as SquadInvitation, now) !== "pending") {
      continue;
    }
    await ctx.db.patch(other._id, {
      invitations: other.invitations!.map((row) =>
        row === open ? { ...row, status: "rejected", respondedAt: now } : row,
      ),
      updatedAt: now,
    });
    const tournament = await squadTournament(ctx, other.tournamentId);
    await notifyCaptain(
      ctx,
      tournament,
      other,
      "Undangan squad ditolak",
      `${name} sudah bergabung dengan squad lain, jadi undangan ${other.name} otomatis ditolak.`,
      `${profileId}:auto-rejected:${now}`,
    );
  }
}

export async function resendSquadInvitationHandler(
  ctx: MutationCtx,
  { squadId, profileId }: { squadId: Id<"tournamentSquads">; profileId: Id<"profiles"> },
) {
  const captain = await requireRoomEligibleMemberProfile(ctx);
  const squad = await ctx.db.get(squadId);
  if (!squad || squad.captainProfileId !== captain._id) {
    throw new ConvexError("Squad tidak ditemukan.");
  }
  const tournament = await squadTournament(ctx, squad.tournamentId);
  await assertRegistrationOpen(ctx, tournament);
  if (squad.status === "held") throw new ConvexError("Squad ditahan. Hubungi admin.");
  const invite = liveInvite(squad, profileId);
  if (!invite) throw new ConvexError("Undangan tidak ditemukan.");
  const now = Date.now();
  const current = effectiveInviteStatus(invite as unknown as SquadInvitation, now);
  if (current === "accepted") throw new ConvexError("Pemain ini sudah menerima undangan.");
  if (current === "pending" && now - (invite.notifiedAt ?? 0) < RESEND_COOLDOWN_MS) {
    throw new ConvexError("Undangan baru saja dikirim. Tunggu 10 menit sebelum kirim ulang.");
  }
  const renewed: Invitation = {
    profileId,
    role: invite.role,
    status: "pending",
    invitedAt: now,
    expiresAt: await inviteDeadline(ctx, tournament, now),
    notifiedAt: now,
  };
  await ctx.db.patch(squad._id, {
    invitations: [
      ...squad.invitations!.map((row) => (row === invite ? { ...row, status: "revoked" } : row)),
      renewed,
    ],
    updatedAt: now,
  });
  await sendInvitation(ctx, tournament, squad, renewed);
  return { ok: true };
}

export async function finalizeSquadHandler(
  ctx: MutationCtx,
  { squadId }: { squadId: Id<"tournamentSquads"> },
) {
  const captain = await requireRoomEligibleMemberProfile(ctx);
  const squad = await ctx.db.get(squadId);
  if (!squad || squad.captainProfileId !== captain._id) {
    throw new ConvexError("Squad tidak ditemukan.");
  }
  const tournament = await squadTournament(ctx, squad.tournamentId);
  await assertRegistrationOpen(ctx, tournament);
  nextSquadStatus(squad.status as SquadStatus, "finalize");
  if (!readiness(squad).ready) {
    throw new ConvexError("Masih ada pemain yang belum menerima undangan.");
  }
  await assertEligibleProfiles(ctx, [...squad.playerProfileIds, ...squad.substituteProfileIds]);
  const squads = await listSquads(ctx, tournament._id);
  assertNoConflicts(squads, { id: squad._id, nameKey: squad.nameKey, roster: rosterIds(squad) });
  const now = Date.now();
  const status = await transition(ctx, squad, "finalize", { finalizedAt: now, submittedAt: now });
  return { squadId, status };
}
