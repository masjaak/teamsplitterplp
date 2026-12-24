// Detect the viewer's regional Indonesian timezone label from the
// browser's IANA timezone. Used by the public room page to show a
// secondary "Waktu kamu: HH.MM <TZ>" line whenever the viewer's
// timezone differs from the organizer's.
//
// Returns null for any timezone outside Indonesia's three regions
// (or when Intl is unavailable / throws). Callers should treat null
// as "don't show the secondary line" and just display the organizer
// time.
//
// Pure / no side effects, but reads from `globalThis.Intl` so SSR
// callers see null (which is safe).
//
// See `viewer-tz.test.ts` for the documented mapping and fallback
// behavior.

import type { TzLabel } from "../../convex/roomTime";

// IANA timezone → regional Indonesian label. Includes legacy
// aliases (Asia/Ujung_Pandang) so we don't miss devices stuck on
// older zone data.
const IANA_TO_REGION: Record<string, TzLabel> = {
  "Asia/Jakarta": "WIB",
  "Asia/Pontianak": "WIB",
  "Asia/Makassar": "WITA",
  "Asia/Ujung_Pandang": "WITA",
  "Asia/Jayapura": "WIT",
};

/** Device-local date and time with its zone ("25 Des 2026, 09.16 WITA"), so a deadline is never ambiguous. */
export function formatDeviceDateTime(value: string | number): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : date.toLocaleString("id-ID", {
        day: "numeric",
        month: "short",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        timeZoneName: "short",
      });
}

export function detectViewerTz(): TzLabel | null {
  try {
    if (typeof globalThis.Intl?.DateTimeFormat !== "function") return null;
    const tz = globalThis.Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (!tz) return null;
    return IANA_TO_REGION[tz] ?? null;
  } catch {
    return null;
  }
}
