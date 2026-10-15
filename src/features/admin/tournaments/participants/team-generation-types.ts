export type TeamAssignmentPreview = {
  teamIndex: number;
  teamName: string;
  teamIdentity: { key: string; name: string; code: string; accent: string; logoSrc: string };
  totalScore: number;
  averageScore: number;
  scoreGapFromAverage: number;
  roleCoverage: string[];
  players: Array<{
    playerId: string;
    displayName: string;
    nickname: string;
    primaryRole: string;
    secondaryRole: string;
    rank: string;
    rankStars: number;
    assignedRole: string;
    fallbackUsed: boolean;
  }>;
};

export type TeamGenerationPreview = {
  expectedRevision: number;
  fingerprint: string;
  teamCount: number;
  assignedPlayerCount: number;
  averageScore: number;
  scoreGap: number;
  warnings: string[];
  teams: TeamAssignmentPreview[];
  regenerate?: boolean;
  teamAssignments?: Array<{ teamIndex: number; playerIds: string[] }>;
};
