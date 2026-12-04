import { ConvexError, type ObjectType } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { requireAdminAnyCapability, requireAdminCapability } from "./admin_auth";
import {
  canonicalActor,
  getTournament,
  listParticipants,
  listStageMatches,
  listStages,
  writeAudit,
} from "./tournament_api_db";
import {
  assertTeamReadiness,
  assertTeamRosterRevision,
  resolveTeamReadiness,
  startReadiness,
} from "./tournament_lifecycle_helpers";
import {
  tournamentTransition,
  type TournamentEvent,
  type TournamentStatus,
} from "./tournament_management_core";
import { TOURNAMENT_EVENTS, startStageArgs, transitionArgs } from "./tournament_lifecycle_args";

type TransitionArgs = ObjectType<typeof transitionArgs>;
type StartStageArgs = ObjectType<typeof startStageArgs>;

export async function transitionHandler(ctx: MutationCtx, args: TransitionArgs) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const tournament = await getTournament(ctx, args.tournamentId);
  if (!TOURNAMENT_EVENTS.includes(args.event as any)) {
    throw new ConvexError("Tournament event tidak valid.");
  }
  if (args.event === "restore") {
    if (tournament.status !== "archived")
      throw new ConvexError("Tournament tidak sedang diarsipkan.");
    if (!tournament.archivedFromStatus)
      throw new ConvexError(
        "Status asal sebelum archive tidak tersedia untuk tournament historis.",
      );
    const restored = tournamentTransition(
      "archived",
      "restore",
      tournament.archivedFromStatus as TournamentStatus,
    );
    if (!restored.ok) throw new ConvexError(restored.reason);
    const now = Date.now();
    const actor = await canonicalActor(ctx, session);
    await ctx.db.patch(tournament._id, {
      status: restored.state,
      archivedAt: undefined,
      archivedFromStatus: undefined,
      revision: tournament.revision + 1,
      updatedAt: now,
      updatedBy: actor,
    });
    await writeAudit(ctx, {
      roomId: tournament.roomId,
      tournamentId: tournament._id,
      actor,
      action: "tournament.restore",
      before: "archived",
      after: restored.state,
    });
    return {
      status: restored.state,
      idempotent: false,
      activeStageId: tournament.activeStageId,
      startedAt: tournament.startedAt,
    };
  }
  if (args.event === "start" && tournament.status === "ongoing") {
    return {
      status: "ongoing",
      idempotent: true,
      activeStageId: tournament.activeStageId,
      startedAt: tournament.startedAt,
    };
  }
  if (args.event === "open_registration" || args.event === "close_registration") {
    const registrationAlreadyOpen =
      args.event === "open_registration" && tournament.status === "registration_open";
    const registrationAlreadyClosed =
      args.event === "close_registration" && tournament.status === "registration_closed";
    const safeRoomClose =
      args.event === "close_registration" &&
      ["ready", "ongoing", "completed"].includes(tournament.status);
    const verdict =
      registrationAlreadyOpen || registrationAlreadyClosed || safeRoomClose
        ? ({ ok: true, state: tournament.status } as const)
        : tournamentTransition(
            tournament.status as TournamentStatus,
            args.event as TournamentEvent,
          );
    if (!verdict.ok) throw new ConvexError(verdict.reason);
    const room: any = await ctx.db.get(tournament.roomId);
    if (!room) throw new ConvexError("Room tournament tidak ditemukan.");
    if (["Archived", "Finished"].includes(room.status)) {
      throw new ConvexError("Room archived atau finished tidak dapat mengubah registration.");
    }
    const now = Date.now();
    const actor = await canonicalActor(ctx, session);
    if (args.event === "open_registration") {
      const startsAt = room.registrationStartsAt
        ? new Date(room.registrationStartsAt).getTime()
        : Number.NaN;
      if (room.registrationStartsAt && Number.isNaN(startsAt)) {
        throw new ConvexError("Tanggal mulai pendaftaran tidak valid.");
      }
      if (!Number.isNaN(startsAt) && startsAt > now) {
        throw new ConvexError("Tanggal mulai pendaftaran belum tiba.");
      }
      const closeAt = room.registrationAutoCloseAt ?? room.registrationDeadlineAt;
      const closeTime = closeAt ? new Date(closeAt).getTime() : Number.NaN;
      if (!Number.isNaN(closeTime) && closeTime <= now) {
        throw new ConvexError(
          "Deadline auto-close sudah lewat. Perbarui deadline sebelum membuka kembali registration.",
        );
      }
      await ctx.db.patch(room._id, {
        status: room.status === "Closed" ? "Open" : room.status,
        registrationState: "open",
        registrationOpenedAt: now,
        registrationClosedAt: undefined,
        registrationClosedReason: undefined,
        updatedAt: now,
      });
    } else {
      await ctx.db.patch(room._id, {
        registrationState: "closed",
        registrationClosedAt: now,
        registrationClosedReason: "manual",
        updatedAt: now,
      });
    }
    if (tournament.status !== verdict.state) {
      await ctx.db.patch(tournament._id, {
        status: verdict.state,
        updatedAt: now,
        updatedBy: actor,
      });
    }
    await writeAudit(ctx, {
      roomId: room._id,
      tournamentId: tournament._id,
      actor,
      action: `tournament.${args.event}`,
      before: tournament.status,
      after: verdict.state,
    });
    return {
      status: verdict.state,
      registrationState: args.event === "open_registration" ? "open" : "closed",
      idempotent: tournament.status === verdict.state,
    };
  }
  const verdict = tournamentTransition(
    tournament.status as TournamentStatus,
    args.event as TournamentEvent,
  );
  if (!verdict.ok) throw new ConvexError(verdict.reason);
  const stages = await listStages(ctx, tournament._id);
  const participants = (await listParticipants(ctx, tournament._id)).filter(
    (participant: any) => participant.status === "selected",
  );
  let activeStageId = tournament.activeStageId;
  if (args.event === "mark_ready") {
    if (tournament.registrationPolicy === "solo_v2" && tournament.rosterStatus !== "locked") {
      throw new ConvexError("Kunci roster sebelum menyiapkan bracket tournament.");
    }
    if (participants.length < 2 || stages.length === 0 || !["ready", "published"].includes(stages[0].status)) {
      throw new ConvexError("Participant dan stage pertama harus valid sebelum Ready.");
    }
  }
  if (args.event === "start") {
    const first = stages[0];
    const room = await ctx.db.get(tournament.roomId);
    if (!room) throw new ConvexError("Room tournament tidak ditemukan.");
    const matches = (
      await Promise.all(stages.map((stage) => listStageMatches(ctx, stage._id)))
    ).flat();
    const rosterReadiness = await resolveTeamReadiness(ctx, tournament, participants);
    assertTeamReadiness(rosterReadiness);
    assertTeamRosterRevision(first, rosterReadiness);
    const readiness = startReadiness(tournament, room, stages, participants, matches);
    if (!readiness.canStart) throw new ConvexError(readiness.blockers[0]);
    if (readiness.requiresConfirmation && !args.confirmEarlyStart) {
      throw new ConvexError(readiness.warnings[0]);
    }
    await ctx.db.patch(first._id, { status: "active", updatedAt: Date.now() });
    activeStageId = first._id;
  }
  if (
    args.event === "complete" &&
    stages.some((stage: any) => !["completed", "locked"].includes(stage.status))
  ) {
    throw new ConvexError("Semua stage harus selesai sebelum tournament ditutup.");
  }
  const actor = await canonicalActor(ctx, session);
  const now = Date.now();
  await ctx.db.patch(tournament._id, {
    status: verdict.state,
    ...(args.event === "archive" ? { archivedFromStatus: tournament.status } : {}),
    activeStageId,
    startedAt: args.event === "start" ? (tournament.startedAt ?? now) : tournament.startedAt,
    archivedAt: verdict.state === "archived" ? now : tournament.archivedAt,
    updatedAt: now,
    updatedBy: actor,
  });
  await writeAudit(ctx, {
    roomId: tournament.roomId,
    tournamentId: tournament._id,
    actor,
    action: `tournament.${args.event}`,
    before: tournament.status,
    after: verdict.state,
  });
  return {
    status: verdict.state,
    idempotent: false,
    activeStageId,
    startedAt: args.event === "start" ? (tournament.startedAt ?? now) : tournament.startedAt,
  };
}
export async function startStageHandler(ctx: MutationCtx, args: StartStageArgs) {
  const { session } = await requireAdminAnyCapability(ctx, args.adminToken, [
    "tournament_management",
    "bracket_match",
  ]);
  const tournament = await getTournament(ctx, args.tournamentId);
  if (tournament.status !== "ongoing") throw new ConvexError("Tournament belum berjalan.");
  const stage = await ctx.db.get(args.stageId);
  if (
    !stage ||
    stage.tournamentId !== tournament._id ||
    (stage.status !== "ready" && stage.status !== "published")
  ) {
    throw new ConvexError("Stage belum siap dimulai.");
  }
  const stages = await listStages(ctx, tournament._id);
  const previous = stages.find((candidate: any) => candidate.order === stage.order - 1);
  if (previous && previous.status !== "completed") {
    throw new ConvexError("Stage sebelumnya belum selesai.");
  }
  const participants = await listParticipants(ctx, tournament._id);
  const rosterReadiness = await resolveTeamReadiness(ctx, tournament, participants);
  assertTeamReadiness(rosterReadiness);
  assertTeamRosterRevision(stages[0], rosterReadiness);
  const actor = await canonicalActor(ctx, session);
  await ctx.db.patch(stage._id, { status: "active", updatedAt: Date.now() });
  await ctx.db.patch(tournament._id, {
    activeStageId: stage._id,
    updatedAt: Date.now(),
    updatedBy: actor,
  });
  await writeAudit(ctx, {
    roomId: tournament.roomId,
    tournamentId: tournament._id,
    actor,
    action: "tournament.stage.start",
    after: String(stage.order),
  });
  return { status: "active" };
}
