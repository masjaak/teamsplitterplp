export const COMPETITIVE_CORE_ROLES = [
  "Roamer",
  "Jungler",
  "Midlaner",
  "Goldlaner",
  "Explaner",
] as const;
export const COMPETITIVE_ROOM_ROLES = [...COMPETITIVE_CORE_ROLES, "Flex"] as const;

export type CompetitiveSelectionStatus = "Selected" | "Waitlist" | "Needs Review" | "Eliminated";

export type CompetitiveSelectionPlayer = {
  _id: string;
  name: string;
  nickname: string;
  mainRole?: string | null;
  secondaryRole?: string | null;
  rank?: string | null;
  rankStars?: number | null;
  status?: string | null;
  isValid?: boolean | null;
  createdAt?: number | null;
  manualEntrySource?: string | null;
};

export type CompetitiveSelectionPreviewRow = {
  playerId: string;
  name: string;
  nickname: string;
  mainRole: string | null;
  secondaryRole: string | null;
  roleUsed: string | null;
  fallbackUsed: boolean;
  mainRoleSnapshot: string | null;
  secondaryRoleSnapshot: string | null;
  rank: string | null;
  rankStars: number;
  rankScore: number | null;
  selectionStatus: Exclude<CompetitiveSelectionStatus, "Eliminated">;
  selectionReason: string;
  rankPositionInRole: number | null;
  manualEntrySource?: string | null;
};

export type CompetitiveSelectionSavedDisplayRow = Omit<
  CompetitiveSelectionPreviewRow,
  "selectionStatus"
> & {
  selectionStatus: CompetitiveSelectionStatus;
  manualOverride: boolean;
  overrideReason: string | null;
};

export type CompetitiveTeamSourcePlayer = {
  playerId: string;
  name: string;
  nickname: string;
  mainRole: string;
  competitiveRole: string;
  fallbackUsed: boolean;
  mainRoleSnapshot: string | null;
  secondaryRoleSnapshot: string | null;
  rank: string;
  rankStars: number;
  rankScore: number;
  createdAt: number;
  preferredTeammatePlayerIds?: string[];
};

export type CompetitiveTeamPlayer = Omit<CompetitiveTeamSourcePlayer, "createdAt"> & {
  assignedCompetitiveRole: string;
};

export type CompetitiveTeamResult = {
  teamName: string;
  teamIndex: number;
  players: CompetitiveTeamPlayer[];
  totalScore: number;
  averageScore: number;
  scoreGapFromAverage: number;
  roleCoverage: string[];
};

const RANK_SCORE: Record<string, number> = {
  "Mythical Immortal": 100,
  "Mythical Glory": 90,
  "Mythical Honor": 80,
  Mythic: 70,
  Legend: 60,
  Epic: 50,
  Grandmaster: 40,
  Master: 30,
  Elite: 20,
  Warrior: 10,
  "Unranked / Classic Player": 0,
};

export function cleanText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

export function isCompetitiveRoomRole(role: string): boolean {
  return (COMPETITIVE_ROOM_ROLES as readonly string[]).includes(role);
}

export function getCompetitiveRankScore(rank: unknown): number | null {
  const cleanRank = cleanText(rank);
  if (!cleanRank) return null;
  return RANK_SCORE[cleanRank] ?? null;
}

function isMythicRank(rank: string | null): boolean {
  return (
    rank === "Mythic" ||
    rank === "Mythical Honor" ||
    rank === "Mythical Glory" ||
    rank === "Mythical Immortal"
  );
}

export function cleanRankStars(value: unknown, rank: string | null): number {
  if (!isMythicRank(rank)) return 0;
  return Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 9999 ? Number(value) : 0;
}

export function getFinalCompetitiveRankScore(rankScore: number, rankStars: number): number {
  return rankScore * 10000 + rankStars;
}

export function uniqueWarnings(warnings: string[]): string[] {
  return [...new Set(warnings)];
}
