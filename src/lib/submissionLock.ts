// Per-device submission lock for the public room form.
//
// State machine (regression-tested in submissionLock.test.ts):
//
//   absent ── write(roomCode, roomId, lock) ──→ present
//   present (matching roomId)                  → read returns the payload
//   present (mismatched roomId)                → read returns null  ★
//   legacy "plp-submitted-room-<code>" key     → ignored entirely    ★
//
// ★ The two starred behaviors fix a bug where deleting + recreating a room
//   with the same custom slug made the new room render the submitted
//   state from the previous room's lock. The lock key now includes the
//   Convex room _id, so two rooms with the same slug get separate keys.
//
// Defensive: every storage call is wrapped — Safari Private Mode, full
// quota, malformed JSON, missing storage all degrade to no-op / null. The
// user must never be wrongly blocked by a flaky storage backend.

export const SUBMISSION_LOCK_PREFIX = "plp-submitted-room-";

/**
 * Minimum interface our lock helpers depend on. Real `localStorage`
 * implements this, and it's trivial to mock in tests without faking the
 * whole `Storage` DOM type.
 */
export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

export type SubmissionLock = {
  roomId: string;
  roomCode: string;
  roomCreatedAt: number;
  name: string;
  nickname: string;
  submittedAt: number;
};

function normalizeRoomCode(roomCode: string): string {
  return roomCode.trim().toLowerCase();
}

export function getSubmissionLockKey(roomCode: string, roomId: string): string {
  return `${SUBMISSION_LOCK_PREFIX}${normalizeRoomCode(roomCode)}-${roomId}`;
}

/** Legacy key from before this fix — code-only, no room id. */
function getLegacyLockKey(roomCode: string): string {
  return `${SUBMISSION_LOCK_PREFIX}${normalizeRoomCode(roomCode)}`;
}

function isLock(value: unknown): value is SubmissionLock {
  if (!value || typeof value !== "object") return false;
  const r = value as Record<string, unknown>;
  return (
    typeof r.roomId === "string" &&
    r.roomId.length > 0 &&
    typeof r.roomCode === "string" &&
    r.roomCode.length > 0 &&
    typeof r.roomCreatedAt === "number" &&
    Number.isFinite(r.roomCreatedAt) &&
    typeof r.name === "string" &&
    typeof r.nickname === "string" &&
    r.nickname.length > 0 &&
    typeof r.submittedAt === "number" &&
    Number.isFinite(r.submittedAt)
  );
}

export function readSubmissionLock(
  roomCode: string,
  roomId: string,
  storage: StorageLike,
): SubmissionLock | null {
  let raw: string | null;
  try {
    raw = storage.getItem(getSubmissionLockKey(roomCode, roomId));
  } catch {
    return null;
  }
  if (raw === null) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isLock(parsed)) return null;
  // Extra defense: the JSON might have been tampered with — make sure the
  // payload's roomId actually matches the current room. (Belt + braces;
  // the key already encodes both, but the payload check protects against
  // stale entries written before this version.)
  if (parsed.roomId !== roomId) return null;
  return parsed;
}

export function writeSubmissionLock(
  roomCode: string,
  roomId: string,
  lock: SubmissionLock,
  storage: StorageLike,
): void {
  if (!isLock(lock)) return;
  // Refuse to write a lock whose payload doesn't agree with the key —
  // future reads would reject it anyway, and silently dropping is safer
  // than locking the user out.
  if (lock.roomId !== roomId) return;
  try {
    storage.setItem(
      getSubmissionLockKey(roomCode, roomId),
      JSON.stringify(lock),
    );
  } catch {
    // No-op on QuotaExceeded / private-mode write failures.
  }
}

export function clearSubmissionLock(
  roomCode: string,
  roomId: string,
  storage: StorageLike,
): void {
  try {
    storage.removeItem(getSubmissionLockKey(roomCode, roomId));
  } catch {
    // No-op.
  }
}

/**
 * Best-effort cleanup of pre-fix legacy lock entries (plain
 * `plp-submitted-room-<code>`). Called from the room route once the
 * current room has loaded so old browser state can't shadow new rooms.
 */
export function clearLegacySubmissionLock(
  roomCode: string,
  storage: StorageLike,
): void {
  try {
    storage.removeItem(getLegacyLockKey(roomCode));
  } catch {
    // No-op.
  }
}
