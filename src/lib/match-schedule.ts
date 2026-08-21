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

// ---------------------------------------------------------------------------
// Tournament per-match scheduling (storage unit: epoch milliseconds).
// The tournamentMatches.scheduledAt field stores an ms epoch. These helpers
// bridge it to/from the ISO-based fixed-offset helpers above without ever
// depending on the browser's timezone.
// ---------------------------------------------------------------------------

/** Epoch ms → "YYYY-MM-DDTHH:MM" (local wall-clock in the room's tz). "" if absent. */
export function epochToLocalInput(epochMs: number | undefined | null, tz: string | undefined): string {
  if (epochMs === undefined || epochMs === null) return "";
  const iso = new Date(epochMs).toISOString();
  return isoToLocalInput(iso, tz);
}

/** "YYYY-MM-DDTHH:MM" (room tz local) → epoch ms. null if empty/invalid. */
export function localInputToEpoch(local: string, tz: string | undefined): number | null {
  if (!local) return null;
  const iso = localInputToIso(local, tz);
  if (!iso) return null;
  const ms = new Date(iso).getTime();
  return Number.isNaN(ms) ? null : ms;
}

/** Epoch ms → "Kamis, 21 Agu · 21.00 WIB" (wall-clock in room tz). "" if absent. */
export function formatEpochSchedule(epochMs: number | undefined | null, tz: string | undefined): string {
  if (epochMs === undefined || epochMs === null) return "";
  const iso = new Date(epochMs).toISOString();
  return formatMatchSchedule(iso, tz);
}

export interface AutoScheduleParams {
  /** First day's start, "YYYY-MM-DDTHH:MM" (local in room tz). */
  startLocal: string;
  /** Matches that run in parallel in one slot (default 2). */
  parallelPerSlot: number;
  /** Minutes between consecutive slots on the same day (default 30). */
  slotGapMinutes: number;
}

/** Section play order: Winner Bracket → Lower Bracket → Grand Final. */
function sectionOrder(section: string | undefined): number {
  if (section === "loser") return 1;
  if (section === "grand_final") return 2;
  return 0; // winner / single-elim
}

/**
 * Computes a date+time for each PLAYABLE match. Each ROUND (within its
 * section) becomes its own DAY starting at the same clock time — so every
 * round (incl. each Lower Bracket round) is clean & synced (21.00, 21.30…),
 * different rounds land on different days, and a round never splits across
 * a day boundary. Matches in a round run `parallelPerSlot` at a time.
 * Returns [{ matchId, matchTime: ISO }]; BYE matches are skipped.
 */
export function computeAutoSchedule(
  matches: BracketMatchRow[],
  params: AutoScheduleParams,
  tz: string | undefined,
): Array<{ matchId: string; matchTime: string }> {
  const baseIso = localInputToIso(params.startLocal, tz);
  if (!baseIso) return [];
  const base = new Date(baseIso).getTime();
  const parallel = Math.max(1, params.parallelPerSlot);
  const gap = Math.max(0, params.slotGapMinutes);

  // Group playable matches by (section, round); one group = one day.
  const groups = new Map<number, BracketMatchRow[]>();
  for (const m of matches) {
    if (m.status === "Bye") continue;
    const key = sectionOrder(m.bracketSection) * 1000 + (m.round || 0);
    const arr = groups.get(key) ?? [];
    arr.push(m);
    groups.set(key, arr);
  }
  const dayKeys = [...groups.keys()].sort((a, b) => a - b);

  const out: Array<{ matchId: string; matchTime: string }> = [];
  dayKeys.forEach((key, dayIdx) => {
    const dayStart = base + dayIdx * 86_400_000;
    const dayMatches = (groups.get(key) ?? []).sort(
      (a, b) => a.matchNumber - b.matchNumber,
    );
    dayMatches.forEach((m, i) => {
      const slot = Math.floor(i / parallel);
      const ms = dayStart + slot * gap * 60_000;
      out.push({ matchId: m._id, matchTime: new Date(ms).toISOString() });
    });
  });
  return out;
}
