import { ConvexError, type ObjectType } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import { getTournament, canonicalActor, writeAudit } from "./tournament_api_db";
import { loadActiveTeamCatalog } from "./teams";
import { COMPETITIVE_CORE_ROLES } from "./competitiveSelectionModel";
import { lockTournamentRosterArgs } from "./tournament_team_generation_args";
import { notifyMemberProfile } from "./notificationModel";

type LockRosterArgs = ObjectType<typeof lockTournamentRosterArgs>;

export async function lockTournamentRosterHandler(ctx: MutationCtx, args: LockRosterArgs) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const tournament = await getTournament(ctx, args.tournamentId);
  if (tournament.registrationPolicy !== "solo_v2") {
    throw new ConvexError("Roster lock ini hanya tersedia untuk event Tournament V2.");
  }
  if (tournament.rosterStatus === "locked") {
    return {
      rosterStatus: "locked" as const,
      revision: tournament.revision,
      idempotent: true,
    };
  }
  if (tournament.revision !== args.expectedRevision) {
    throw new ConvexError("Data tournament berubah. Muat ulang sebelum mengunci roster.");
  }
  if (tournament.status !== "registration_closed") {
    throw new ConvexError("Tutup pendaftaran sebelum mengunci roster.");
  }

  const room = await ctx.db.get(tournament.roomId);
  if (!room || !Number.isInteger(room.maxPlayers) || room.maxPlayers < 2) {
    throw new ConvexError("Kuota utama event tidak valid.");
  }
  const matches = await ctx.db
    .query("tournamentMatches")
    .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
    .collect();
  if (matches.length > 0) {
    throw new ConvexError("Roster tidak dapat dikunci setelah struktur match dibuat.");
  }

  const mainEntries = await ctx.db
    .query("players")
    .withIndex("by_tournamentId_registrationState", (q) =>
      q.eq("tournamentId", tournament._id).eq("tournamentRegistrationState", "main"),
    )
    .collect();
  const eligibleMain = mainEntries.filter((player) => player.isValid === true);
  if (eligibleMain.length !== room.maxPlayers) {
    throw new ConvexError(
      `Kuota utama harus tepat ${room.maxPlayers} sebelum roster dikunci. Saat ini ${eligibleMain.length}.`,
    );
  }
  const participantRows = await ctx.db
    .query("tournamentParticipants")
    .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
    .collect();
  const selectedParticipants = participantRows.filter(
    (participant) => participant.status === "selected",
  );
  const expectedPlayerIds = new Set(eligibleMain.map((player) => String(player._id)));

  if (tournament.participantMode === "team") {
    if (tournament.rosterStatus !== "review") {
      throw new ConvexError("Buat dan periksa preview team sebelum mengunci roster.");
    }
    if (room.maxPlayers % 5 !== 0) {
      throw new ConvexError("Kapasitas 5v5 harus dapat dibagi menjadi tim berisi lima pemain.");
    }
    const teams = selectedParticipants.filter((participant) => participant.sourceType === "team");
    const expectedTeamCount = room.maxPlayers / 5;
    if (teams.length !== expectedTeamCount) {
      throw new ConvexError(
        `Harus ada tepat ${expectedTeamCount} team terpilih sebelum roster dikunci.`,
      );
    }
    const catalog = await loadActiveTeamCatalog(ctx);
    const catalogKeys = new Set(catalog.map((team) => team.key));
    const assignedPlayers = new Set<string>();
    for (const team of teams) {
      if (!team.catalogIdentity || !catalogKeys.has(team.catalogIdentity.key)) {
        throw new ConvexError("Setiap team harus memakai identitas PLP yang tersedia.");
      }
      const roster = team.rosterPlayerIds ?? [];
      const snapshots = team.rosterSnapshots ?? [];
      const assignments = team.rosterRoleAssignments ?? [];
      if (roster.length !== 5 || snapshots.length !== 5 || assignments.length !== 5) {
        throw new ConvexError(
          `${team.displayName} harus memiliki lima pemain dengan snapshot lengkap.`,
        );
      }
      const rosterIds = roster.map(String);
      if (new Set(rosterIds).size !== 5) {
        throw new ConvexError(`${team.displayName} memiliki player ID ganda.`);
      }
      if (rosterIds.some((playerId) => !expectedPlayerIds.has(playerId))) {
        throw new ConvexError(`${team.displayName} memuat peserta di luar kuota utama.`);
      }
      const assignmentByPlayerId = new Map(
        assignments.map((assignment) => [String(assignment.playerId), assignment]),
      );
      const snapshotByPlayerId = new Map(
        snapshots.map((snapshot) => [String(snapshot.playerId), snapshot]),
      );
      const coveredRoles = new Set<string>();
      for (const playerId of rosterIds) {
        if (assignedPlayers.has(playerId)) {
          throw new ConvexError("Satu peserta tidak boleh berada di lebih dari satu team.");
        }
        assignedPlayers.add(playerId);
        const assignment = assignmentByPlayerId.get(playerId);
        const snapshot = snapshotByPlayerId.get(playerId);
        if (!assignment || !snapshot || assignment.assignedRole !== snapshot.assignedRole) {
          throw new ConvexError(`${team.displayName} memiliki role snapshot yang tidak cocok.`);
        }
        if (!(COMPETITIVE_CORE_ROLES as readonly string[]).includes(assignment.assignedRole)) {
          throw new ConvexError(`${team.displayName} memiliki role yang tidak didukung.`);
        }
        if (coveredRoles.has(assignment.assignedRole)) {
          throw new ConvexError(`${team.displayName} memiliki role kompetitif ganda.`);
        }
        const sourceRole = assignment.fallbackUsed ? snapshot.secondaryRole : snapshot.primaryRole;
        if (sourceRole !== assignment.assignedRole) {
          throw new ConvexError(
            `${team.displayName} memakai role yang tidak tercatat pada snapshot peserta.`,
          );
        }
        coveredRoles.add(assignment.assignedRole);
      }
      if (COMPETITIVE_CORE_ROLES.some((role) => !coveredRoles.has(role))) {
        throw new ConvexError(`${team.displayName} belum mencakup lima role utama.`);
      }
    }
    if (assignedPlayers.size !== expectedPlayerIds.size) {
      throw new ConvexError("Roster team belum memuat semua peserta utama tepat satu kali.");
    }
  } else if (tournament.participantMode === "individual") {
    if (tournament.rosterStatus !== "pending") {
      throw new ConvexError("Status roster individual tidak valid untuk dikunci.");
    }
    const individuals = selectedParticipants.filter(
      (participant) => participant.sourceType === "player" && participant.sourcePlayerId,
    );
    const individualIds = individuals.map((participant) => String(participant.sourcePlayerId));
    if (
      individualIds.length !== room.maxPlayers ||
      new Set(individualIds).size !== room.maxPlayers ||
      individualIds.some((playerId) => !expectedPlayerIds.has(playerId))
    ) {
      throw new ConvexError("Entrant 1vs1 terpilih harus sama persis dengan kuota utama.");
    }
  } else {
    throw new ConvexError("Mode participant tournament tidak valid.");
  }

  const now = Date.now();
  const actor = await canonicalActor(ctx, session);
  const revision = tournament.revision + 1;
  await ctx.db.patch(tournament._id, {
    rosterStatus: "locked",
    rosterLockedAt: now,
    rosterLockedBy: actor,
    revision,
    updatedAt: now,
    updatedBy: actor,
  });
  await writeAudit(ctx, {
    roomId: room._id,
    tournamentId: tournament._id,
    actor,
    action: "tournament.roster.lock",
    before: tournament.rosterStatus ?? "pending",
    after: JSON.stringify({ rosterStatus: "locked", revision }),
  });
  // Selected = the eligible main quota locked above.
  for (const player of eligibleMain) {
    if (!player.profileId) continue;
    await notifyMemberProfile(ctx, player.profileId, {
      title: "Kamu terpilih sebagai peserta",
      body: `Kamu masuk roster ${tournament.name}. Cek jadwal dan detail event.`,
      actionType: "open_room",
      actionReference: room.roomCode,
      sourceType: "tournament_roster",
      sourceReference: String(tournament._id),
      dedupeKey: `tournament-selected:${tournament._id}:${player.profileId}`,
    });
  }
  return { rosterStatus: "locked" as const, revision, idempotent: false };
}
