import { ConvexError } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import { normalizeRoomSlug, validateRoomSlug, SLUG_ERRORS } from "./roomSlug";
import { nextDefaultSchedule } from "./roomTime";
import {
  adminLabel,
  randomRoomCode,
  ROOM_DEFAULTS,
  sanitizeMaxPlayers,
  sanitizeText,
  sanitizeTzLabel,
} from "./roomShared";
import type { AdminRoomArgs, CreateRoomArgs, UpdateRoomArgs } from "./roomHandlerTypes";
import { effectiveTeamJoinEnabled } from "./roomJoinPolicy";
import { isAutomationExecutionEnabled } from "./lib/runtimeEnvironment";
import { notifyRoomLifecycle } from "./tournament_lifecycle_notifications";

export const createRoomHandler = async (ctx: MutationCtx, args: CreateRoomArgs) => {
  await requireAdminCapability(ctx, args.adminToken, "tournament_management");
  let roomCode = "";

  // Re-normalize and validate any custom code on the server.
  if (args.customRoomCode !== undefined && args.customRoomCode.trim() !== "") {
    const normalized = normalizeRoomSlug(args.customRoomCode);
    const validation = validateRoomSlug(normalized);
    if (!validation.ok) throw new ConvexError(validation.error);
    const dup = await ctx.db
      .query("rooms")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", normalized))
      .unique();
    if (dup) throw new ConvexError(SLUG_ERRORS.duplicate);
    roomCode = normalized;
  }

  if (!roomCode) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = randomRoomCode();
      const duplicate = await ctx.db
        .query("rooms")
        .withIndex("by_roomCode", (q) => q.eq("roomCode", candidate))
        .unique();
      if (!duplicate) {
        roomCode = candidate;
        break;
      }
    }
    if (!roomCode) throw new ConvexError("Gagal generate roomCode unik. Coba sekali lagi.");
  }

  const now = Date.now();
  const tzLabel = sanitizeTzLabel(args.timezoneLabel);
  const fallback = nextDefaultSchedule(new Date(now), tzLabel);
  const matchAt =
    args.matchAt && args.matchAt.trim() !== "" ? args.matchAt.trim() : fallback.matchAt;
  const registrationDeadlineAt =
    args.registrationDeadlineAt && args.registrationDeadlineAt.trim() !== ""
      ? args.registrationDeadlineAt.trim()
      : fallback.registrationDeadlineAt;
  const registrationStartsAt = args.registrationStartsAt?.trim();
  if (
    args.registrationStartsAt !== undefined &&
    (!registrationStartsAt || Number.isNaN(new Date(registrationStartsAt).getTime()))
  ) {
    throw new ConvexError("Tanggal mulai pendaftaran tidak valid.");
  }

  const id = await ctx.db.insert("rooms", {
    roomCode,
    title: sanitizeText(args.title, ROOM_DEFAULTS.title),
    status: "Open",
    matchTime: sanitizeText(args.matchTime, ROOM_DEFAULTS.matchTime),
    registrationDeadline: sanitizeText(
      args.registrationDeadline,
      ROOM_DEFAULTS.registrationDeadline,
    ),
    maxPlayers: sanitizeMaxPlayers(args.maxPlayers),
    closedMessage: sanitizeText(args.closedMessage, ROOM_DEFAULTS.closedMessage),
    matchAt,
    registrationDeadlineAt,
    registrationStartsAt,
    registrationState: "open",
    registrationOpenedAt: now,
    registrationAutoCloseAt: registrationDeadlineAt,
    timezoneLabel: tzLabel,
    // New rooms default to team join ON; an explicit false starts Solo-Only.
    teamJoinEnabled: args.teamJoinEnabled ?? true,
    createdAt: now,
    updatedAt: now,
  });

  return { id, roomCode };
};

export const updateRoomHandler = async (
  ctx: MutationCtx,
  { adminToken, id, patch }: UpdateRoomArgs,
) => {
  const { session } = await requireAdminCapability(ctx, adminToken, "tournament_management");
  const existing = await ctx.db.get(id);
  if (!existing) throw new ConvexError("Room tidak ditemukan.");

  if (
    patch.maxPlayers !== undefined &&
    (!Number.isFinite(patch.maxPlayers) || patch.maxPlayers < 5)
  ) {
    throw new ConvexError("Max players minimal 5.");
  }
  if (
    patch.status !== undefined &&
    patch.status !== "Open" &&
    patch.status !== "Closed" &&
    patch.status !== "Archived" &&
    patch.status !== "Finished"
  ) {
    throw new ConvexError("Status room harus Open, Closed, Archived, atau Finished.");
  }
  if (patch.closedMessage !== undefined && !patch.closedMessage.trim()) {
    throw new ConvexError("Closed message tidak boleh kosong.");
  }
  if (
    patch.timezoneLabel !== undefined &&
    patch.timezoneLabel !== "WIB" &&
    patch.timezoneLabel !== "WITA" &&
    patch.timezoneLabel !== "WIT"
  ) {
    throw new ConvexError("Zona waktu harus WIB, WITA, atau WIT.");
  }

  const next: Partial<{
    title: string;
    matchTime: string;
    registrationDeadline: string;
    maxPlayers: number;
    closedMessage: string;
    status: string;
    matchAt: string;
    registrationDeadlineAt: string;
    registrationStartsAt: string;
    registrationAutoCloseAt: string;
    timezoneLabel: string;
    teamJoinEnabled: boolean;
    updatedAt: number;
  }> = { updatedAt: Date.now() };

  if (patch.title !== undefined) next.title = sanitizeText(patch.title, existing.title);
  if (patch.matchTime !== undefined)
    next.matchTime = sanitizeText(patch.matchTime, existing.matchTime);
  if (patch.registrationDeadline !== undefined) {
    next.registrationDeadline = sanitizeText(
      patch.registrationDeadline,
      existing.registrationDeadline,
    );
  }
  if (patch.maxPlayers !== undefined) next.maxPlayers = patch.maxPlayers;
  if (patch.closedMessage !== undefined)
    next.closedMessage = sanitizeText(patch.closedMessage, existing.closedMessage);
  if (patch.status !== undefined) next.status = patch.status;
  if (patch.matchAt !== undefined) next.matchAt = patch.matchAt.trim();
  if (patch.registrationDeadlineAt !== undefined) {
    next.registrationDeadlineAt = patch.registrationDeadlineAt.trim();
    next.registrationAutoCloseAt = patch.registrationDeadlineAt.trim();
  }
  if (patch.registrationStartsAt !== undefined) {
    const startsAt = patch.registrationStartsAt.trim();
    if (!startsAt || Number.isNaN(new Date(startsAt).getTime())) {
      throw new ConvexError("Tanggal mulai pendaftaran tidak valid.");
    }
    next.registrationStartsAt = startsAt;
  }
  if (patch.timezoneLabel !== undefined) next.timezoneLabel = patch.timezoneLabel;

  // Existing rooms without this field still resolve to ON; persist only explicit toggles.
  if (patch.teamJoinEnabled !== undefined) next.teamJoinEnabled = patch.teamJoinEnabled;
  await ctx.db.patch(id, next);
  await notifyRoomLifecycle(ctx, existing, (await ctx.db.get(id))!);

  // Best-effort audit after the room patch; audit failure never rolls back the room update.
  if (patch.teamJoinEnabled !== undefined) {
    const effectiveBefore = effectiveTeamJoinEnabled(existing);
    const newValue = Boolean(patch.teamJoinEnabled);
    if (effectiveBefore !== newValue) {
      try {
        const sessionRow = session as { adminId?: string; label?: string };
        let actorLabel = sessionRow.label ?? "Admin";
        if (sessionRow.adminId) {
          const admin = await ctx.db.get(sessionRow.adminId as never);
          if (admin) {
            const adminRow = admin as { label?: string; username?: string };
            actorLabel = adminRow.label ?? adminRow.username ?? actorLabel;
          }
        }
        await ctx.db.insert("auditLogs", {
          roomId: id,
          action: "room.team_join_policy",
          actorLabel,
          targetType: "room",
          targetId: String(id),
          before: effectiveBefore ? "on" : "off",
          after: newValue ? "on" : "off",
          createdAt: Date.now(),
        });
      } catch {
        // Best-effort audit; never throw after the patch succeeded.
      }
    }
  }

  return null;
};

export const openRoomHandler = async (ctx: MutationCtx, { adminToken, id }: AdminRoomArgs) => {
  await requireAdminCapability(ctx, adminToken, "tournament_management");
  const room = await ctx.db.get(id);
  if (!room) throw new ConvexError("Room tidak ditemukan.");
  await ctx.db.patch(id, { status: "Open", archivedAt: undefined, updatedAt: Date.now() });
  return null;
};

export const closeRoomHandler = async (ctx: MutationCtx, { adminToken, id }: AdminRoomArgs) => {
  await requireAdminCapability(ctx, adminToken, "tournament_management");
  const room = await ctx.db.get(id);
  if (!room) throw new ConvexError("Room tidak ditemukan.");
  await ctx.db.patch(id, { status: "Closed", updatedAt: Date.now() });
  return null;
};

export const openRegistrationHandler = async (
  ctx: MutationCtx,
  { adminToken, id }: AdminRoomArgs,
) => {
  const { session } = await requireAdminCapability(ctx, adminToken, "tournament_management");
  const room = await ctx.db.get(id);
  if (!room) throw new ConvexError("Room tidak ditemukan.");
  if (room.status === "Archived" || room.status === "Finished") {
    throw new ConvexError("Room archived atau finished tidak dapat membuka registration.");
  }
  const closeAt = room.registrationAutoCloseAt ?? room.registrationDeadlineAt;
  const closeTime = closeAt ? new Date(closeAt).getTime() : undefined;
  if (closeAt && Number.isNaN(closeTime))
    throw new ConvexError("Deadline registration tidak valid.");
  if (closeTime !== undefined && closeTime <= Date.now()) {
    throw new ConvexError(
      "Deadline auto-close sudah lewat. Perbarui deadline sebelum membuka kembali registration.",
    );
  }
  const now = Date.now();
  await ctx.db.patch(id, {
    status: room.status === "Closed" ? "Open" : room.status,
    registrationState: "open",
    registrationOpenedAt: now,
    registrationClosedAt: undefined,
    registrationClosedReason: undefined,
    updatedAt: now,
  });
  await ctx.db.insert("auditLogs", {
    roomId: id,
    action: "room.registration.open",
    actorLabel: await adminLabel(ctx, session),
    targetType: "room",
    targetId: String(id),
    before: room.registrationState ?? room.status,
    after: "open",
    createdAt: now,
  });
  return { state: "open" };
};

export const closeRegistrationHandler = async (
  ctx: MutationCtx,
  { adminToken, id }: AdminRoomArgs,
) => {
  const { session } = await requireAdminCapability(ctx, adminToken, "tournament_management");
  const room = await ctx.db.get(id);
  if (!room) throw new ConvexError("Room tidak ditemukan.");
  const now = Date.now();
  await ctx.db.patch(id, {
    registrationState: "closed",
    registrationClosedAt: now,
    registrationClosedReason: "manual",
    updatedAt: now,
  });
  await ctx.db.insert("auditLogs", {
    roomId: id,
    action: "room.registration.close",
    actorLabel: await adminLabel(ctx, session),
    targetType: "room",
    targetId: String(id),
    before: room.registrationState ?? room.status,
    after: "closed:manual",
    createdAt: now,
  });
  return { state: "closed", reason: "manual" };
};

export const autoCloseRegistrationsHandler = async (ctx: MutationCtx) => {
  if (!isAutomationExecutionEnabled()) return { closed: 0, skipped: true as const };
  const rooms = await ctx.db
    .query("rooms")
    .withIndex("by_registrationState", (q) => q.eq("registrationState", "open"))
    .collect();
  const now = Date.now();
  let closed = 0;
  for (const room of rooms) {
    const closeAt = room.registrationAutoCloseAt ?? room.registrationDeadlineAt;
    const closeTime = closeAt ? new Date(closeAt).getTime() : Number.NaN;
    if (Number.isNaN(closeTime) || closeTime > now) continue;
    await ctx.db.patch(room._id, {
      registrationState: "closed",
      registrationClosedAt: now,
      registrationClosedReason: "deadline",
      updatedAt: now,
    });
    closed++;
  }
  return { closed };
};

export const archiveRoomHandler = async (ctx: MutationCtx, { adminToken, id }: AdminRoomArgs) => {
  await requireAdminCapability(ctx, adminToken, "tournament_management");
  const room = await ctx.db.get(id);
  if (!room) throw new ConvexError("Room tidak ditemukan.");
  const now = Date.now();
  await ctx.db.patch(id, { status: "Archived", archivedAt: now, updatedAt: now });
  await notifyRoomLifecycle(ctx, room, (await ctx.db.get(id))!);
  return null;
};

export const finishRoomHandler = async (ctx: MutationCtx, { adminToken, id }: AdminRoomArgs) => {
  await requireAdminCapability(ctx, adminToken, "tournament_management");
  const room = await ctx.db.get(id);
  if (!room) throw new ConvexError("Room tidak ditemukan.");
  if (room.status === "Archived") throw new ConvexError("Room ini sudah di-archive.");
  await ctx.db.patch(id, { status: "Finished", updatedAt: Date.now() });
  return null;
};
