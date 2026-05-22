import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  normalizeRoomSlug,
  validateRoomSlug,
  SLUG_ERRORS,
} from "./room-slug";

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
        throw new Error(validation.error);
      }
      const dup = await ctx.db
        .query("rooms")
        .withIndex("by_roomCode", (q) => q.eq("roomCode", normalized))
        .unique();
      if (dup) {
        throw new Error(SLUG_ERRORS.duplicate);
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
        throw new Error("Gagal generate roomCode unik. Coba sekali lagi.");
      }
    }

    const now = Date.now();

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
    }),
  },
  handler: async (ctx, { id, patch }) => {
    const existing = await ctx.db.get(id);

    if (!existing) {
      throw new Error("Room tidak ditemukan.");
    }

    if (
      patch.maxPlayers !== undefined &&
      (!Number.isFinite(patch.maxPlayers) || patch.maxPlayers < 5)
    ) {
      throw new Error("Max players minimal 5.");
    }

    if (
      patch.status !== undefined &&
      patch.status !== "Open" &&
      patch.status !== "Closed" &&
      patch.status !== "Archived"
    ) {
      throw new Error("Status room harus Open, Closed, atau Archived.");
    }

    if (patch.closedMessage !== undefined && !patch.closedMessage.trim()) {
      throw new Error("Closed message tidak boleh kosong.");
    }

    const next: Partial<{
      title: string;
      matchTime: string;
      registrationDeadline: string;
      maxPlayers: number;
      closedMessage: string;
      status: string;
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
      throw new Error("Room tidak ditemukan.");
    }

    if (room.status === "Archived") {
      throw new Error("Room ini sudah di-archive.");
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
      throw new Error("Room tidak ditemukan.");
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
      throw new Error("Room tidak ditemukan.");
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
