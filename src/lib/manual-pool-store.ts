// Per-room manual team-pool persistence (localStorage).
//
// State machine (regression-tested in manual-pool-store.test.ts):
//
//   absent ── write(roomCode, names[]) ─→ present (with trimmed/dedup names)
//   present (valid JSON string array)   → read returns the names
//   present (corrupt / wrong shape)     → read returns []  (defensive)
//   write([])  / all-whitespace input   → clears the key (no empty entries)
//   clear(roomCode)                     → removes the key
//   different roomCodes                 → independent keys
//
// Why this exists: the Tournament Builder lets admin type team names
// that aren't in the registered-teams or branded-teams pools (e.g.
// invited squads). Without persistence those typed names vanish on
// every refresh, which is annoying mid-mabar setup. The pool is
// per-room so two concurrent rooms don't share manual entries.
//
// Defensive: every storage call is wrapped — Safari Private Mode,
// QuotaExceeded, malformed JSON all degrade to no-op / [] / null.
// The admin must never be wrongly blocked by a flaky storage backend.

export const MANUAL_POOL_PREFIX = "plp-manual-pool-";

/**
 * Minimum interface our helpers depend on. Real `localStorage`
 * implements this and it's trivial to mock in tests without faking
 * the whole `Storage` DOM type.
 */
export type StorageLike = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};

function normalizeRoomCode(roomCode: string): string {
  return roomCode.trim().toLowerCase();
}

export function getManualPoolKey(roomCode: string): string {
  return `${MANUAL_POOL_PREFIX}${normalizeRoomCode(roomCode)}`;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((v) => typeof v === "string");
}

/**
 * Trim + dedupe (case-insensitive) while preserving the first occurrence
 * of each name. Empty / whitespace-only entries are dropped entirely.
 */
function normalizeNames(input: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of input) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

export function readManualPool(
  roomCode: string,
  storage: StorageLike,
): string[] {
  let raw: string | null;
  try {
    raw = storage.getItem(getManualPoolKey(roomCode));
  } catch {
    return [];
  }
  if (raw === null) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!isStringArray(parsed)) return [];
  // Re-normalise on read in case an older write skipped it; keeps the
  // contract identical regardless of when the data was written.
  return normalizeNames(parsed);
}

export function writeManualPool(
  roomCode: string,
  names: string[],
  storage: StorageLike,
): void {
  const cleaned = normalizeNames(names);
  // Empty list is meaningless to persist — clear the key instead so
  // localStorage doesn't accumulate empty arrays for retired rooms.
  if (cleaned.length === 0) {
    clearManualPool(roomCode, storage);
    return;
  }
  try {
    storage.setItem(getManualPoolKey(roomCode), JSON.stringify(cleaned));
  } catch {
    // No-op on QuotaExceeded / private-mode write failures.
  }
}

export function clearManualPool(
  roomCode: string,
  storage: StorageLike,
): void {
  try {
    storage.removeItem(getManualPoolKey(roomCode));
  } catch {
    // No-op.
  }
}
