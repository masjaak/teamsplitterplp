import { ConvexError, v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import { requireVerifiedMemberWhenAuthenticated } from "./authz";
import { normalizeRoomSlug, validateRoomSlug, SLUG_ERRORS } from "./roomSlug";
import { nextDefaultSchedule, type TzLabel } from "./roomTime";
import { isActiveRoomStatus } from "./roomStatus";
import { effectiveTeamJoinEnabled } from "./roomJoinPolicy";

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

async function adminLabel(ctx: any, session: any): Promise<string> {
  if (session.adminId) {
    const admin = await ctx.db.get(session.adminId);
    if (admin) return admin.label?.trim() || admin.username?.trim() || "Admin";
  }
  return session.label?.trim() || "Admin";
}

// ---------------------------------------------------------------------------
// Pure helpers (exported for unit tests; no DB dependency)
// ---------------------------------------------------------------------------

type CreatedAtRow = { createdAt?: number; roomCode?: string };

/**
 * Sort rows newest-first by createdAt. Rows with a missing/undefined
 * createdAt fall back to 0 so the comparator never returns NaN, which
 * would corrupt the sort.
 */
export function sortRoomsByCreatedAtDesc<T extends CreatedAtRow>(rows: T[]): T[] {
  return [...rows].sort(
    (a, b) =>
      (b.createdAt ?? 0) - (a.createdAt ?? 0) ||
      String(a.roomCode ?? "").localeCompare(String(b.roomCode ?? "")),
  );
}

/**
 * Picks the most recent active (Open or Closed) room. Returns null when no
 * live rooms exist.
 */
export function pickLatestActiveRoom<T extends CreatedAtRow & { status: string }>(
  rows: T[],
): T | null {
  const live = rows.filter((r) => isActiveRoomStatus(r.status));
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
    const sorted = sortRoomsByCreatedAtDesc(rows);
    // Resolve the per-room OG image URL in parallel so admin sees
    // the uploaded image immediately after the mutation lands —
    // storage IDs alone are useless to the UI; the URL is what the <img> needs.
    return await Promise.all(
      sorted.map(async (row) => ({
        ...row,
        // Server-resolved effective team-join setting (legacy rooms => true).
        teamJoinEnabledEffective: effectiveTeamJoinEnabled(row),
        ogImageUrl: row.ogImageStorageId ? await ctx.storage.getUrl(row.ogImageStorageId) : null,
      })),
    );
  },
});

export const listRoomsWithCounts = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("rooms").collect();
    const sorted = sortRoomsByCreatedAtDesc(rows);
    const validPlayers = await ctx.db
      .query("players")
      .withIndex("by_isValid", (q) => q.eq("isValid", true))
      .collect();
    const countsByRoomId = new Map<string, number>();
    const countsByRoomCode = new Map<string, number>();

    for (const player of validPlayers) {
      const roomId = (player as { roomId?: string }).roomId;
      const roomCode = (player as { roomCode?: string }).roomCode;
      if (roomId) {
        countsByRoomId.set(roomId, (countsByRoomId.get(roomId) ?? 0) + 1);
      } else if (roomCode) {
        countsByRoomCode.set(roomCode, (countsByRoomCode.get(roomCode) ?? 0) + 1);
      }
    }

    return await Promise.all(
      sorted.map(async (row) => ({
        ...row,
        teamJoinEnabledEffective: effectiveTeamJoinEnabled(row),
        validPlayerCount: countsByRoomId.get(row._id) ?? countsByRoomCode.get(row.roomCode) ?? 0,
        ogImageUrl: row.ogImageStorageId ? await ctx.storage.getUrl(row.ogImageStorageId) : null,
      })),
    );
  },
});

export const getActiveRooms = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("rooms")
      .withIndex("by_status", (q) => q.eq("status", "Open"))
      .collect();

    const sorted = sortRoomsByCreatedAtDesc(rows);
    return await Promise.all(
      sorted.map(async (row) => ({
        ...row,
        teamJoinEnabledEffective: effectiveTeamJoinEnabled(row),
        ogImageUrl: row.ogImageStorageId ? await ctx.storage.getUrl(row.ogImageStorageId) : null,
      })),
    );
  },
});

export const getLatestActiveRoom = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("rooms").collect();
    const row = pickLatestActiveRoom(rows);
    if (!row) return null;
    const ogImageUrl = row.ogImageStorageId ? await ctx.storage.getUrl(row.ogImageStorageId) : null;
    return { ...row, teamJoinEnabledEffective: effectiveTeamJoinEnabled(row), ogImageUrl };
  },
});

export const getRoomByCode = query({
  args: {
    roomCode: v.string(),
  },
  handler: async (ctx, { roomCode }) => {
    await requireVerifiedMemberWhenAuthenticated(ctx);
    const normalizedCode = roomCode.trim();

    const row = await ctx.db
      .query("rooms")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", normalizedCode))
      .unique();

    if (!row) return null;
    // Resolve the per-room OG image (uploaded via admin) to a public
    // URL the middleware can hand to crawlers verbatim. Storage IDs
    // alone are useless to non-Convex clients. `getUrl` is null-safe
    // when the file has been deleted out from under the row.
    const ogImageUrl = row.ogImageStorageId ? await ctx.storage.getUrl(row.ogImageStorageId) : null;
    const winnerPhotoLandscapeUrl = row.winnerPhotoLandscapeStorageId
      ? await ctx.storage.getUrl(row.winnerPhotoLandscapeStorageId)
      : null;
    const winnerPhotoPortraitUrl = row.winnerPhotoPortraitStorageId
      ? await ctx.storage.getUrl(row.winnerPhotoPortraitStorageId)
      : null;
    return {
      ...row,
      teamJoinEnabledEffective: effectiveTeamJoinEnabled(row),
      ogImageUrl,
      winnerPhotoLandscapeUrl,
      winnerPhotoPortraitUrl,
    };
  },
});

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export const createRoom = mutation({
  args: {
    adminToken: v.string(),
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
    teamJoinEnabled: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "tournament_management");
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
      registrationState: "open",
      registrationOpenedAt: now,
      registrationAutoCloseAt: registrationDeadlineAt,
      timezoneLabel: tzLabel,
      // New rooms default to team join ON. When the admin explicitly
      // chose OFF at creation, persist it so the room starts Solo-Only.
      teamJoinEnabled: args.teamJoinEnabled ?? true,
      createdAt: now,
      updatedAt: now,
    });

    return { id, roomCode };
  },
});

export const updateRoom = mutation({
  args: {
    adminToken: v.string(),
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
      teamJoinEnabled: v.optional(v.boolean()),
    }),
  },
  handler: async (ctx, { adminToken, id, patch }) => {
    const { session } = await requireAdminCapability(ctx, adminToken, "tournament_management");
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
      registrationAutoCloseAt: string;
      timezoneLabel: string;
      teamJoinEnabled: boolean;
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
      next.registrationAutoCloseAt = patch.registrationDeadlineAt.trim();
    }
    if (patch.timezoneLabel !== undefined) {
      next.timezoneLabel = patch.timezoneLabel;
    }

    // Team-join setting: server-owned boolean. Existing rooms without the
    // field resolve to ON; this only ever stores an explicit value.
    if (patch.teamJoinEnabled !== undefined) {
      next.teamJoinEnabled = patch.teamJoinEnabled;
    }

    await ctx.db.patch(id, next);

    // Audit the toggle change. Never a blocker — if the actor resolution
    // fails the room patch has already succeeded.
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
  },
});

export const openRoom = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("rooms"),
  },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdminCapability(ctx, adminToken, "tournament_management");
    const room = await ctx.db.get(id);

    if (!room) {
      throw new ConvexError("Room tidak ditemukan.");
    }

    await ctx.db.patch(id, {
      status: "Open",
      archivedAt: undefined,
      updatedAt: Date.now(),
    });

    return null;
  },
});

export const closeRoom = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("rooms"),
  },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdminCapability(ctx, adminToken, "tournament_management");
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

export const openRegistration = mutation({
  args: { adminToken: v.string(), id: v.id("rooms") },
  handler: async (ctx, { adminToken, id }) => {
    const { session } = await requireAdminCapability(ctx, adminToken, "tournament_management");
    const room = await ctx.db.get(id);
    if (!room) throw new ConvexError("Room tidak ditemukan.");
    if (room.status === "Archived" || room.status === "Finished") {
      throw new ConvexError("Room archived atau finished tidak dapat membuka registration.");
    }
    const closeAt = room.registrationAutoCloseAt ?? room.registrationDeadlineAt;
    const closeTime = closeAt ? new Date(closeAt).getTime() : undefined;
    if (closeAt && Number.isNaN(closeTime)) {
      throw new ConvexError("Deadline registration tidak valid.");
    }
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
  },
});

export const closeRegistration = mutation({
  args: { adminToken: v.string(), id: v.id("rooms") },
  handler: async (ctx, { adminToken, id }) => {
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
  },
});

export const autoCloseRegistrations = internalMutation({
  args: {},
  handler: async (ctx) => {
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
  },
});

export const archiveRoom = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("rooms"),
  },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdminCapability(ctx, adminToken, "tournament_management");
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
    adminToken: v.string(),
    id: v.id("rooms"),
  },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdminCapability(ctx, adminToken, "tournament_management");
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
  args: { adminToken: v.string(), id: v.id("rooms") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdminCapability(ctx, adminToken, "tournament_management");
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
  args: { adminToken: v.string(), id: v.id("rooms") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdminCapability(ctx, adminToken, "tournament_management");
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

// ---------------------------------------------------------------------------
// Per-room Open Graph image
// ---------------------------------------------------------------------------
//
// Admin uploads a custom OG/share preview image for a specific room.
// Convex storage holds the bytes; the room row holds only the
// `ogImageStorageId` reference. `getRoomByCode` resolves the public
// URL so the Edge middleware can hand it to WhatsApp / Discord
// crawlers without an extra round-trip.
//
// Upload flow (matches Convex's recommended 3-step pattern):
//   1. Client → `generateRoomOgUploadUrl` → returns a one-shot URL.
//   2. Client → POSTs the file directly to that URL → gets storageId.
//   3. Client → `setRoomOgImage` → links the storageId to the room.

/**
 * Step 1 of the upload flow. The returned URL is single-use, signed,
 * and valid for ~60 seconds. The client is responsible for POSTing
 * the file with the right `Content-Type` header.
 */
export const generateRoomOgUploadUrl = mutation({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdminCapability(ctx, adminToken, "tournament_management");
    return await ctx.storage.generateUploadUrl();
  },
});

/**
 * Step 3 of the upload flow. Replaces (and deletes) any previous
 * uploaded image for the same room so old files don't leak storage.
 * `roomCode` is used as the lookup key — same key the public form
 * already uses, so admins don't need to know the internal `_id`.
 */
export const setRoomOgImage = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.string(),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, { adminToken, roomCode, storageId }) => {
    await requireAdminCapability(ctx, adminToken, "tournament_management");
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode.trim()))
      .unique();
    if (!room) throw new ConvexError("Room mabar tidak ditemukan.");

    // Delete the previous image if any so storage doesn't grow
    // unbounded across re-uploads.
    if (room.ogImageStorageId) {
      try {
        await ctx.storage.delete(room.ogImageStorageId);
      } catch {
        // best-effort: a missing storage object should not block
        // the new write.
      }
    }

    await ctx.db.patch(room._id, {
      ogImageStorageId: storageId,
      updatedAt: Date.now(),
    });
    return null;
  },
});

/**
 * Removes the per-room OG override. Falls the room back to the
 * global `/og-image.png` for share previews. Does not throw if
 * there's nothing to clear.
 */
export const clearRoomOgImage = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.string(),
  },
  handler: async (ctx, { adminToken, roomCode }) => {
    await requireAdminCapability(ctx, adminToken, "tournament_management");
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode.trim()))
      .unique();
    if (!room) throw new ConvexError("Room mabar tidak ditemukan.");
    if (!room.ogImageStorageId) return null;
    try {
      await ctx.storage.delete(room.ogImageStorageId);
    } catch {
      // best-effort; clearing the FK is the important half.
    }
    await ctx.db.patch(room._id, {
      ogImageStorageId: undefined,
      updatedAt: Date.now(),
    });
    return null;
  },
});

// ---------------------------------------------------------------------------
// Per-room champion (Juara) photo. Same 3-step upload flow as the OG image;
// reuses `generateRoomOgUploadUrl` for step 1. Two slots: landscape +
// portrait, rendered responsively in the room's Juara section.
// ---------------------------------------------------------------------------

export const setRoomWinnerPhoto = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.string(),
    slot: v.union(v.literal("landscape"), v.literal("portrait")),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, { adminToken, roomCode, slot, storageId }) => {
    await requireAdminCapability(ctx, adminToken, "tournament_management");
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode.trim()))
      .unique();
    if (!room) throw new ConvexError("Room mabar tidak ditemukan.");
    const prev =
      slot === "portrait" ? room.winnerPhotoPortraitStorageId : room.winnerPhotoLandscapeStorageId;
    if (prev) {
      try {
        await ctx.storage.delete(prev);
      } catch {
        // best-effort
      }
    }
    await ctx.db.patch(
      room._id,
      slot === "portrait"
        ? { winnerPhotoPortraitStorageId: storageId, updatedAt: Date.now() }
        : { winnerPhotoLandscapeStorageId: storageId, updatedAt: Date.now() },
    );
    return null;
  },
});

export const clearRoomWinnerPhoto = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.string(),
    slot: v.union(v.literal("landscape"), v.literal("portrait")),
  },
  handler: async (ctx, { adminToken, roomCode, slot }) => {
    await requireAdminCapability(ctx, adminToken, "tournament_management");
    const room = await ctx.db
      .query("rooms")
      .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode.trim()))
      .unique();
    if (!room) throw new ConvexError("Room mabar tidak ditemukan.");
    const prev =
      slot === "portrait" ? room.winnerPhotoPortraitStorageId : room.winnerPhotoLandscapeStorageId;
    if (!prev) return null;
    try {
      await ctx.storage.delete(prev);
    } catch {
      // best-effort
    }
    await ctx.db.patch(
      room._id,
      slot === "portrait"
        ? { winnerPhotoPortraitStorageId: undefined, updatedAt: Date.now() }
        : { winnerPhotoLandscapeStorageId: undefined, updatedAt: Date.now() },
    );
    return null;
  },
});
