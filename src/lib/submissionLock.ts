// Per-device submission lock for the public room form.
//
// State machine:
//   absent  → present  on writeSubmissionLock(roomCode, lock)
//   present → absent   on clearSubmissionLock(roomCode)
//
// Stored in localStorage under "plp-submitted-room-<normalized-roomCode>".
// Pure functions: take a Storage-like object so they're trivially testable
// (the route component passes window.localStorage at runtime).
//
// Defensive: never throws — Safari Private Mode, full quota, malformed
// existing data, and missing-storage environments all degrade gracefully
// (lock returns null / write becomes a no-op). The user should never be
// blocked by a flaky storage backend.

export const SUBMISSION_LOCK_PREFIX = "plp-submitted-room-";

/**
 * Minimum interface our lock helpers depend on. Real `localStorage`
 * implements this, and it's trivial to mock in tests without faking the
 * whole `Storage` DOM type (length / clear / key — none of which we use).
 */
export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export type SubmissionLock = {
  name: string;
  nickname: string;
  submittedAt: number;
  playerId?: string;
};

function normalizeRoomCode(roomCode: string): string {
  return roomCode.trim().toLowerCase();
}

export function getSubmissionLockKey(roomCode: string): string {
  return `${SUBMISSION_LOCK_PREFIX}${normalizeRoomCode(roomCode)}`;
}

function isLock(value: unknown): value is SubmissionLock {
  if (!value || typeof value !== "object") return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.name === "string" &&
    typeof r.nickname === "string" &&
    r.nickname.length > 0 &&
    typeof r.submittedAt === "number" &&
    Number.isFinite(r.submittedAt) &&
    (r.playerId === undefined || typeof r.playerId === "string")
  );
}

export function readSubmissionLock(
  roomCode: string,
  storage: StorageLike,
): SubmissionLock | null {
  let raw: string | null;
  try {
    raw = storage.getItem(getSubmissionLockKey(roomCode));
  } catch {
    return null;
  }
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw);
    return isLock(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function writeSubmissionLock(
  roomCode: string,
  lock: SubmissionLock,
  storage: StorageLike,
): void {
  // Reject malformed payloads silently — never lock a user out on bad input.
  if (!isLock(lock)) return;
  try {
    storage.setItem(getSubmissionLockKey(roomCode), JSON.stringify(lock));
  } catch {
    // Storage unavailable / quota exceeded → no-op.
  }
}

export function clearSubmissionLock(
  roomCode: string,
  storage: StorageLike,
): void {
  try {
    storage.removeItem(getSubmissionLockKey(roomCode));
  } catch {
    // No-op.
  }
}
