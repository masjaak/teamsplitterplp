import { ConvexError, type ObjectType } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import { canonicalActor, getTournament, listParticipants, writeAudit } from "./tournament_api_db";
import { cleanText } from "./tournament_api_validation";
import { repairFutureArchivedRoomArgs, updateSettingsArgs } from "./tournament_room_admin_args";

type UpdateSettingsArgs = ObjectType<typeof updateSettingsArgs>;
type RepairFutureArchivedRoomArgs = ObjectType<typeof repairFutureArchivedRoomArgs>;

export async function updateSettingsHandler(ctx: MutationCtx, args: UpdateSettingsArgs) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const tournament = await getTournament(ctx, args.tournamentId);
  const room: any = await ctx.db.get(tournament.roomId);
  if (!room) throw new ConvexError("Room tournament tidak ditemukan.");
  const name = cleanText(args.name, "Nama tournament", 120);
  if (!["WIB", "WITA", "WIT"].includes(args.timezoneLabel)) {
    throw new ConvexError("Zona waktu harus WIB, WITA, atau WIT.");
  }
  const matchTime = new Date(args.matchAt).getTime();
  const deadlineTime = new Date(args.registrationDeadlineAt).getTime();
  if (Number.isNaN(matchTime) || Number.isNaN(deadlineTime)) {
    throw new ConvexError("Tanggal event atau deadline tidak valid.");
  }
  if (deadlineTime >= matchTime) {
    throw new ConvexError("Deadline registration harus sebelum waktu pertandingan.");
  }
  const timeLabel = (iso: string) => {
    const match = /T(\d{2}):(\d{2})/.exec(iso);
    return match ? `${match[1]}.${match[2]}` : "";
  };
  const actor = await canonicalActor(ctx, session);
  const now = Date.now();
  await ctx.db.patch(tournament._id, { name, updatedAt: now, updatedBy: actor });
  await ctx.db.patch(room._id, {
    matchAt: args.matchAt,
    matchTime: timeLabel(args.matchAt) || room.matchTime,
    registrationDeadlineAt: args.registrationDeadlineAt,
    registrationDeadline: timeLabel(args.registrationDeadlineAt) || room.registrationDeadline,
    registrationAutoCloseAt: args.registrationDeadlineAt,
    timezoneLabel: args.timezoneLabel,
    updatedAt: now,
  });
  await writeAudit(ctx, {
    roomId: room._id,
    tournamentId: tournament._id,
    actor,
    action: "tournament.settings.update",
    before: JSON.stringify({
      name: tournament.name,
      matchAt: room.matchAt,
      registrationDeadlineAt: room.registrationDeadlineAt,
    }),
    after: JSON.stringify({
      name,
      matchAt: args.matchAt,
      registrationDeadlineAt: args.registrationDeadlineAt,
    }),
  });
  return { updated: true };
}

export async function repairFutureArchivedRoomHandler(
  ctx: MutationCtx,
  args: RepairFutureArchivedRoomArgs,
) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const tournament = await getTournament(ctx, args.tournamentId);
  const room: any = await ctx.db.get(tournament.roomId);
  if (!room) throw new ConvexError("Room tournament tidak ditemukan.");
  const eventTime = room.matchAt ? new Date(room.matchAt).getTime() : Number.NaN;
  if (room.status !== "Archived" || Number.isNaN(eventTime) || eventTime <= Date.now()) {
    throw new ConvexError("Repair hanya tersedia untuk room archived dengan event di masa depan.");
  }
  const participants = await listParticipants(ctx, tournament._id);
  const matches = await ctx.db
    .query("tournamentMatches")
    .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournament._id))
    .collect();
  const deadline = room.registrationDeadlineAt
    ? new Date(room.registrationDeadlineAt).getTime()
    : Number.NaN;
  const deadlinePassed = !Number.isNaN(deadline) && deadline <= Date.now();
  const report = {
    dryRun: args.dryRun,
    tournamentId: tournament._id,
    roomId: room._id,
    participantCount: participants.length,
    matchCount: matches.length,
    matchResultCount: matches.filter((match: any) => match.status === "finished").length,
    repairAction: "restore_future_event",
  };
  if (args.dryRun) return report;
  const now = Date.now();
  await ctx.db.patch(room._id, {
    status: "Open",
    archivedAt: undefined,
    registrationState: "closed",
    registrationClosedAt: now,
    registrationClosedReason: deadlinePassed ? "deadline" : "manual",
    registrationAutoCloseAt: room.registrationDeadlineAt,
    updatedAt: now,
  });
  await writeAudit(ctx, {
    roomId: room._id,
    tournamentId: tournament._id,
    actor: await canonicalActor(ctx, session),
    action: "tournament.room.future_archive_repair",
    before: JSON.stringify({ status: room.status, archivedAt: room.archivedAt }),
    after: JSON.stringify({ status: "Open", registrationState: "closed" }),
  });
  return { ...report, dryRun: false, repaired: true };
}
