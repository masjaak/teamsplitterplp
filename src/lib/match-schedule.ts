// Per-match schedule helpers. A match's schedule is stored on
// BracketMatchRow.matchTime as an ISO datetime string (tz-resolved).
// Display shows weekday + date + time in the room's timezone, e.g.
// "Sabtu, 7 Jun · 21.00 WIB". Indonesia has no DST (fixed offsets), so
// adding whole days preserves the local clock time.

import type { BracketMatchRow } from "./brackets";
import { TZ_OFFSET_MINUTES, tzOffsetForLabel } from "./roomTime";

const WEEKDAYS = ["Minggu", "Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu"];
const MONTHS = [
  "Jan", "Feb", "Mar", "Apr", "Mei", "Jun",
  "Jul", "Agu", "Sep", "Okt", "Nov", "Des",
];

function pad2(n: number): string {
  return n < 10 ? `0${n}` : `${n}`;
}

function tzLabelOf(tz: string | undefined): "WIB" | "WITA" | "WIT" {
  return tz === "WITA" || tz === "WIT" ? tz : "WIB";
}

function offsetMinutes(tz: string | undefined): number {
  return TZ_OFFSET_MINUTES[tzLabelOf(tz)];
}

/** ISO datetime → "Sabtu, 7 Jun · 21.00 WIB" in the room's tz. "" if invalid. */
export function formatMatchSchedule(
  iso: string | undefined | null,
  tz: string | undefined,
): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const label = tzLabelOf(tz);
  const s = new Date(d.getTime() + offsetMinutes(tz) * 60_000);
  return `${WEEKDAYS[s.getUTCDay()]}, ${s.getUTCDate()} ${MONTHS[s.getUTCMonth()]} · ${pad2(
    s.getUTCHours(),
  )}.${pad2(s.getUTCMinutes())} ${label}`;
}

/** ISO → "YYYY-MM-DDTHH:MM" (for a <input type="datetime-local"> value). */
export function isoToLocalInput(iso: string | undefined | null, tz: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const s = new Date(d.getTime() + offsetMinutes(tz) * 60_000);
  return `${s.getUTCFullYear()}-${pad2(s.getUTCMonth() + 1)}-${pad2(s.getUTCDate())}T${pad2(
    s.getUTCHours(),
  )}:${pad2(s.getUTCMinutes())}`;
}

/** "YYYY-MM-DDTHH:MM" (local in room tz) → ISO instant. "" if invalid/empty. */
export function localInputToIso(local: string, tz: string | undefined): string {
  if (!local) return "";
  const d = new Date(`${local}:00${tzOffsetForLabel(tzLabelOf(tz))}`);
  return Number.isNaN(d.getTime()) ? "" : d.toISOString();
}

export interface AutoScheduleParams {
  /** First day's start, "YYYY-MM-DDTHH:MM" (local in room tz). */
  startLocal: string;
  /** Matches played per day (default 4). */
  matchesPerDay: number;
  /** Matches that run in parallel in one slot (default 2). */
  parallelPerSlot: number;
  /** Minutes between consecutive slots on the same day (default 30). */
  slotGapMinutes: number;
}

/**
 * Computes a date+time for each PLAYABLE match (by matchNumber), grouped into
 * days and parallel slots. Returns [{ matchId, matchTime: ISO }]. BYE matches
 * are skipped. Empty when start time is invalid.
 */
export function computeAutoSchedule(
  matches: BracketMatchRow[],
  params: AutoScheduleParams,
  tz: string | undefined,
): Array<{ matchId: string; matchTime: string }> {
  const baseIso = localInputToIso(params.startLocal, tz);
  if (!baseIso) return [];
  const base = new Date(baseIso).getTime();
  const perDay = Math.max(1, params.matchesPerDay);
  const parallel = Math.max(1, params.parallelPerSlot);
  const gap = Math.max(0, params.slotGapMinutes);

  const playable = matches
    .filter((m) => m.status !== "Bye")
    .sort((a, b) => a.matchNumber - b.matchNumber);

  return playable.map((m, i) => {
    const day = Math.floor(i / perDay);
    const within = i % perDay;
    const slot = Math.floor(within / parallel);
    const ms = base + day * 86_400_000 + slot * gap * 60_000;
    return { matchId: m._id, matchTime: new Date(ms).toISOString() };
  });
}
