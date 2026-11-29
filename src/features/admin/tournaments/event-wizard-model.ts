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

/** Capacity wording in the unit members register with: squads for squad events, players otherwise. */
export function capacityCopy(input: {
  competitionType: CompetitionType;
  capacity: number;
  squad: boolean;
  maxSubstitutes: number;
}) {
  const players = input.competitionType === "5v5" ? input.capacity * 5 : input.capacity;
  if (input.squad) {
    return {
      fieldLabel: "Jumlah squad",
      headline: `${input.capacity} squad`,
      detail: `Kuota dihitung per squad. ${input.capacity} squad × 5 pemain inti = ${players} pemain, plus maks ${input.maxSubstitutes} cadangan per squad.`,
      review: `${input.capacity} squad (${players} pemain inti)`,
    };
  }
  const fieldLabel = input.competitionType === "5v5" ? "Jumlah tim" : "Jumlah pemain";
  const detail =
    input.competitionType === "5v5"
      ? `${input.capacity} tim × 5 pemain. Waitlist terpisah dari kuota ini.`
      : "Satu pemain menjadi satu peserta bracket. Waitlist terpisah dari kuota ini.";
  return { fieldLabel, headline: `${players} pemain`, detail, review: `${players} pemain` };
}
