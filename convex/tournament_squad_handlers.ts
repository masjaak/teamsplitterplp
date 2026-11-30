import { ConvexError } from "convex/values";
import { LOGO_MAX_BYTES, LOGO_TYPES } from "./logo_rules";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import { isEligibleMemberProfile, requireRoomEligibleMemberProfile } from "./authz";
import { toPreferredTeammateRow } from "./dataStrip";
import { canonicalActor, registrationProjection, writeAudit } from "./tournament_api_db";
import { notifyMemberProfile } from "./notificationModel";
import {
  DEFAULT_SQUAD_RULES,
  effectiveInviteStatus,
  nextInviteStatus,
  nextSquadStatus,
  normalizeSquadName,
  squadReadiness,
  validateSquadRoster,
  type InviteRole,
  type SquadEvent,
  type SquadInvitation,
  type SquadStatus,
} from "./tournament_squad_rules";

export const LIVE: SquadStatus[] = ["draft", "pending", "held", "approved"];
const INVITE_TTL_MS = 48 * 3_600_000;
export const RESEND_COOLDOWN_MS = 10 * 60_000;
export const ROLE_LABEL: Record<InviteRole, string> = {
  player: "Pemain Utama",
  substitute: "Pemain Cadangan",
};

export type Invitation = NonNullable<Doc<"tournamentSquads">["invitations"]>[number];
const asRule = (rows: Invitation[] | undefined) => (rows ?? []) as unknown as SquadInvitation[];

export function readiness(squad: Doc<"tournamentSquads">, now = Date.now()) {
  // Legacy squads carry captain-confirmed consent and are treated as confirmed as-is.
  if (!squad.invitations) {
    const total = squad.playerProfileIds.length + squad.substituteProfileIds.length;
    return { accepted: total, pending: 0, rejected: 0, expired: 0, total, ready: true };
  }
  return squadReadiness(
    {
      playerProfileIds: squad.playerProfileIds.map(String),
      substituteProfileIds: squad.substituteProfileIds.map(String),
    },
    asRule(squad.invitations),
    now,
  );
}

// Members who have actually committed to this squad (accepted, or legacy roster).
export function committedIds(squad: Doc<"tournamentSquads">) {
  if (!LIVE.includes(squad.status as SquadStatus)) return [];
  if (!squad.invitations) return squad.status === "draft" ? [] : rosterIds(squad);
  const roster = new Set(rosterIds(squad));
  return squad.invitations
    .filter(
      (row) =>
        effectiveInviteStatus(row as SquadInvitation, Date.now()) === "accepted" &&
        roster.has(String(row.profileId)),
    )
    .map((row) => String(row.profileId));
}

export function liveInvite(squad: Doc<"tournamentSquads">, profileId: Id<"profiles">) {
  return [...(squad.invitations ?? [])]
    .reverse()
    .find((row) => row.profileId === profileId && row.status !== "revoked");
}

export async function inviteDeadline(ctx: Ctx, tournament: Doc<"tournaments">, now: number) {
  const room = await ctx.db.get(tournament.roomId);
  const deadline = Date.parse(room?.registrationDeadlineAt ?? "");
  const ttl = now + INVITE_TTL_MS;
  return Number.isFinite(deadline) && deadline > now ? Math.min(ttl, deadline) : ttl;
}

export async function roomAction(ctx: Ctx, tournament: Doc<"tournaments">) {
  const room = await ctx.db.get(tournament.roomId);
  return room
    ? { actionType: "open_room" as const, actionReference: room.roomCode }
    : { actionType: "open_inbox" as const };
}

export async function memberName(ctx: Ctx, profileId: Id<"profiles">) {
  const profile = await ctx.db.get(profileId);
  return profile?.displayName ?? "Member PLP";
}

export async function sendInvitation(
  ctx: MutationCtx,
  tournament: Doc<"tournaments">,
  squad: { _id: Id<"tournamentSquads">; name: string; captainProfileId: Id<"profiles"> },
  invite: Invitation,
) {
  const captainName = await memberName(ctx, squad.captainProfileId);
  await notifyMemberProfile(ctx, invite.profileId, {
    title: "Undangan squad",
    body: `Kamu diundang oleh ${captainName} untuk bergabung dengan ${squad.name} sebagai ${ROLE_LABEL[invite.role as InviteRole]} di ${tournament.name}.`,
    ...(await roomAction(ctx, tournament)),
    sourceType: "tournament_squad",
    sourceReference: String(squad._id),
    dedupeKey: `squad-invite:${squad._id}:${invite.profileId}:${invite.invitedAt}`,
  });
}

export async function notifyCaptain(
  ctx: MutationCtx,
  tournament: Doc<"tournaments">,
  squad: Doc<"tournamentSquads">,
  title: string,
  body: string,
  key: string,
) {
  await notifyMemberProfile(ctx, squad.captainProfileId, {
    title,
    body,
    ...(await roomAction(ctx, tournament)),
    sourceType: "tournament_squad",
    sourceReference: String(squad._id),
    dedupeKey: `squad:${squad._id}:${key}`,
  });
}
export const REVIEWABLE_TOURNAMENT_STATES = ["registration_open", "registration_closed"];

type Ctx = QueryCtx | MutationCtx;

export async function squadTournament(ctx: Ctx, tournamentId: Id<"tournaments">) {
  const tournament = await ctx.db.get(tournamentId);
  if (!tournament || tournament.registrationPolicy !== "squad_v1") {
    throw new ConvexError("Turnamen ini tidak menerima pendaftaran squad.");
  }
  return tournament;
}

export async function listSquads(ctx: Ctx, tournamentId: Id<"tournaments">) {
  return await ctx.db
    .query("tournamentSquads")
    .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournamentId))
    .collect();
}

export function rosterIds(
  squad: Pick<Doc<"tournamentSquads">, "playerProfileIds" | "substituteProfileIds">,
) {
  return [...squad.playerProfileIds, ...squad.substituteProfileIds].map(String);
}

export async function assertRegistrationOpen(ctx: Ctx, tournament: Doc<"tournaments">) {
  const room = await ctx.db.get(tournament.roomId);
  if (
    tournament.status !== "registration_open" ||
    !room ||
    registrationProjection(room).state !== "open"
  ) {
    throw new ConvexError("Pendaftaran squad belum dibuka atau sudah ditutup.");
  }
}

async function assertValidLogo(ctx: Ctx, storageId: Id<"_storage">) {
  const metadata = await ctx.db.system.get("_storage", storageId);
  if (
    !metadata ||
    !LOGO_TYPES.includes(metadata.contentType ?? "") ||
    metadata.size <= 0 ||
    metadata.size > LOGO_MAX_BYTES
  ) {
    throw new ConvexError("Logo squad harus PNG, JPG atau WebP, maksimal 2 MB.");
  }
}

export async function assertEligibleProfiles(ctx: Ctx, ids: Id<"profiles">[]) {
  for (const id of ids) {
    const profile = await ctx.db.get(id);
    if (!profile || !isEligibleMemberProfile(profile) || profile.participationStatus !== "active") {
      throw new ConvexError("Semua pemain harus member PLP terverifikasi dan aktif.");
    }
  }
}

export function assertNoConflicts(
  squads: Doc<"tournamentSquads">[],
  candidate: { id?: Id<"tournamentSquads">; nameKey: string; roster: string[] },
) {
  const others = squads.filter(
    (squad) => squad._id !== candidate.id && LIVE.includes(squad.status as SquadStatus),
  );
  if (others.some((squad) => squad.nameKey === candidate.nameKey)) {
    throw new ConvexError("Nama squad sudah dipakai di turnamen ini.");
  }
  const taken = new Set(others.flatMap(committedIds));
  if (candidate.roster.some((id) => taken.has(id))) {
    throw new ConvexError("Ada pemain yang sudah bergabung di squad lain pada turnamen ini.");
  }
}

// Removing a participant is only safe before any fixture references it.
async function detachParticipant(ctx: MutationCtx, squad: Doc<"tournamentSquads">) {
  if (!squad.participantId) return;
  const match = await ctx.db
    .query("tournamentMatches")
    .withIndex("by_tournamentId", (q) => q.eq("tournamentId", squad.tournamentId))
    .first();
  if (match) {
    throw new ConvexError("Fixture sudah dibuat. Perubahan squad harus lewat koreksi admin.");
  }
  await ctx.db.delete(squad.participantId);
}

export async function transition(
  ctx: MutationCtx,
  squad: Doc<"tournamentSquads">,
  event: SquadEvent,
  patch: Partial<Doc<"tournamentSquads">> = {},
) {
  const status = nextSquadStatus(squad.status as SquadStatus, event);
  if (squad.status === "approved" && status !== "approved") await detachParticipant(ctx, squad);
  await ctx.db.patch(squad._id, {
    ...patch,
    status,
    ...(status !== "approved" ? { participantId: undefined } : {}),
    updatedAt: Date.now(),
  });
  return status;
}

export async function generateSquadLogoUploadUrlHandler(ctx: MutationCtx) {
  await requireRoomEligibleMemberProfile(ctx);
  return await ctx.storage.generateUploadUrl();
}

export async function submitSquadHandler(
  ctx: MutationCtx,
  args: {
    tournamentId: Id<"tournaments">;
    squadId?: Id<"tournamentSquads">;
    name: string;
    logoStorageId: Id<"_storage">;
    playerProfileIds: Id<"profiles">[];
    substituteProfileIds: Id<"profiles">[];
    consentConfirmed?: boolean;
  },
) {
  const captain = await requireRoomEligibleMemberProfile(ctx);
  const tournament = await squadTournament(ctx, args.tournamentId);
  await assertRegistrationOpen(ctx, tournament);
  const { name, key } = normalizeSquadName(args.name);
  validateSquadRoster(
    args.playerProfileIds.map(String),
    args.substituteProfileIds.map(String),
    tournament.squadRules ?? DEFAULT_SQUAD_RULES,
  );
  await assertValidLogo(ctx, args.logoStorageId);
  await assertEligibleProfiles(ctx, [...args.playerProfileIds, ...args.substituteProfileIds]);

  const squads = await listSquads(ctx, tournament._id);
  const existing = args.squadId ? squads.find((squad) => squad._id === args.squadId) : undefined;
  if (args.squadId && (!existing || existing.captainProfileId !== captain._id)) {
    throw new ConvexError("Squad tidak ditemukan.");
  }
  if (existing?.status === "held")
    throw new ConvexError("Squad ditahan. Minta admin melanjutkan review sebelum mengubah roster.");
  if (
    !existing &&
    squads.some(
      (squad) =>
        squad.captainProfileId === captain._id && LIVE.includes(squad.status as SquadStatus),
    )
  ) {
    throw new ConvexError("Lu sudah mendaftarkan squad di turnamen ini.");
  }
  const roster = [...args.playerProfileIds, ...args.substituteProfileIds].map(String);
  assertNoConflicts(squads, { id: existing?._id, nameKey: key, roster });
  if (
    squads.some(
      (squad) =>
        squad._id !== existing?._id &&
        squad.captainProfileId !== captain._id &&
        committedIds(squad).includes(String(captain._id)),
    )
  ) {
    throw new ConvexError("Lu sudah terdaftar sebagai pemain di squad lain.");
  }

  const now = Date.now();
  const expiresAt = await inviteDeadline(ctx, tournament, now);
  const previous = existing?.invitations ?? [];
  const wanted: [Id<"profiles">, InviteRole][] = [
    ...args.playerProfileIds.map((id) => [id, "player"] as [Id<"profiles">, InviteRole]),
    ...args.substituteProfileIds.map((id) => [id, "substitute"] as [Id<"profiles">, InviteRole]),
  ];
  const kept: Invitation[] = [];
  const fresh: Invitation[] = [];
  for (const [profileId, role] of wanted) {
    const prior = previous.find(
      (row) => row.profileId === profileId && row.role === role && row.status !== "revoked",
    );
    if (prior) kept.push(prior);
    else if (profileId === captain._id) {
      // A playing PIC confirms their own participation by registering.
      fresh.push({
        profileId,
        role,
        status: "accepted",
        invitedAt: now,
        expiresAt,
        respondedAt: now,
      });
    } else
      fresh.push({
        profileId,
        role,
        status: "pending",
        invitedAt: now,
        expiresAt,
        notifiedAt: now,
      });
  }
  const revoked = previous
    .filter((row) => row.status !== "revoked" && !kept.includes(row))
    .map((row) => ({ ...row, status: "revoked" }));
  const history = previous.filter((row) => row.status === "revoked");
  const invitations = [...history, ...revoked, ...kept, ...fresh];

  const fields = {
    name,
    nameKey: key,
    logoStorageId: args.logoStorageId,
    playerProfileIds: args.playerProfileIds,
    substituteProfileIds: args.substituteProfileIds,
    invitations,
    consentConfirmedAt: undefined,
    submittedAt: now,
    rejectionReason: undefined,
    disputedByProfileIds: undefined,
  };
  const ready = squadReadiness(
    {
      playerProfileIds: roster.slice(0, args.playerProfileIds.length),
      substituteProfileIds: roster.slice(args.playerProfileIds.length),
    },
    asRule(invitations),
    now,
  ).ready;
  let squadId: Id<"tournamentSquads">;
  let status: SquadStatus;
  if (existing) {
    const rosterChanged = fresh.length > 0 || revoked.length > 0 || !existing.invitations;
    const event: SquadEvent = rosterChanged || !ready ? "invite" : "edit";
    status = await transition(ctx, existing, event, {
      ...fields,
      ...(event === "invite" ? { finalizedAt: undefined } : {}),
    });
    squadId = existing._id;
  } else {
    status = "draft";
    squadId = await ctx.db.insert("tournamentSquads", {
      ...fields,
      tournamentId: tournament._id,
      captainProfileId: captain._id,
      status,
      createdAt: now,
      updatedAt: now,
    });
  }
  const squadRef = { _id: squadId, name, captainProfileId: captain._id };
  for (const invite of fresh) {
    if (invite.status === "pending") await sendInvitation(ctx, tournament, squadRef, invite);
  }
  for (const invite of revoked) {
    await notifyMemberProfile(ctx, invite.profileId, {
      title: "Undangan squad dibatalkan",
      body: `Undangan ${name} untuk ${tournament.name} dibatalkan oleh PIC.`,
      ...(await roomAction(ctx, tournament)),
      sourceType: "tournament_squad",
      sourceReference: String(squadId),
      dedupeKey: `squad-revoke:${squadId}:${invite.profileId}:${now}`,
    });
  }
  return { squadId, status };
}

export async function withdrawSquadHandler(
  ctx: MutationCtx,
  { squadId }: { squadId: Id<"tournamentSquads"> },
) {
  const captain = await requireRoomEligibleMemberProfile(ctx);
  const squad = await ctx.db.get(squadId);
  if (!squad || squad.captainProfileId !== captain._id)
    throw new ConvexError("Squad tidak ditemukan.");
  const tournament = await squadTournament(ctx, squad.tournamentId);
  await assertRegistrationOpen(ctx, tournament);
  return { status: await transition(ctx, squad, "withdraw") };
}

export async function disputeSquadRosterHandler(
  ctx: MutationCtx,
  { squadId }: { squadId: Id<"tournamentSquads"> },
) {
  const member = await requireRoomEligibleMemberProfile(ctx);
  const squad = await ctx.db.get(squadId);
  if (
    !squad ||
    !rosterIds(squad).includes(String(member._id)) ||
    squad.captainProfileId === member._id
  ) {
    throw new ConvexError("Squad tidak ditemukan.");
  }
  const tournament = await squadTournament(ctx, squad.tournamentId);
  if (!REVIEWABLE_TOURNAMENT_STATES.includes(tournament.status)) {
    throw new ConvexError("Roster sudah dikunci. Hubungi admin.");
  }
  const disputed = [...new Set([...(squad.disputedByProfileIds ?? []), member._id])];
  return { status: await transition(ctx, squad, "dispute", { disputedByProfileIds: disputed }) };
}

async function rosterView(ctx: Ctx, ids: Id<"profiles">[]) {
  const rows = await Promise.all(ids.map((id) => ctx.db.get(id)));
  return rows.filter((row): row is Doc<"profiles"> => row !== null).map(toPreferredTeammateRow);
}

async function squadView(ctx: Ctx, squad: Doc<"tournamentSquads">) {
  const captain = await ctx.db.get(squad.captainProfileId);
  const confirmation = readiness(squad);
  return {
    _id: squad._id,
    name: squad.name,
    status: squad.status === "draft" && confirmation.ready ? "pending" : squad.status,
    rejectionReason: squad.rejectionReason,
    holdReason: squad.holdReason,
    logoUrl: await ctx.storage.getUrl(squad.logoStorageId),
    logoStorageId: squad.logoStorageId,
    captain: captain ? toPreferredTeammateRow(captain) : null,
    players: await rosterView(ctx, squad.playerProfileIds),
    substitutes: await rosterView(ctx, squad.substituteProfileIds),
    disputedCount: squad.disputedByProfileIds?.length ?? 0,
    submittedAt: squad.submittedAt,
    finalizedAt: squad.finalizedAt ?? null,
    consentModel: squad.invitations ? ("invitation" as const) : ("captain_confirmed" as const),
    readiness: confirmation,
    invitations: await Promise.all(
      (squad.invitations ?? [])
        .filter((row) => row.status !== "revoked")
        .map(async (row) => ({
          profileId: row.profileId,
          role: row.role,
          status: effectiveInviteStatus(row as unknown as SquadInvitation, Date.now()),
          expiresAt: row.expiresAt,
          respondedAt: row.respondedAt ?? null,
          confirmationSource:
            row.confirmationSource ?? (row.status === "accepted" ? "member" : null),
          displayName: await memberName(ctx, row.profileId),
        })),
    ),
  };
}

// Captain or listed player sees their own squad; nobody sees other squads' rosters here.
export async function getMySquadHandler(
  ctx: QueryCtx,
  { tournamentId }: { tournamentId: Id<"tournaments"> },
) {
  const tournament = await squadTournament(ctx, tournamentId);
  // Reactive query: report ineligibility as data so the member page can explain it.
  const member = await requireRoomEligibleMemberProfile(ctx).catch(() => null);
  if (!member) return { eligible: false as const };
  const squads = await listSquads(ctx, tournamentId);
  const mine =
    squads.find(
      (squad) =>
        (squad.captainProfileId === member._id && LIVE.includes(squad.status as SquadStatus)) ||
        committedIds(squad).includes(String(member._id)),
    ) ??
    [...squads]
      .reverse()
      .find(
        (squad) =>
          squad.status === "rejected" &&
          (squad.captainProfileId === member._id || rosterIds(squad).includes(String(member._id))),
      );
  const approvedCount = squads.filter((squad) => squad.status === "approved").length;
  const now = Date.now();
  const room = await ctx.db.get(tournament.roomId);
  const invitations = await Promise.all(
    squads
      .filter((squad) => squad._id !== mine?._id && LIVE.includes(squad.status as SquadStatus))
      .flatMap((squad) => {
        const invite = liveInvite(squad, member._id);
        if (!invite) return [];
        const status = effectiveInviteStatus(invite as unknown as SquadInvitation, now);
        return status === "pending" || status === "expired" ? [{ squad, invite, status }] : [];
      })
      .map(async ({ squad, invite, status }) => ({
        squadId: squad._id,
        squadName: squad.name,
        logoUrl: await ctx.storage.getUrl(squad.logoStorageId),
        captainName: await memberName(ctx, squad.captainProfileId),
        eventName: tournament.name,
        matchAt: room?.matchAt ?? null,
        role: invite.role,
        status,
        expiresAt: invite.expiresAt,
      })),
  );
  return {
    eligible: true as const,
    myProfileId: member._id,
    rules: tournament.squadRules ?? DEFAULT_SQUAD_RULES,
    capacity: tournament.squadCapacity ?? null,
    approvedCount,
    canEdit: tournament.status === "registration_open",
    invitations,
    squad: mine
      ? { ...(await squadView(ctx, mine)), isCaptain: mine.captainProfileId === member._id }
      : null,
  };
}

export async function listSquadsAdminHandler(
  ctx: QueryCtx,
  { adminToken, tournamentId }: { adminToken: string; tournamentId: Id<"tournaments"> },
) {
  await requireAdminCapability(ctx, adminToken, "tournament_management");
  const tournament = await squadTournament(ctx, tournamentId);
  const squads = await listSquads(ctx, tournamentId);
  const participants = await ctx.db
    .query("tournamentParticipants")
    .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournamentId))
    .collect();
  const groupById = new Map(participants.map((row) => [String(row._id), row.group]));
  return {
    capacity: tournament.squadCapacity ?? null,
    rules: tournament.squadRules ?? DEFAULT_SQUAD_RULES,
    approvedCount: squads.filter((squad) => squad.status === "approved").length,
    pendingReviewCount: squads.filter(
      (squad) => squad.status === "pending" || (squad.status === "draft" && readiness(squad).ready),
    ).length,
    awaitingMembersCount: squads.filter(
      (squad) => squad.status === "draft" && !readiness(squad).ready,
    ).length,
    canReview: REVIEWABLE_TOURNAMENT_STATES.includes(tournament.status),
    squads: await Promise.all(
      squads
        .sort((a, b) => a.submittedAt - b.submittedAt)
        .map(async (squad) => ({
          ...(await squadView(ctx, squad)),
          group: squad.participantId ? (groupById.get(String(squad.participantId)) ?? null) : null,
        })),
    ),
  };
}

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
    if (!ready.ready && (!args.confirmPending || !args.reason?.trim())) {
      throw new ConvexError(
        "Konfirmasi admin dan catatan wajib untuk undangan yang masih menunggu.",
      );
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
        adminConfirmationReason: args.reason!.trim().slice(0, 300),
      };
    });
    if (!readiness({ ...squad, invitations }, now).ready)
      throw new ConvexError("Undangan roster tidak lengkap. Perbaiki roster terlebih dahulu.");
    await assertEligibleProfiles(ctx, [...squad.playerProfileIds, ...squad.substituteProfileIds]);
    assertNoConflicts(squads, { id: squad._id, nameKey: squad.nameKey, roster: rosterIds(squad) });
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
  for (const profileId of new Set([
    squad.captainProfileId,
    ...squad.playerProfileIds,
    ...squad.substituteProfileIds,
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
