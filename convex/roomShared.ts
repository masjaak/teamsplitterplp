import { isActiveRoomStatus } from "./roomStatus";
import { type TzLabel } from "./roomTime";

export const DEFAULT_CLOSED_MESSAGE =
  "Form mabar sudah ditutup. Tunggu admin share hasil split team di grup WhatsApp.";

export const ROOM_DEFAULTS = {
  title: "Mabar Pak Login Pak",
  status: "Open",
  matchTime: "21.00",
  registrationDeadline: "20.50",
  maxPlayers: 50,
  closedMessage: DEFAULT_CLOSED_MESSAGE,
};

// 6-character lowercase alphanumeric code (skips visually confusing chars).
const CODE_ALPHABET = "abcdefghijkmnopqrstuvwxyz23456789";

export function randomRoomCode(): string {
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
  }
  return out;
}

export function sanitizeText(value: string | undefined, fallback: string): string {
  const next = value?.trim();
  return next && next.length > 0 ? next : fallback;
}

export function sanitizeMaxPlayers(value: number | undefined): number {
  if (value === undefined) return ROOM_DEFAULTS.maxPlayers;
  if (!Number.isFinite(value) || value < 5) return ROOM_DEFAULTS.maxPlayers;
  return value;
}

export function sanitizeTzLabel(value: string | undefined): TzLabel {
  if (value === "WIB" || value === "WITA" || value === "WIT") return value;
  return "WIB";
}

export async function adminLabel(ctx: any, session: any): Promise<string> {
  if (session.adminId) {
    const admin = await ctx.db.get(session.adminId);
    if (admin) return admin.label?.trim() || admin.username?.trim() || "Admin";
  }
  return session.label?.trim() || "Admin";
}

export type CreatedAtRow = { createdAt?: number; roomCode?: string };

/** Sort rows newest-first, falling back to a stable room-code order. */
export function sortRoomsByCreatedAtDesc<T extends CreatedAtRow>(rows: T[]): T[] {
  return [...rows].sort(
    (a, b) =>
      (b.createdAt ?? 0) - (a.createdAt ?? 0) ||
      String(a.roomCode ?? "").localeCompare(String(b.roomCode ?? "")),
  );
}

/** Pick the most recent active (Open or Closed) room, or null. */
/** Shown to members and counted in community stats: not a test event, not in Trash. */
export const isListedRoom = (room: { isTestEvent?: boolean; deletedAt?: number }) =>
  !room.isTestEvent && !room.deletedAt;

export function pickLatestActiveRoom<
  T extends CreatedAtRow & { status: string; isTestEvent?: boolean; deletedAt?: number },
>(rows: T[]): T | null {
  const live = rows.filter((room) => isActiveRoomStatus(room.status) && isListedRoom(room));
  if (live.length === 0) return null;
  return sortRoomsByCreatedAtDesc(live)[0];
}
