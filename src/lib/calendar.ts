// Phase 4a — Add to Calendar (URL + ICS).
//
// Pure helpers for generating Google Calendar template URLs and ICS
// (iCalendar) file content. No OAuth, no backend, no token storage —
// member opens a pre-filled link / downloads a file, calendar app
// adds the event.
//
// Time format references:
//   Google: YYYYMMDDTHHMMSSZ (UTC, 'Z' suffix)
//   ICS:    same UTC format, used in DTSTART/DTEND
//
// Both Google + ICS expect UTC; we always convert local-to-UTC in
// helpers below. ICS line endings MUST be CRLF per RFC 5545.

export type CalendarEvent = {
  title: string;
  description?: string;
  location?: string;
  /** Event start, ms since epoch (UTC). */
  startAt: number;
  /** Event end, ms since epoch (UTC). Defaults to start + 4hrs if omitted. */
  endAt?: number;
};

/**
 * Default tournament duration when admin hasn't specified an end time
 * — most PLP mabar runs ~4 hours including warm-up + announcement.
 */
export const DEFAULT_DURATION_MS = 4 * 60 * 60 * 1000;

// ---------------------------------------------------------------------------
// Date formatting
// ---------------------------------------------------------------------------

/**
 * Format ms-epoch as Google Calendar / ICS UTC string:
 * "20251201T140000Z".
 *
 * Pure function — no Date.now / mutation. Matches calendar API
 * spec exactly: 4-digit year, 2-digit month, 2-digit day, 'T',
 * 2-digit hour, 2-digit minute, 2-digit second, 'Z'.
 */
export function formatDateForCalendar(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => n.toString().padStart(2, "0");
  return (
    d.getUTCFullYear().toString() +
    pad(d.getUTCMonth() + 1) +
    pad(d.getUTCDate()) +
    "T" +
    pad(d.getUTCHours()) +
    pad(d.getUTCMinutes()) +
    pad(d.getUTCSeconds()) +
    "Z"
  );
}

/**
 * Resolve end time — explicit endAt or startAt + DEFAULT_DURATION_MS.
 * Centralised so Google + ICS paths agree on duration.
 */
export function resolveEndAt(event: CalendarEvent): number {
  return event.endAt ?? event.startAt + DEFAULT_DURATION_MS;
}

// ---------------------------------------------------------------------------
// Google Calendar URL
// ---------------------------------------------------------------------------

/**
 * Build a Google Calendar template URL. Opening it in a browser shows
 * the event creation screen with all fields pre-filled — user just
 * taps "Save".
 *
 * Spec: https://calendar.google.com/calendar/render?action=TEMPLATE&...
 */
export function buildGoogleCalendarUrl(event: CalendarEvent): string {
  const startStr = formatDateForCalendar(event.startAt);
  const endStr = formatDateForCalendar(resolveEndAt(event));
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates: `${startStr}/${endStr}`,
  });
  if (event.description) params.set("details", event.description);
  if (event.location) params.set("location", event.location);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

// ---------------------------------------------------------------------------
// ICS content
// ---------------------------------------------------------------------------

/**
 * RFC 5545 specifies max 75 octets per content line. Long values
 * must be folded with CRLF + space. Practically rare for our use
 * (titles/descriptions stay under 75 chars), but we implement
 * defensively for descriptions which may include URLs.
 */
function foldIcsLine(line: string): string {
  if (line.length <= 75) return line;
  const chunks: string[] = [];
  let remaining = line;
  while (remaining.length > 75) {
    chunks.push(remaining.slice(0, 75));
    remaining = remaining.slice(75);
  }
  chunks.push(remaining);
  return chunks.join("\r\n ");
}

/**
 * RFC 5545: backslash, semicolon, comma, and newline must be escaped
 * in TEXT-typed fields (SUMMARY, DESCRIPTION, LOCATION).
 */
function escapeIcsText(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\n/g, "\\n")
    .replace(/\r/g, "");
}

/**
 * Build ICS content compatible with Apple Calendar, Outlook, Samsung
 * Calendar, Thunderbird, Fantastical, etc. Use as the body of a
 * downloaded .ics file.
 */
export function buildIcsContent(
  event: CalendarEvent,
  options: { uid?: string; organizer?: string } = {},
): string {
  const startStr = formatDateForCalendar(event.startAt);
  const endStr = formatDateForCalendar(resolveEndAt(event));
  // UID needs to be globally unique. Caller can override; default to
  // start time + title hash so the same event re-imports as update,
  // not duplicate.
  const uid =
    options.uid ??
    `plp-${event.startAt}-${event.title.replace(/\W+/g, "-").toLowerCase()}@pakloginpak`;
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Pak Login Pak//PLP Team Splitter//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${formatDateForCalendar(Date.now())}`,
    `DTSTART:${startStr}`,
    `DTEND:${endStr}`,
    `SUMMARY:${escapeIcsText(event.title)}`,
  ];
  if (event.description) {
    lines.push(`DESCRIPTION:${escapeIcsText(event.description)}`);
  }
  if (event.location) {
    lines.push(`LOCATION:${escapeIcsText(event.location)}`);
  }
  if (options.organizer) {
    lines.push(`ORGANIZER:${options.organizer}`);
  }
  lines.push("END:VEVENT", "END:VCALENDAR");
  return lines.map(foldIcsLine).join("\r\n") + "\r\n";
}

// ---------------------------------------------------------------------------
// Browser-only: trigger ICS download
// ---------------------------------------------------------------------------

declare const window: {
  URL: { createObjectURL: (blob: Blob) => string; revokeObjectURL: (url: string) => void };
  document: {
    createElement: (tag: "a") => HTMLAnchorElement;
    body: { appendChild: (el: HTMLElement) => void; removeChild: (el: HTMLElement) => void };
  };
};

/**
 * Trigger an .ics file download in the browser. Side-effect — only
 * call from event handlers, never from render. Lives in the same
 * module as pure helpers for convenience; gated by typeof window
 * check so unit tests in node don't crash.
 */
export function downloadIcs(filename: string, content: string): void {
  if (typeof globalThis.window === "undefined") return;
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = window.URL.createObjectURL(blob);
  const a = window.document.createElement("a");
  a.href = url;
  a.download = filename.endsWith(".ics") ? filename : `${filename}.ics`;
  window.document.body.appendChild(a);
  a.click();
  window.document.body.removeChild(a);
  window.URL.revokeObjectURL(url);
}
