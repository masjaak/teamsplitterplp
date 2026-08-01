// Pure datetime + state helpers for rooms.
//
// Rooms now carry tz-aware ISO datetime strings (matchAt,
// registrationDeadlineAt) plus a tzLabel for display. Old text-only
// fields (matchTime, registrationDeadline) are kept for backward compat
// with rooms created before this change — getRoomEffectiveStatus falls
// back to them when matchAt is missing.
//
// Shared between the Convex server (convex/rooms.ts, others) and the
// frontend via re-export from src/lib/roomTime.ts.

export type TzLabel = "WIB" | "WITA" | "WIT";

export const TZ_OFFSET: Record<TzLabel, string> = {
  WIB: "+07:00",
  WITA: "+08:00",
  WIT: "+09:00",
};

export const TZ_OFFSET_MINUTES: Record<TzLabel, number> = {
  WIB: 7 * 60,
  WITA: 8 * 60,
  WIT: 9 * 60,
};

export function tzOffsetForLabel(label: TzLabel | string | undefined): string {
  if (label === "WIB" || label === "WITA" || label === "WIT") {
    return TZ_OFFSET[label];
  }
  return TZ_OFFSET.WIB;
}

function tzOffsetMinutes(label: TzLabel | string | undefined): number {
  if (label === "WIB" || label === "WITA" || label === "WIT") {
    return TZ_OFFSET_MINUTES[label];
  }
  return TZ_OFFSET_MINUTES.WIB;
}

// ---------------------------------------------------------------------------
// Calendar arithmetic in a target timezone
// ---------------------------------------------------------------------------

type CalendarDate = { y: string; m: string; d: string };

function pad2(n: number): string {
  return n.toString().padStart(2, "0");
}

/**
 * Year/month/day of the calendar in the target timezone for the given moment.
 * Implemented by shifting UTC ms by the target offset, then reading UTC
 * fields. Avoids depending on Intl, which keeps tests deterministic across
 * environments.
 */
function calendarInTz(now: Date, tzLabel: TzLabel): CalendarDate {
  const shifted = new Date(now.getTime() + tzOffsetMinutes(tzLabel) * 60 * 1000);
  return {
    y: String(shifted.getUTCFullYear()),
    m: pad2(shifted.getUTCMonth() + 1),
    d: pad2(shifted.getUTCDate()),
  };
}

function buildIso(c: CalendarDate, hhmm: string, offset: string): string {
  return `${c.y}-${c.m}-${c.d}T${hhmm}:00${offset}`;
}

/**
 * Compute the next "default schedule" for a new room: today's 20:50/21:00
 * in the chosen timezone if there is still time today, otherwise tomorrow.
 *
 * Uses >= so a room created exactly at 20:50 still schedules tomorrow
 * (avoids the "create + instantly close" trap).
 */
export function nextDefaultSchedule(
  now: Date,
  tzLabel: TzLabel = "WIB",
): { matchAt: string; registrationDeadlineAt: string } {
  const offset = tzOffsetForLabel(tzLabel);
  const today = calendarInTz(now, tzLabel);
  const todayDeadline = buildIso(today, "20:50", offset);
  if (now.getTime() < new Date(todayDeadline).getTime()) {
    return {
      matchAt: buildIso(today, "21:00", offset),
      registrationDeadlineAt: todayDeadline,
    };
  }
  // Tomorrow — compute by advancing the today-midnight moment by 24h, then
  // read its calendar in the same target timezone (handles month/year
  // rollover and DST-equivalent edge cases, although Indonesia doesn't
  // observe DST).
  const todayMidnight = new Date(buildIso(today, "00:00", offset));
  const tomorrowMs = todayMidnight.getTime() + 24 * 60 * 60 * 1000;
  const tomorrow = calendarInTz(new Date(tomorrowMs), tzLabel);
  return {
    matchAt: buildIso(tomorrow, "21:00", offset),
    registrationDeadlineAt: buildIso(tomorrow, "20:50", offset),
  };
}

// ---------------------------------------------------------------------------
// Display formatting
// ---------------------------------------------------------------------------

const ID_MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

/**
 * Render an ISO datetime in Indonesian locale, displayed in the room's
 * timezone, with a dot-separated time and the user-facing tz label.
 *
 * Returns "" on bad input rather than throwing — display code should not
 * crash on a malformed value.
 */
export function formatRoomSchedule(iso: string, tzLabel: TzLabel | string | undefined): string {
  if (!iso) return "";
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return "";
  const label = tzLabel === "WIB" || tzLabel === "WITA" || tzLabel === "WIT" ? tzLabel : "WIB";
  const minutes = tzOffsetMinutes(label);
  const shifted = new Date(t.getTime() + minutes * 60 * 1000);
  const day = shifted.getUTCDate();
  const month = ID_MONTHS[shifted.getUTCMonth()];
  const year = shifted.getUTCFullYear();
  const hh = pad2(shifted.getUTCHours());
  const mm = pad2(shifted.getUTCMinutes());
  return `${day} ${month} ${year}, ${hh}.${mm} ${label}`;
}

/**
 * Time-only variant of `formatRoomSchedule` — emits "HH.MM <TZ>"
 * without the date prefix. Used by the public room page for the
 * secondary "Waktu kamu: 22.00 WITA" hint beneath the organizer's
 * full schedule line.
 *
 * Same contract as `formatRoomSchedule`: returns "" on bad input,
 * unknown tzLabel falls back to WIB.
 */
export function formatTimeInTz(iso: string, tzLabel: TzLabel | string | undefined): string {
  if (!iso) return "";
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return "";
  const label = tzLabel === "WIB" || tzLabel === "WITA" || tzLabel === "WIT" ? tzLabel : "WIB";
  const minutes = tzOffsetMinutes(label);
  const shifted = new Date(t.getTime() + minutes * 60 * 1000);
  const hh = pad2(shifted.getUTCHours());
  const mm = pad2(shifted.getUTCMinutes());
  return `${hh}.${mm} ${label}`;
}

// ---------------------------------------------------------------------------
// Effective status state machine
// ---------------------------------------------------------------------------

export type RoomLike = {
  status: string;
  maxPlayers: number;
  closedMessage?: string;
  registrationState?: string;
  registrationClosedReason?: string;
  registrationAutoCloseAt?: string;
  // New tz-aware fields (preferred):
  matchAt?: string;
  registrationDeadlineAt?: string;
  timezoneLabel?: string;
  // Old text-only fields (fallback):
  matchTime?: string;
  registrationDeadline?: string;
};

export type EffectiveReason =
  | "open"
  | "manual_closed"
  | "archived"
  | "finished"
  | "quota_full"
  | "deadline_passed"
  | "match_started";

export type EffectiveStatus = {
  effectiveStatus: "Open" | "Closed";
  reason: EffectiveReason;
  message: string;
  isFull: boolean;
  isDeadlinePassed: boolean;
  isMatchStarted: boolean;
};

const QUOTA_MSG = "Slot mabar sudah penuh. Tunggu arahan admin di grup WhatsApp.";
const DEADLINE_MSG =
  "Form mabar sudah ditutup. Tunggu admin split team dan share hasilnya di grup WhatsApp.";
const MATCH_STARTED_MSG = "Mabar sudah dimulai. Tunggu sesi berikutnya ya.";
const ARCHIVED_MSG = "Room mabar ini sudah selesai.";
const FINISHED_MSG = "Mabar sudah selesai. Terima kasih sudah ikut serta!";

const DEFAULT_CLOSED_MSG =
  "Form mabar sudah ditutup. Tunggu admin share hasil split team di grup WhatsApp.";

const TIME_RE = /(\d{1,2})[.:](\d{2})/;

/**
 * Fallback parser for the legacy "HH.MM" / "HH:MM" format. Returns the
 * absolute moment that today (in the room's timezone) becomes that time.
 * Returns null on unparseable input — the caller treats null as "no
 * constraint", which is the safe / non-locking behavior.
 */
function parseLegacyTime(
  text: string | undefined,
  now: Date,
  tzLabel: TzLabel | string | undefined,
): Date | null {
  if (!text) return null;
  const m = TIME_RE.exec(text);
  if (!m) return null;
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  const offset = tzOffsetForLabel(tzLabel);
  const today = calendarInTz(now, normalizeTz(tzLabel));
  const iso = buildIso(today, `${pad2(hours)}:${pad2(minutes)}`, offset);
  const t = new Date(iso);
  return Number.isNaN(t.getTime()) ? null : t;
}

function normalizeTz(label: string | undefined): TzLabel {
  return label === "WITA" || label === "WIT" ? label : "WIB";
}

/**
 * Effective status of a room at a given moment.
 *
 * Priority order (most authoritative first):
 *   1. archived          — admin filed the room away
 *   2. finished          — admin marked room as selesai
 *   3. manual_closed     — admin pressed Close Registration
 *   4. quota_full        — registered count reached maxPlayers
 *   5. match_started     — now >= matchAt
 *   6. deadline_passed   — now >= registrationDeadlineAt
 *   7. open              — none of the above
 *
 * matchAt / registrationDeadlineAt are the source of truth when present.
 * Falls back to the legacy text fields for rooms created before this
 * change, parsing them as "today at that local time".
 */
export function getRoomEffectiveStatus(
  room: RoomLike,
  validPlayerCount: number,
  now: Date = new Date(),
): EffectiveStatus {
  const tz = normalizeTz(room.timezoneLabel);

  const matchAt =
    room.matchAt && !Number.isNaN(new Date(room.matchAt).getTime())
      ? new Date(room.matchAt)
      : parseLegacyTime(room.matchTime, now, tz);

  const autoCloseAt = room.registrationAutoCloseAt ?? room.registrationDeadlineAt;
  const deadline =
    autoCloseAt && !Number.isNaN(new Date(autoCloseAt).getTime())
      ? new Date(autoCloseAt)
      : parseLegacyTime(room.registrationDeadline, now, tz);

  const isFull = validPlayerCount >= room.maxPlayers;
  const isDeadlinePassed = !!deadline && now.getTime() >= deadline.getTime();
  const isMatchStarted = !!matchAt && now.getTime() >= matchAt.getTime();

  if (room.status === "Archived") {
    return closed("archived", ARCHIVED_MSG);
  }
  if (room.status === "Finished") {
    return closed("finished", FINISHED_MSG);
  }
  if (room.registrationState === "closed") {
    const reason = room.registrationClosedReason;
    if (reason === "deadline") return closed("deadline_passed", DEADLINE_MSG);
    if (reason === "capacity") return closed("quota_full", QUOTA_MSG);
    const msg = room.closedMessage?.trim() || DEFAULT_CLOSED_MSG;
    return closed("manual_closed", msg);
  }
  if (room.status === "Closed" && room.registrationState === undefined) {
    const msg = room.closedMessage?.trim() || DEFAULT_CLOSED_MSG;
    return closed("manual_closed", msg);
  }
  if (isFull) {
    return closed("quota_full", QUOTA_MSG);
  }
  if (isMatchStarted) {
    return closed("match_started", MATCH_STARTED_MSG);
  }
  if (isDeadlinePassed) {
    return closed("deadline_passed", DEADLINE_MSG);
  }
  return {
    effectiveStatus: "Open",
    reason: "open",
    message: "",
    isFull,
    isDeadlinePassed,
    isMatchStarted,
  };

  function closed(reason: EffectiveReason, message: string): EffectiveStatus {
    return {
      effectiveStatus: "Closed",
      reason,
      message,
      isFull,
      isDeadlinePassed,
      isMatchStarted,
    };
  }
}
