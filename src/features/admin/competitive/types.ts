export type CompetitiveSelectionStatus = "Selected" | "Waitlist" | "Needs Review" | "Eliminated";

export type CompetitiveSelectionPreviewRow = {
  playerId: string;
  name: string;
  nickname: string;
  mainRole: string | null;
  secondaryRole?: string | null;
  roleUsed?: string | null;
  fallbackUsed?: boolean;
  mainRoleSnapshot?: string | null;
  secondaryRoleSnapshot?: string | null;
  rank: string | null;
  rankStars: number;
  rankScore: number | null;
  selectionStatus: CompetitiveSelectionStatus;
  selectionReason: string;
  rankPositionInRole: number | null;
  manualOverride?: boolean;
  overrideReason?: string | null;
  manualEntrySource?: string | null;
};

export type BalancedCompetitiveTeamGeneration = {
  generationId: string;
  teamCount: number;
  teamSize: number;
  includeFlex: boolean;
  includeWaitlist: boolean;
  generatedAt: number;
  generatedByAdmin: string;
  teams: Array<{
    teamName: string;
    teamIndex: number;
    totalScore: number;
    averageScore: number;
    scoreGapFromAverage: number;
    roleCoverage: string[];
    players: Array<{
      playerId: string;
      name: string;
      nickname: string;
      mainRole: string;
      rank: string;
      rankStars: number;
      rankScore: number;
      assignedCompetitiveRole: string;
      competitiveRole?: string | null;
      fallbackUsed?: boolean;
      mainRoleSnapshot?: string | null;
      secondaryRoleSnapshot?: string | null;
    }>;
  }>;
  warnings: string[];
  averageScore: number;
  scoreGap: number;
};

export type CompetitiveApplyPreview = {
  hasActiveGeneration: boolean;
  existingAssignments: number;
  appliedPlayerCount: number;
  teamCount: number;
  warnings: string[];
};
