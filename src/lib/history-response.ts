export type TournamentHistoryItem = {
  _id: string;
  tournamentId: string;
  roomCode: string;
  tournamentName: string;
  seasonLabel: string;
  teamName: string;
  rosterSnapshot: string[];
  playerNameSnapshot: string;
  mlbbNicknameSnapshot: string;
  mlbbIdSnapshot?: string;
  role?: string;
  placement?: string | number;
  resultLabel?: string;
  achievementLabels: string[];
  createdAt: number;
  source?: "canonical" | "legacy";
  participantMode?: "individual" | "team" | "room";
  participantStatus?: string;
  lifecycle?:
    | "registered"
    | "upcoming"
    | "ready"
    | "ongoing"
    | "completed"
    | "cancelled"
    | "archived";
  roomTitle?: string;
  eventAt?: number;
  seed?: number;
};

export type MatchHistoryItem = {
  _id: string;
  tournamentId: string;
  roomCode: string;
  matchId: string;
  teamName: string;
  opponentTeamName: string;
  roundLabel: string;
  bracketStage?: string;
  matchDate?: number;
  createdAt?: number;
  scoreFor?: number;
  scoreAgainst?: number;
  result: "scheduled" | "bye" | "win" | "loss" | "draw";
  source?: "canonical" | "legacy";
  tournamentName?: string;
  participantMode?: "individual" | "team";
  matchStatus?: string;
  stageStatus?: string;
  advanced?: boolean;
};

export type HistoryPageItem =
  | { key: string; type: "tournament"; timestamp: number; data: TournamentHistoryItem }
  | { key: string; type: "match"; timestamp: number; data: MatchHistoryItem };

export type HistoryPage = {
  items: HistoryPageItem[];
  nextCursor: string | null;
  hasMore: boolean;
};

export type HistoryPaginationLifecycle =
  | "initial_loading"
  | "ready"
  | "genuine_empty"
  | "loading_more"
  | "load_more_error"
  | "malformed"
  | "query_error"
  | "complete";

export type HistoryPageClassification =
  | { state: "initial_loading" }
  | { state: "malformed" }
  | { state: "ready" | "genuine_empty" | "complete"; data: HistoryPage };

export type NormalizedHistory = {
  tournamentHistory: TournamentHistoryItem[];
  matchHistory: MatchHistoryItem[];
  tournamentsParticipated: number;
  tournamentsWon: number;
  rsvpYesCount: number;
  attendancePresentCount: number;
  mostPlayedRole: string | null;
};

export type HistoryResponseClassification =
  | { state: "loading" }
  | { state: "malformed" }
  | { state: "empty" | "ready" | "legacy_ready"; data: NormalizedHistory };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isFiniteNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

const isOptionalString = (value: unknown) => value === undefined || typeof value === "string";

const isOptionalFiniteNumber = (value: unknown) => value === undefined || isFiniteNumber(value);

const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const hasStringFields = (value: Record<string, unknown>, fields: string[]) =>
  fields.every((field) => typeof value[field] === "string");

const isTournamentHistoryItem = (value: unknown): value is TournamentHistoryItem => {
  if (!isRecord(value)) return false;

  return (
    hasStringFields(value, [
      "_id",
      "tournamentId",
      "roomCode",
      "tournamentName",
      "seasonLabel",
      "teamName",
      "playerNameSnapshot",
      "mlbbNicknameSnapshot",
    ]) &&
    isStringArray(value.rosterSnapshot) &&
    isStringArray(value.achievementLabels) &&
    isFiniteNumber(value.createdAt) &&
    isOptionalString(value.mlbbIdSnapshot) &&
    isOptionalString(value.role) &&
    isOptionalString(value.resultLabel) &&
    isOptionalString(value.source) &&
    isOptionalString(value.participantMode) &&
    isOptionalString(value.participantStatus) &&
    isOptionalString(value.lifecycle) &&
    isOptionalString(value.roomTitle) &&
    isOptionalFiniteNumber(value.eventAt) &&
    isOptionalFiniteNumber(value.seed) &&
    (value.placement === undefined ||
      typeof value.placement === "string" ||
      isFiniteNumber(value.placement))
  );
};

const isMatchHistoryItem = (value: unknown): value is MatchHistoryItem => {
  if (!isRecord(value)) return false;

  return (
    hasStringFields(value, [
      "_id",
      "tournamentId",
      "roomCode",
      "matchId",
      "teamName",
      "opponentTeamName",
      "roundLabel",
    ]) &&
    isOptionalString(value.bracketStage) &&
    (value.matchDate === undefined || isFiniteNumber(value.matchDate)) &&
    (value.createdAt === undefined || isFiniteNumber(value.createdAt)) &&
    isOptionalFiniteNumber(value.scoreFor) &&
    isOptionalFiniteNumber(value.scoreAgainst) &&
    (value.result === "scheduled" ||
      value.result === "bye" ||
      value.result === "win" ||
      value.result === "loss" ||
      value.result === "draw") &&
    isOptionalString(value.source) &&
    isOptionalString(value.tournamentName) &&
    isOptionalString(value.participantMode) &&
    isOptionalString(value.matchStatus) &&
    isOptionalString(value.stageStatus) &&
    (value.advanced === undefined || typeof value.advanced === "boolean")
  );
};

const isHistoryPageItem = (value: unknown): value is HistoryPageItem => {
  if (!isRecord(value) || typeof value.key !== "string" || !isFiniteNumber(value.timestamp)) {
    return false;
  }
  if (value.type === "tournament") return isTournamentHistoryItem(value.data);
  if (value.type === "match") return isMatchHistoryItem(value.data);
  return false;
};

export function classifyHistoryPageResponse(value: unknown): HistoryPageClassification {
  if (value === undefined) return { state: "initial_loading" };
  if (
    !isRecord(value) ||
    !Array.isArray(value.items) ||
    typeof value.hasMore !== "boolean" ||
    (value.nextCursor !== null && typeof value.nextCursor !== "string") ||
    (value.hasMore ? typeof value.nextCursor !== "string" : value.nextCursor !== null)
  ) {
    return { state: "malformed" };
  }
  const items = value.items.filter(isHistoryPageItem);
  if (value.items.length > 0 && items.length === 0) return { state: "malformed" };
  const data = { ...value, items } as HistoryPage;
  if (data.items.length === 0) return { state: "genuine_empty", data };
  return { state: data.hasMore ? "ready" : "complete", data };
}

export function mergeHistoryItems(
  existing: HistoryPageItem[],
  incoming: HistoryPageItem[],
): HistoryPageItem[] {
  const keys = new Set(existing.map((item) => item.key));
  return [...existing, ...incoming.filter((item) => !keys.has(item.key))];
}

const optionalNumberIsValid = (value: unknown) => value === undefined || isFiniteNumber(value);

const normalizeMetrics = (raw: Record<string, unknown>) => {
  if (
    !optionalNumberIsValid(raw.tournamentsParticipated) ||
    !optionalNumberIsValid(raw.tournamentsWon) ||
    !optionalNumberIsValid(raw.rsvpYesCount) ||
    !optionalNumberIsValid(raw.attendancePresentCount) ||
    (raw.mostPlayedRole !== undefined &&
      raw.mostPlayedRole !== null &&
      typeof raw.mostPlayedRole !== "string")
  ) {
    return null;
  }

  return {
    tournamentsParticipated: raw.tournamentsParticipated ?? 0,
    tournamentsWon: raw.tournamentsWon ?? 0,
    rsvpYesCount: raw.rsvpYesCount ?? 0,
    attendancePresentCount: raw.attendancePresentCount ?? 0,
    mostPlayedRole: raw.mostPlayedRole ?? null,
  } as const;
};

export function classifyHistoryResponse(value: unknown): HistoryResponseClassification {
  if (value === undefined) return { state: "loading" };
  if (!isRecord(value)) return { state: "malformed" };

  const metrics = normalizeMetrics(value);
  if (!metrics) return { state: "malformed" };

  const hasTournamentHistory = Object.hasOwn(value, "tournamentHistory");
  const hasMatchHistory = Object.hasOwn(value, "matchHistory");
  if (hasTournamentHistory !== hasMatchHistory) return { state: "malformed" };

  if (hasTournamentHistory && hasMatchHistory) {
    if (!Array.isArray(value.tournamentHistory) || !Array.isArray(value.matchHistory)) {
      return { state: "malformed" };
    }
    if (
      !value.tournamentHistory.every(isTournamentHistoryItem) ||
      !value.matchHistory.every(isMatchHistoryItem)
    ) {
      return { state: "malformed" };
    }

    const data: NormalizedHistory = {
      ...metrics,
      tournamentHistory: value.tournamentHistory,
      matchHistory: value.matchHistory,
    };
    return {
      state:
        data.tournamentHistory.length === 0 && data.matchHistory.length === 0 ? "empty" : "ready",
      data,
    };
  }

  const legacyMetricFields = [
    "tournamentsParticipated",
    "tournamentsWon",
    "rsvpYesCount",
    "attendancePresentCount",
    "mostPlayedRole",
  ];
  if (legacyMetricFields.every((field) => Object.hasOwn(value, field))) {
    const data: NormalizedHistory = {
      ...metrics,
      tournamentHistory: [],
      matchHistory: [],
    };
    return { state: "legacy_ready", data };
  }

  return { state: "malformed" };
}
