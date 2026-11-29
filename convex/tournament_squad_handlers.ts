import { ConvexError } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import { isEligibleMemberProfile, requireRoomEligibleMemberProfile } from "./authz";
import { toPreferredTeammateRow } from "./dataStrip";
import { canonicalActor, registrationProjection, writeAudit } from "./tournament_api_db";
import {
  canReceiveNotification,
  createNotification,
  resolveCanonicalNotificationOwner,
} from "./notificationModel";
import {
  DEFAULT_SQUAD_RULES,
  nextSquadStatus,
  normalizeSquadName,
  validateSquadRoster,
  type SquadEvent,
  type SquadStatus,
} from "./tournament_squad_rules";

const LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];
const LOGO_MAX_BYTES = 1024 * 1024;
const LIVE: SquadStatus[] = ["pending", "approved"];
const REVIEWABLE_TOURNAMENT_STATES = ["registration_open", "registration_closed"];

type Ctx = QueryCtx | MutationCtx;

async function squadTournament(ctx: Ctx, tournamentId: Id<"tournaments">) {
  const tournament = await ctx.db.get(tournamentId);
  if (!tournament || tournament.registrationPolicy !== "squad_v1") {
    throw new ConvexError("Turnamen ini tidak menerima pendaftaran squad.");
  }
  return tournament;
}

async function listSquads(ctx: Ctx, tournamentId: Id<"tournaments">) {
  return await ctx.db
    .query("tournamentSquads")
    .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournamentId))
    .collect();
}

function rosterIds(
  squad: Pick<Doc<"tournamentSquads">, "playerProfileIds" | "substituteProfileIds">,
) {
  return [...squad.playerProfileIds, ...squad.substituteProfileIds].map(String);
}

async function assertRegistrationOpen(ctx: Ctx, tournament: Doc<"tournaments">) {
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
    throw new ConvexError("Logo squad harus PNG, JPG atau WebP, maksimal 1 MB.");
  }
}

async function assertEligibleProfiles(ctx: Ctx, ids: Id<"profiles">[]) {
  for (const id of ids) {
    const profile = await ctx.db.get(id);
    if (!profile || !isEligibleMemberProfile(profile) || profile.participationStatus !== "active") {
      throw new ConvexError("Semua pemain harus member PLP terverifikasi dan aktif.");
    }
  }
}

function assertNoConflicts(
  squads: Doc<"tournamentSquads">[],
  candidate: { id?: Id<"tournamentSquads">; nameKey: string; roster: string[] },
) {
  const others = squads.filter(
    (squad) => squad._id !== candidate.id && LIVE.includes(squad.status as SquadStatus),
  );
  if (others.some((squad) => squad.nameKey === candidate.nameKey)) {
    throw new ConvexError("Nama squad sudah dipakai di turnamen ini.");
  }
  const taken = new Set(others.flatMap(rosterIds));
  if (candidate.roster.some((id) => taken.has(id))) {
    throw new ConvexError("Ada pemain yang sudah terdaftar di squad lain pada turnamen ini.");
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

async function transition(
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
    consentConfirmed: boolean;
  },
) {
  const captain = await requireRoomEligibleMemberProfile(ctx);
  const tournament = await squadTournament(ctx, args.tournamentId);
  await assertRegistrationOpen(ctx, tournament);
  if (args.consentConfirmed !== true) {
    throw new ConvexError("Konfirmasi dulu bahwa semua pemain sudah setuju didaftarkan.");
  }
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
        LIVE.includes(squad.status as SquadStatus) &&
        rosterIds(squad).includes(String(captain._id)),
    )
  ) {
    throw new ConvexError("Lu sudah terdaftar sebagai pemain di squad lain.");
  }

  const now = Date.now();
  const fields = {
    name,
    nameKey: key,
    logoStorageId: args.logoStorageId,
    playerProfileIds: args.playerProfileIds,
    substituteProfileIds: args.substituteProfileIds,
    consentConfirmedAt: now,
    submittedAt: now,
    rejectionReason: undefined,
    disputedByProfileIds: undefined,
  };
  if (existing) {
    const status = await transition(ctx, existing, "edit", fields);
    return { squadId: existing._id, status };
  }
  const squadId = await ctx.db.insert("tournamentSquads", {
    ...fields,
    tournamentId: tournament._id,
    captainProfileId: captain._id,
    status: "pending",
    createdAt: now,
    updatedAt: now,
  });
  return { squadId, status: "pending" as const };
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
  return {
    _id: squad._id,
    name: squad.name,
    status: squad.status,
    rejectionReason: squad.rejectionReason,
    logoUrl: await ctx.storage.getUrl(squad.logoStorageId),
    logoStorageId: squad.logoStorageId,
    captain: captain ? toPreferredTeammateRow(captain) : null,
    players: await rosterView(ctx, squad.playerProfileIds),
    substitutes: await rosterView(ctx, squad.substituteProfileIds),
    disputedCount: squad.disputedByProfileIds?.length ?? 0,
    submittedAt: squad.submittedAt,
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
  const mine = squads
    .filter((squad) => squad.status !== "withdrawn")
    .find(
      (squad) =>
        squad.captainProfileId === member._id || rosterIds(squad).includes(String(member._id)),
    );
  const approvedCount = squads.filter((squad) => squad.status === "approved").length;
  return {
    eligible: true as const,
    myProfileId: member._id,
    rules: tournament.squadRules ?? DEFAULT_SQUAD_RULES,
    capacity: tournament.squadCapacity ?? null,
    approvedCount,
    canEdit: tournament.status === "registration_open",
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
    decision: "approve" | "reject";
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
  if (args.decision === "reject") {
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
    after: JSON.stringify({ squadId: squad._id, name: squad.name, reason: args.reason }),
  });
  await notifySquadCaptain(ctx, squad, args.decision === "approve"
    ? { status: "approved", title: "Squad disetujui", body: `Squad ${squad.name} disetujui untuk ${tournament.name}.` }
    : {
        status: "rejected",
        title: "Squad ditolak",
        body: `Squad ${squad.name} ditolak untuk ${tournament.name}. Alasan: ${args.reason!.trim().slice(0, 300)}`,
      }, now);
  return { ok: true };
}

/** In-app note to the squad captain; skipped when the captain cannot receive it. */
async function notifySquadCaptain(
  ctx: MutationCtx,
  squad: Doc<"tournamentSquads">,
  message: { status: string; title: string; body: string },
  reviewedAt: number,
) {
  const profile = await ctx.db.get(squad.captainProfileId);
  const owner = profile ? await resolveCanonicalNotificationOwner(ctx, profile) : null;
  if (!owner || !canReceiveNotification(owner.profile, "verification")) return;
  try {
    await createNotification(ctx, {
      recipientClerkUserId: owner.ownerKey,
      type: "verification",
      title: message.title,
      body: message.body,
      priority: "normal",
      actionType: "open_inbox",
      sourceType: "tournament_squad",
      sourceReference: String(squad._id),
      dedupeKey: `squad-review:${squad._id}:${message.status}:${reviewedAt}`,
    });
  } catch {
    // The review itself already succeeded; a notification problem must not undo it.
  }
}
