import { ConvexError, v, type ObjectType } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import { adminLabel } from "./roomShared";
import { hasCompetitiveResult } from "./tournament_management_core";

// Trash is a recoverable flag over the existing archive status (state machine in event_trash.integration.test.ts).
export const eventTrashArgs = { adminToken: v.string(), roomId: v.id("rooms") };
type EventTrashArgs = ObjectType<typeof eventTrashArgs>;

const PROTECTED_STATUSES = new Set(["ongoing", "completed"]);

/** Why this event may not go to Trash, or null when it may. Pure so the guard is easy to read. */
export function trashBlocker(input: {
  roomStatus: string;
  tournamentStatus?: string;
  archivedFromStatus?: string;
  hasResults: boolean;
}): string | null {
  const effective =
    input.tournamentStatus === "archived" ? input.archivedFromStatus : input.tournamentStatus;
  if (
    input.hasResults ||
    (effective && PROTECTED_STATUSES.has(effective)) ||
    input.roomStatus === "Finished"
  ) {
    return "Event ini sudah berjalan atau punya hasil pertandingan. Arsipkan saja agar riwayat tetap aman.";
  }
  return null;
}

async function loadEvent(ctx: MutationCtx, roomId: EventTrashArgs["roomId"]) {
  const room = await ctx.db.get(roomId);
  if (!room) throw new ConvexError("Event tidak ditemukan.");
  const tournament = await ctx.db
    .query("tournaments")
    .withIndex("by_roomId", (q) => q.eq("roomId", roomId))
    .first();
  return { room, tournament };
}

async function audit(
  ctx: MutationCtx,
  session: unknown,
  roomId: EventTrashArgs["roomId"],
  action: string,
  before: string,
  after: string,
) {
  await ctx.db.insert("auditLogs", {
    roomId,
    action,
    actorLabel: await adminLabel(ctx, session),
    targetType: "room",
    targetId: String(roomId),
    before,
    after,
    createdAt: Date.now(),
  });
}

export async function trashEventHandler(ctx: MutationCtx, args: EventTrashArgs) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const { room, tournament } = await loadEvent(ctx, args.roomId);
  if (room.deletedAt) return { idempotent: true };

  const matches = tournament
    ? await ctx.db
        .query("tournamentMatches")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournament._id))
        .collect()
    : [];
  // Test events may be trashed at any stage; their results never count as community history.
  const blocker = room.isTestEvent
    ? null
    : trashBlocker({
        roomStatus: room.status,
        tournamentStatus: tournament?.status,
        archivedFromStatus: tournament?.archivedFromStatus,
        hasResults: matches.some(hasCompetitiveResult),
      });
  if (blocker) throw new ConvexError(blocker);

  const now = Date.now();
  await ctx.db.patch(room._id, {
    deletedAt: now,
    deletedFromStatus: room.status,
    status: "Archived",
    archivedAt: room.archivedAt ?? now,
    registrationState: "closed",
    registrationClosedAt: room.registrationState === "closed" ? room.registrationClosedAt : now,
    registrationClosedReason:
      room.registrationState === "closed" ? room.registrationClosedReason : "manual",
    updatedAt: now,
  });
  if (tournament) {
    const alreadyArchived = tournament.status === "archived";
    await ctx.db.patch(tournament._id, {
      deletedAt: now,
      status: "archived",
      archivedAt: alreadyArchived ? tournament.archivedAt : now,
      archivedFromStatus: alreadyArchived ? tournament.archivedFromStatus : tournament.status,
      revision: tournament.revision + 1,
      updatedAt: now,
    });
  }
  await audit(ctx, session, room._id, "event.trash", room.status, "trash");
  return { idempotent: false };
}

export async function restoreEventFromTrashHandler(ctx: MutationCtx, args: EventTrashArgs) {
  const { session } = await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  const { room, tournament } = await loadEvent(ctx, args.roomId);
  if (!room.deletedAt) throw new ConvexError("Event ini tidak ada di Trash.");

  const now = Date.now();
  // Lands in the archive on purpose: registration and publication stay off until an admin reopens them.
  await ctx.db.patch(room._id, { deletedAt: undefined, updatedAt: now });
  if (tournament?.deletedAt) {
    await ctx.db.patch(tournament._id, {
      deletedAt: undefined,
      revision: tournament.revision + 1,
      updatedAt: now,
    });
  }
  await audit(ctx, session, room._id, "event.restore_from_trash", "trash", "Archived");
  return { status: "archived" as const };
}
