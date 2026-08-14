export const TOURNAMENT_FORMATS = [
  "double_elimination",
  "single_elimination",
  "round_robin",
] as const;

export type TournamentFormat = (typeof TOURNAMENT_FORMATS)[number];

export function isTournamentFormat(value: unknown): value is TournamentFormat {
  return (
    value === "double_elimination" ||
    value === "single_elimination" ||
    value === "round_robin"
  );
}

export function getTournamentFormat(tournament: {
  tournamentFormat?: string;
  bracketMode?: string;
} | null | undefined): TournamentFormat {
  if (isTournamentFormat(tournament?.tournamentFormat)) {
    return tournament.tournamentFormat;
  }
  if (isTournamentFormat(tournament?.bracketMode)) {
    return tournament.bracketMode;
  }
  return "double_elimination";
}

export function tournamentFormatLabel(format: TournamentFormat): string {
  if (format === "single_elimination") return "Single Elimination";
  if (format === "round_robin") return "Round Robin";
  return "Double Elimination";
}

export function tournamentFormatShortLabel(format: TournamentFormat): string {
  if (format === "single_elimination") return "Single Elim";
  if (format === "round_robin") return "Round Robin";
  return "Double Elim";
}

export function canRequestStagePreview(
  stage: { order: number; participantIds?: string[] } | null | undefined,
  selectedCount: number,
  formatDirty: boolean,
  previousStageCompleted = true,
) {
  return Boolean(
    stage &&
    selectedCount >= 2 &&
    !formatDirty &&
    (stage.order === 1 ||
      ((stage.participantIds?.length ?? 0) > 0 && previousStageCompleted)),
  );
}
