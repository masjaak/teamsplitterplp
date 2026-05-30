import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  normalizeRoomSlug,
  validateRoomSlug,
  SLUG_ERRORS,
} from "./roomSlug";
import { nextDefaultSchedule, type TzLabel } from "./roomTime";

const DEFAULT_CLOSED_MESSAGE =
  "Form mabar sudah ditutup. Tunggu admin share hasil split team di grup WhatsApp.";

const ROOM_DEFAULTS = {
  title: "Mabar Pak Login Pak",
  status: "Open",
  matchTime: "21.00",
  registrationDeadline: "20.50",
  maxPlayers: 50,
  closedMessage: DEFAULT_CLOSED_MESSAGE,
};

// 6-character lowercase alphanumeric code (skips visually confusing chars).
const CODE_ALPHABET = "abcdefghijkmnopqrstuvwxyz23456789";

function randomRoomCode(): string {
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

function sanitizeText(value: string | undefined, fallback: string): string {
  const next = value?.trim();
  return next && next.length > 0 ? next : fallback;
}

function sanitizeMaxPlayers(value: number | undefined): number {
  if (value === undefined) return ROOM_DEFAULTS.maxPlayers;
  if (!Number.isFinite(value) || value < 5) return ROOM_DEFAULTS.maxPlayers;
  return value;
}

function sanitizeTzLabel(value: string | undefined): TzLabel {
  if (value === "WIB" || value === "WITA" || value === "WIT") return value;
  return "WIB";
}

// ---------------------------------------------------------------------------
// Pure helpers (exported for unit tests; no DB dependency)
// ---------------------------------------------------------------------------

type CreatedAtRow = { createdAt?: number };

/**
 * Sort rows newest-first by createdAt. Rows with a missing/undefined
 * createdAt fall back to 0 so the comparator never returns NaN, which
 * would corrupt the sort.
 */
export function sortRoomsByCreatedAtDesc<T extends CreatedAtRow>(rows: T[]): T[] {
  return [...rows].sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
}

/**
 * Picks the most recent live (non-Archived) room. Returns null when no
 * live rooms exist.
 */
export function pickLatestActiveRoom<T extends CreatedAtRow & { status: string }>(
  rows: T[],
): T | null {
  const live = rows.filter((r) => r.status !== "Archived");
  if (live.length === 0) return null;
  return sortRoomsByCreatedAtDesc(live)[0];
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const listRooms = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("rooms").collect();
    return sortRoomsByCreatedAtDesc(rows);
  },
});

export const getActiveRooms = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("rooms")
      .withIndex("by_status", (q) => q.eq("status", "Open"))
      .collect();

    return sortRoomsByCreatedAtDesc(rows);
  },
});

export const getLatestActiveRoom = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("rooms").collect();
    return pickLatestActiveRoom(rows);
  },
});

export const getRoomByCode = query({
  args: {
    roomCode: v.string(),
  },
  handler: async (ctx, { roomCode }) => {
    const normalizedCode = roomCode.trim();

    const row = await ctx.db
      .query("rooms")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", normalizedCode))
      .unique();

    return row ?? null;
  },
});

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export const createRoom = mutation({
  args: {
    title: v.optional(v.string()),
    matchTime: v.optional(v.string()),
    registrationDeadline: v.optional(v.string()),
    maxPlayers: v.optional(v.number()),
    closedMessage: v.optional(v.string()),
    customRoomCode: v.optional(v.string()),
    // New tz-aware fields. Client passes these from datetime-local inputs.
    // If the client omits them, the server fills in a smart default that
    // never schedules for a moment in the past.
    matchAt: v.optional(v.string()),
    registrationDeadlineAt: v.optional(v.string()),
    timezoneLabel: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    let roomCode = "";

    // -------- Custom slug path --------
    // If admin provided a customRoomCode (even after normalization on the
    // client), re-normalize + validate server-side as defense in depth.
    if (args.customRoomCode !== undefined && args.customRoomCode.trim() !== "") {
      const normalized = normalizeRoomSlug(args.customRoomCode);
      const validation = validateRoomSlug(normalized);
      if (!validation.ok) {
        throw new ConvexError(validation.error);
      }
      const dup = await ctx.db
        .query("rooms")
        .withIndex("by_roomCode", (q) => q.eq("roomCode", normalized))
        .unique();
      if (dup) {
        throw new ConvexError(SLUG_ERRORS.duplicate);
      }
      roomCode = normalized;
    }

    // -------- Random fallback path --------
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

      if (!roomCode) {
        throw new ConvexError("Gagal generate roomCode unik. Coba sekali lagi.");
      }
    }

    const now = Date.now();
    const tzLabel = sanitizeTzLabel(args.timezoneLabel);

    // Smart default: if client didn't send matchAt / registrationDeadlineAt,
    // pick the next future "20:50 / 21:00" in the chosen timezone so the
    // newly created room is never instantly closed.
    const fallback = nextDefaultSchedule(new Date(now), tzLabel);
    const matchAt =
      args.matchAt && args.matchAt.trim() !== "" ? args.matchAt.trim() : fallback.matchAt;
    const registrationDeadlineAt =
      args.registrationDeadlineAt && args.registrationDeadlineAt.trim() !== ""
        ? args.registrationDeadlineAt.trim()
        : fallback.registrationDeadlineAt;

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
      timezoneLabel: tzLabel,
      createdAt: now,
      updatedAt: now,
    });

    return { id, roomCode };
  },
});

export const updateRoom = mutation({
  args: {
    id: v.id("rooms"),
    patch: v.object({
      title: v.optional(v.string()),
      matchTime: v.optional(v.string()),
      registrationDeadline: v.optional(v.string()),
      maxPlayers: v.optional(v.number()),
      closedMessage: v.optional(v.string()),
      status: v.optional(v.string()),
      matchAt: v.optional(v.string()),
      registrationDeadlineAt: v.optional(v.string()),
      timezoneLabel: v.optional(v.string()),
    }),
  },
  handler: async (ctx, { id, patch }) => {
    const existing = await ctx.db.get(id);

    if (!existing) {
      throw new ConvexError("Room tidak ditemukan.");
    }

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
      timezoneLabel: string;
      updatedAt: number;
    }> = {
      updatedAt: Date.now(),
    };

    if (patch.title !== undefined) {
      next.title = sanitizeText(patch.title, existing.title);
    }

    if (patch.matchTime !== undefined) {
      next.matchTime = sanitizeText(patch.matchTime, existing.matchTime);
    }

    if (patch.registrationDeadline !== undefined) {
      next.registrationDeadline = sanitizeText(
        patch.registrationDeadline,
        existing.registrationDeadline,
      );
    }

    if (patch.maxPlayers !== undefined) {
      next.maxPlayers = patch.maxPlayers;
    }

    if (patch.closedMessage !== undefined) {
      next.closedMessage = sanitizeText(patch.closedMessage, existing.closedMessage);
    }

    if (patch.status !== undefined) {
      next.status = patch.status;
    }

    if (patch.matchAt !== undefined) {
      next.matchAt = patch.matchAt.trim();
    }
    if (patch.registrationDeadlineAt !== undefined) {
      next.registrationDeadlineAt = patch.registrationDeadlineAt.trim();
    }
    if (patch.timezoneLabel !== undefined) {
      next.timezoneLabel = patch.timezoneLabel;
    }

    await ctx.db.patch(id, next);

    return null;
  },
});

export const openRoom = mutation({
  args: {
    id: v.id("rooms"),
  },
  handler: async (ctx, { id }) => {
    const room = await ctx.db.get(id);

    if (!room) {
      throw new ConvexError("Room tidak ditemukan.");
    }

    if (room.status === "Archived") {
      throw new ConvexError("Room ini sudah di-archive.");
    }

    await ctx.db.patch(id, {
      status: "Open",
      updatedAt: Date.now(),
    });

    return null;
  },
});

export const closeRoom = mutation({
  args: {
    id: v.id("rooms"),
  },
  handler: async (ctx, { id }) => {
    const room = await ctx.db.get(id);

    if (!room) {
      throw new ConvexError("Room tidak ditemukan.");
    }

    await ctx.db.patch(id, {
      status: "Closed",
      updatedAt: Date.now(),
    });

    return null;
  },
});

export const archiveRoom = mutation({
  args: {
    id: v.id("rooms"),
  },
  handler: async (ctx, { id }) => {
    const room = await ctx.db.get(id);

    if (!room) {
      throw new ConvexError("Room tidak ditemukan.");
    }

    const now = Date.now();

    await ctx.db.patch(id, {
      status: "Archived",
      archivedAt: now,
      updatedAt: now,
    });

    return null;
  },
});

export const finishRoom = mutation({
  args: {
    id: v.id("rooms"),
  },
  handler: async (ctx, { id }) => {
    const room = await ctx.db.get(id);

    if (!room) {
      throw new ConvexError("Room tidak ditemukan.");
    }

    if (room.status === "Archived") {
      throw new ConvexError("Room ini sudah di-archive.");
    }

    await ctx.db.patch(id, {
      status: "Finished",
      updatedAt: Date.now(),
    });

    return null;
  },
});

/**
 * Hard-delete a room. Refuses if the room has any submitted players or
 * any bracket data — those rooms must be archived instead.
 *
 * Intended for cleaning up test rooms that admin created and never used.
 */
export const deleteRoom = mutation({
  args: { id: v.id("rooms") },
  handler: async (ctx, { id }) => {
    const room = await ctx.db.get(id);
    if (!room) {
      throw new ConvexError("Room tidak ditemukan.");
    }

    // Refuse if any player has submitted to this room.
    const playerSample = await ctx.db
      .query("players")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", room.roomCode))
      .first();
    if (playerSample) {
      throw new ConvexError(
        "Room ini sudah punya player. Gunakan Archive Room agar data tidak hilang.",
      );
    }

    // Refuse if any bracket exists for this room.
    const bracketSample = await ctx.db
      .query("brackets")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", room.roomCode))
      .first();
    if (bracketSample) {
      throw new ConvexError(
        "Room ini sudah punya bracket. Gunakan Archive Room agar data tidak hilang.",
      );
    }

    await ctx.db.delete(id);
    return null;
  },
});

/**
 * DESTRUCTIVE: Hard-delete a room AND every related record across
 * tables. Intended for cleaning up test rooms (e.g. "testroom") where
 * the safe `deleteRoom` mutation refuses because real player /
 * bracket / audit-log data exists.
 *
 * Cascade order (dependents → parent):
 *   1. auditLogs        by_roomId_createdAt where roomId === id
 *   2. bracketMatches   by_roomCode where roomCode === room.roomCode
 *   3. brackets         by_roomCode where roomCode === room.roomCode
 *   4. players          by_roomCode (also by_roomId for legacy)
 *   5. room itself
 *
 * Idempotent: missing related rows are tolerated (no throw). Returns
 * a small summary so the admin UI can show "Deleted N players, M
 * matches, …".
 *
 * Audit logging: by spec for test-room cleanup, audit rows scoped to
 * the doomed room are deleted in step 1. We do NOT write a new audit
 * entry for the deletion itself (it would either land in the
 * doomed-room's logs and immediately be wiped, or require a global
 * audit table that doesn't exist today). The destructive UX is
 * already gated by typed-roomCode confirmation client-side.
 */
export const deleteRoomWithCascade = mutation({
  args: { id: v.id("rooms") },
  handler: async (ctx, { id }) => {
    const room = await ctx.db.get(id);
    if (!room) {
      throw new ConvexError("Room tidak ditemukan.");
    }

    let auditLogsDeleted = 0;
    let bracketMatchesDeleted = 0;
    let bracketsDeleted = 0;
    let playersDeleted = 0;

    // 1) auditLogs by_roomId
    const logs = await ctx.db
      .query("auditLogs")
      .withIndex("by_roomId_createdAt", (q) => q.eq("roomId", id))
      .collect();
    for (const row of logs) {
      await ctx.db.delete(row._id);
      auditLogsDeleted++;
    }

    // 2) bracketMatches by_roomCode (delete BEFORE brackets so any
    //    nextMatchId chains are torn down with their parents)
    const matches = await ctx.db
      .query("bracketMatches")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", room.roomCode))
      .collect();
    for (const row of matches) {
      await ctx.db.delete(row._id);
      bracketMatchesDeleted++;
    }

    // 3) brackets by_roomCode
    const brackets = await ctx.db
      .query("brackets")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", room.roomCode))
      .collect();
    for (const row of brackets) {
      await ctx.db.delete(row._id);
      bracketsDeleted++;
    }

    // 4) players by_roomCode (catches legacy rows + current rows; the
    //    schema indexes both roomId and roomCode but roomCode is the
    //    superset since every recent row has both)
    const players = await ctx.db
      .query("players")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", room.roomCode))
      .collect();
    for (const row of players) {
      await ctx.db.delete(row._id);
      playersDeleted++;
    }

    // 4b) defensive sweep by_roomId (in case any row was created via
    //     the legacy submitPlayer path that didn't fill roomCode but
    //     still had roomId set somehow)
    const playersByRoomId = await ctx.db
      .query("players")
      .withIndex("by_roomId", (q) => q.eq("roomId", id))
      .collect();
    for (const row of playersByRoomId) {
      await ctx.db.delete(row._id);
      playersDeleted++;
    }

    // 5) the room itself
    await ctx.db.delete(id);

    return {
      auditLogsDeleted,
      bracketMatchesDeleted,
      bracketsDeleted,
      playersDeleted,
    };
  },
});
