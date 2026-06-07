// Forecast estimated clock times for bracket matches.
//
// Community (non-pro) Mobile Legends matches run in a single lobby,
// sequentially. We estimate when each match will play from the room's
// scheduled start (`matchAt`) + a per-match interval (one game ~18min +
// pick/jeda ~7min ≈ 25min). BYE matches aren't played so they don't
// consume a slot. A manual per-match override (BracketMatchRow.matchTime)
// takes precedence over the forecast at the display layer.

import type { BracketMatchRow } from "./brackets";
import { formatTimeInTz } from "./roomTime";

/** Default minutes from the start of one match to the next (game + jeda). */
export const DEFAULT_MATCH_MINUTES = 25;

/**
 * Maps each PLAYABLE match id → estimated clock label ("21.25 WIB"),
 * ordered by matchNumber from `startIso`. Empty map when there's no valid
 * start time. BYE matches are skipped (not played).
 */
export function forecastMatchTimes(
  matches: BracketMatchRow[],
  startIso: string | undefined | null,
  tzLabel: string | undefined,
  perMatchMinutes: number = DEFAULT_MATCH_MINUTES,
): Map<string, string> {
  const out = new Map<string, string>();
  if (!startIso) return out;
  const base = new Date(startIso);
  if (Number.isNaN(base.getTime())) return out;
  const step = (Number.isFinite(perMatchMinutes) ? perMatchMinutes : DEFAULT_MATCH_MINUTES) * 60_000;

  const playable = matches
    .filter((m) => m.status !== "Bye")
    .sort((a, b) => a.matchNumber - b.matchNumber);

  playable.forEach((m, i) => {
    const est = new Date(base.getTime() + i * step);
    const label = formatTimeInTz(est.toISOString(), tzLabel);
    if (label) out.set(m._id, label);
  });
  return out;
}
