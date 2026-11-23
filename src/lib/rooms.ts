// Frontend wrappers around the Convex `rooms` module.
// We expose snake_case-ish types in the camelCase shape the rest of the
// new room-aware code uses (rooms are a fresh feature; no legacy snake_case
// to keep compatible).

import { anyApi } from "convex/server";
import { getConvexClient, getConvexHttpClient } from "./convex";
import { adminMutation } from "./admin-auth";
import {
  listSupabaseDevRooms,
  getLatestActiveSupabaseDevRoom,
  getSupabaseDevRoomByCode,
  isSupabaseDevRoomsEnabled,
} from "./plp-supabase-public-rooms";

const api = anyApi;

export type RoomStatus = "Open" | "Closed" | "Archived" | "Finished";

export type Room = {
  id: string;
  roomCode: string;
  title: string;
  status: RoomStatus;
  matchTime: string;
  registrationDeadline: string;
  maxPlayers: number;
  closedMessage: string;
  createdAt: number;
  updatedAt: number;
  archivedAt?: number;
  // New tz-aware fields (populated for new rooms; absent on legacy rooms).
  matchAt?: string;
  registrationDeadlineAt?: string;
  timezoneLabel?: string;
  /** Resolved Convex storage URL for the per-room OG image, or
   *  null when admin hasn't uploaded one. Server (`getRoomByCode`)
   *  resolves the storageId so middleware + admin UI can use the
   *  URL directly. */
  ogImageUrl?: string | null;
  /** Resolved Convex storage URLs for the per-room champion (Juara) photo. */
  winnerPhotoLandscapeUrl?: string | null;
  winnerPhotoPortraitUrl?: string | null;
  /** Per-room team-join control. Stored value; missing on legacy rooms. */
  teamJoinEnabled?: boolean;
  /** Server-resolved effective value (legacy rooms => true). */
  teamJoinEnabledEffective?: boolean;
};

export type ConvexRoomRow = {
  _id: string;
  roomCode: string;
  title: string;
  status: string;
  matchTime: string;
  registrationDeadline: string;
  maxPlayers: number;
  closedMessage: string;
  createdAt: number;
  updatedAt: number;
  archivedAt?: number;
  matchAt?: string;
  registrationDeadlineAt?: string;
  timezoneLabel?: string;
  ogImageUrl?: string | null;
  winnerPhotoLandscapeUrl?: string | null;
  winnerPhotoPortraitUrl?: string | null;
  teamJoinEnabled?: boolean;
  teamJoinEnabledEffective?: boolean;
};

export type ConvexRoomWithCountRow = ConvexRoomRow & {
  validPlayerCount?: number;
};

export function rowToRoom(r: ConvexRoomRow): Room {
  return {
    id: r._id,
    roomCode: r.roomCode,
    title: r.title,
    status: (r.status as RoomStatus) ?? "Open",
    matchTime: r.matchTime,
    registrationDeadline: r.registrationDeadline,
    maxPlayers: r.maxPlayers,
    closedMessage: r.closedMessage,
    createdAt: r.createdAt,
    updatedAt: r.updatedAt,
    archivedAt: r.archivedAt,
    matchAt: r.matchAt,
    registrationDeadlineAt: r.registrationDeadlineAt,
    timezoneLabel: r.timezoneLabel,
    ogImageUrl: r.ogImageUrl ?? null,
    winnerPhotoLandscapeUrl: r.winnerPhotoLandscapeUrl ?? null,
    winnerPhotoPortraitUrl: r.winnerPhotoPortraitUrl ?? null,
    teamJoinEnabled: r.teamJoinEnabled,
    teamJoinEnabledEffective: r.teamJoinEnabledEffective,
  };
}

function client() {
  const c = getConvexClient();
  if (!c) {
    throw new Error("Missing Convex environment variable: VITE_CONVEX_URL");
  }
  return c;
}

function httpClient() {
  const c = getConvexHttpClient();
  if (!c) {
    throw new Error("Missing Convex environment variable: VITE_CONVEX_URL");
  }
  return c;
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

function supabaseRoomStagingEnv() {
  return {
    VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT as
      string | undefined,
    VITE_PLP_BACKEND_SOURCE: import.meta.env.VITE_PLP_BACKEND_SOURCE as string | undefined,
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
    VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as
      string | undefined,
  };
}

export async function listRooms(): Promise<Room[]> {
  const env = supabaseRoomStagingEnv();
  if (isSupabaseDevRoomsEnabled(env)) {
    const rows = await listSupabaseDevRooms(env);
    return rows.map(rowToRoom);
  }
  const rows = (await client().query(api.rooms.listRooms, {})) as ConvexRoomRow[] | null;
  return (rows ?? []).map(rowToRoom);
}

export async function listRoomsHttp(): Promise<Room[]> {
  // Staging-only public-read pilot. Production never reads stale DEV data.
  const env = supabaseRoomStagingEnv();
  if (isSupabaseDevRoomsEnabled(env)) {
    const rows = await listSupabaseDevRooms(env);
    return rows.map(rowToRoom);
  }
  const rows = (await httpClient().query(api.rooms.listRooms, {})) as ConvexRoomRow[] | null;
  return (rows ?? []).map(rowToRoom);
}

export async function getRoomByCode(roomCode: string): Promise<Room | null> {
  const env = supabaseRoomStagingEnv();
  if (isSupabaseDevRoomsEnabled(env)) {
    const row = await getSupabaseDevRoomByCode(env, roomCode);
    return row ? rowToRoom(row) : null;
  }
  const row = (await client().query(api.rooms.getRoomByCode, { roomCode })) as ConvexRoomRow | null;
  return row ? rowToRoom(row) : null;
}

export async function getLatestActiveRoom(): Promise<Room | null> {
  const env = supabaseRoomStagingEnv();
  if (isSupabaseDevRoomsEnabled(env)) {
    const row = await getLatestActiveSupabaseDevRoom(env);
    return row ? rowToRoom(row) : null;
  }
  const row = (await client().query(api.rooms.getLatestActiveRoom, {})) as ConvexRoomRow | null;
  return row ? rowToRoom(row) : null;
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export type CreateRoomInput = {
  title?: string;
  matchTime?: string;
  registrationDeadline?: string;
  maxPlayers?: number;
  closedMessage?: string;
  customRoomCode?: string;
  matchAt?: string;
  registrationDeadlineAt?: string;
  timezoneLabel?: string;
  teamJoinEnabled?: boolean;
};

export async function createRoom(
  input: CreateRoomInput,
): Promise<{ id: string; roomCode: string }> {
  return await adminMutation<typeof input, { id: string; roomCode: string }>(
    api.rooms.createRoom,
    input,
  );
}

export async function updateRoom(
  id: string,
  patch: Partial<
    Pick<
      Room,
      | "title"
      | "matchTime"
      | "registrationDeadline"
      | "maxPlayers"
      | "closedMessage"
      | "status"
      | "matchAt"
      | "registrationDeadlineAt"
      | "timezoneLabel"
      | "teamJoinEnabled"
    >
  >,
): Promise<void> {
  await adminMutation(api.rooms.updateRoom, { id, patch });
}

export async function openRoom(id: string): Promise<void> {
  await adminMutation(api.rooms.openRoom, { id });
}

export async function closeRoom(id: string): Promise<void> {
  await adminMutation(api.rooms.closeRoom, { id });
}

export async function openRegistration(id: string): Promise<void> {
  await adminMutation(api.rooms.openRegistration, { id });
}

export async function closeRegistration(id: string): Promise<void> {
  await adminMutation(api.rooms.closeRegistration, { id });
}

export async function archiveRoom(id: string): Promise<void> {
  await adminMutation(api.rooms.archiveRoom, { id });
}

export async function finishRoom(id: string): Promise<void> {
  await adminMutation(api.rooms.finishRoom, { id });
}

export async function deleteRoom(id: string): Promise<void> {
  await adminMutation(api.rooms.deleteRoom, { id });
}

/**
 * Destructive: hard-delete a room AND every related record (audit
 * logs, brackets, bracket matches, players). Returns a small summary
 * so the admin UI can confirm the cascade landed.
 *
 * Gated client-side by `canConfirmRoomDelete` (typed-roomCode
 * confirmation). Never auto-call without that gate.
 */
export async function deleteRoomWithCascade(id: string): Promise<{
  auditLogsDeleted: number;
  bracketMatchesDeleted: number;
  bracketsDeleted: number;
  playersDeleted: number;
}> {
  return await adminMutation<
    { id: string },
    {
      auditLogsDeleted: number;
      bracketMatchesDeleted: number;
      bracketsDeleted: number;
      playersDeleted: number;
    }
  >(api.rooms.deleteRoomWithCascade, { id });
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Builds the public form URL for a given room code, using the current
 * browser origin. Returns a fallback path string if window is unavailable
 * (e.g., during SSR / prerender).
 */
export function buildRoomFormUrl(roomCode: string): string {
  if (typeof window === "undefined") return `/room/${roomCode}`;
  return `${window.location.origin}/room/${roomCode}`;
}

export function buildRoomLeagueUrl(roomCode: string): string {
  // Reserved for the league feature when added.
  if (typeof window === "undefined") return `/room/${roomCode}/league`;
  return `${window.location.origin}/room/${roomCode}/league`;
}

/**
 * Compute the same "is the form open?" rules as mabar-settings.ts but on a
 * Room directly. Mirrors the priority: match started > deadline passed >
 * quota full > manual closed > open.
 */
export type RoomEffectiveState = {
  effectiveStatus: "Open" | "Closed";
  reason:
    "open" | "manual_closed" | "archived" | "quota_full" | "deadline_passed" | "match_started";
  message: string;
};

const TIME_RE = /(\d{1,2})[.:](\d{2})/;

/**
 * Parse a free-text time like "20.50" / "21:00" / "21.00 WIB" into a Date
 * set to today at that local time. Returns null for any unparseable input
 * — callers should treat null as "no schedule constraint", not as "now",
 * so a typo or empty value never locks legitimate users out of the form.
 *
 * Exported for unit testing.
 */
export function parseTodayTime(text: string | null | undefined, now: Date): Date | null {
  if (!text) return null;
  const m = TIME_RE.exec(text);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (!Number.isFinite(h) || !Number.isFinite(min)) return null;
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  const d = new Date(now);
  d.setHours(h, min, 0, 0);
  return d;
}

const QUOTA_MSG = "Slot mabar sudah penuh. Tunggu arahan admin di grup WhatsApp.";
const DEADLINE_MSG =
  "Form mabar sudah ditutup. Tunggu admin split team dan share hasilnya di grup WhatsApp.";
const MATCH_STARTED_MSG = "Mabar sudah dimulai. Tunggu sesi berikutnya ya.";
const ARCHIVED_MSG = "Room mabar ini sudah selesai.";
const DEFAULT_CLOSED_MSG =
  "Form mabar sudah ditutup. Tunggu admin share hasil split team di grup WhatsApp.";

export function computeRoomState(
  room: Room,
  validPlayerCount: number,
  now: Date = new Date(),
): RoomEffectiveState {
  if (room.status === "Archived") {
    return { effectiveStatus: "Closed", reason: "archived", message: ARCHIVED_MSG };
  }
  const deadline = parseTodayTime(room.registrationDeadline, now);
  const matchTime = parseTodayTime(room.matchTime, now);
  const isFull = validPlayerCount >= room.maxPlayers;
  const isDeadlinePassed = !!deadline && now.getTime() >= deadline.getTime();
  const isMatchStarted = !!matchTime && now.getTime() >= matchTime.getTime();
  const isManualClosed = room.status === "Closed";

  if (isMatchStarted)
    return {
      effectiveStatus: "Closed",
      reason: "match_started",
      message: MATCH_STARTED_MSG,
    };
  if (isDeadlinePassed)
    return {
      effectiveStatus: "Closed",
      reason: "deadline_passed",
      message: DEADLINE_MSG,
    };
  if (isFull)
    return {
      effectiveStatus: "Closed",
      reason: "quota_full",
      message: QUOTA_MSG,
    };
  if (isManualClosed)
    return {
      effectiveStatus: "Closed",
      reason: "manual_closed",
      message: room.closedMessage?.trim() || DEFAULT_CLOSED_MSG,
    };
  return { effectiveStatus: "Open", reason: "open", message: "" };
}

// ---------------------------------------------------------------------------
// Per-room team-join helpers (mirror of convex/roomJoinPolicy.ts).
//
// The server already returns `teamJoinEnabledEffective` on every room
// query, so the UI normally reads that directly. These helpers exist for
// defensive fallback so no component re-implements the legacy default.
// ---------------------------------------------------------------------------

/** Effective team-join setting; legacy rooms without the field => ON. */
export function effectiveTeamJoinEnabled(room: {
  teamJoinEnabledEffective?: boolean;
  teamJoinEnabled?: boolean;
}): boolean {
  return room.teamJoinEnabledEffective ?? room.teamJoinEnabled ?? true;
}

/** Compact status label for admin room rows/cards. */
export function joinModeStatusLabel(room: {
  teamJoinEnabledEffective?: boolean;
  teamJoinEnabled?: boolean;
}): "Solo + Team" | "Solo Only" {
  return effectiveTeamJoinEnabled(room) ? "Solo + Team" : "Solo Only";
}
