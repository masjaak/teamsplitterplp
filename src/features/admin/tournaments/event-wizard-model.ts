export const FORMAT_OPTIONS = [
  ["round_robin", "Round Robin"],
  ["single_elimination", "Single Elimination"],
  ["double_elimination", "Double Elimination"],
  ["round_robin_to_single", "Round Robin → Single Elimination"],
  ["round_robin_to_double", "Round Robin → Double Elimination"],
  ["group_to_single", "Group Stage + Playoffs (2 group, Top 2 lolos)"],
] as const;

export type EventFormat = (typeof FORMAT_OPTIONS)[number][0];
export type CompetitionType = "5v5" | "1vs1";
export const STEPS = ["Event", "Kapasitas", "Waktu", "Review"];

export function defaultLocalDate(daysAhead: number, hour: number, minute = 0) {
  const date = new Date(Date.now() + daysAhead * 86_400_000);
  date.setUTCHours(hour, minute, 0, 0);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}T${pad(hour)}:${pad(minute)}`;
}

export function createIdempotencyKey() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `event-${Date.now()}-${Math.floor(Math.random() * 1_000_000_000)}`;
}

export function bestOfSummary(
  hasPlayoffStage: boolean,
  bestOf: string,
  playoffBestOf: string,
  finalBestOf: string,
) {
  return hasPlayoffStage
    ? `Group BO${bestOf} · Playoff BO${playoffBestOf} · Final BO${finalBestOf}`
    : `Match BO${bestOf} · Final BO${finalBestOf}`;
}

export function squadRegistrationArgs(enabled: boolean, maxSubstitutes: number) {
  return enabled ? { registrationMode: "squad" as const, squadMaxSubstitutes: maxSubstitutes } : {};
}
