export type Participant = {
  _id: string;
  sourceType?: "player" | "team";
  sourcePlayerId?: string;
  sourceTeamName?: string;
  rosterPlayerIds?: string[];
  displayName: string;
  status: "selected" | "reserve" | "invalid";
  seed?: number;
  group?: string;
  qualifyingRank?: number;
  sourceProfileId?: string;
  profileUsername?: string;
  avatarUrl?: string;
  identityStatus?: string;
  nameSource?: string;
};

export type TeamRosterMember = {
  displayName: string;
  nickname: string;
  assignedRole?: string | null;
  fallbackUsed?: boolean;
  primaryRole: string;
  secondaryRole: string;
  rank: string;
};

export type Stage = {
  _id: string;
  order: number;
  type: "round_robin" | "single_elimination" | "double_elimination";
  name: string;
  status: string;
  participantIds?: string[];
  groupAssignmentSource?: "auto" | "admin";
  config: {
    groupCount: number;
    bestOf: number;
    pointsWin: number;
    pointsLoss: number;
    advancement?: {
      mode: "overall" | "per_group";
      topN: number;
      finalStageSize?: number;
    };
    seedingMethod?: string;
    thirdPlace?: boolean;
    finalBestOf?: number;
    balanced?: boolean;
    maxTeamsPerGroup?: number;
  };
};

export type TournamentMatch = {
  _id: string;
  stageId: string;
  matchKey: string;
  group?: string;
  bracketSection?: string;
  round: number;
  matchNumber: number;
  participantAId?: string;
  participantBId?: string;
  scoreA?: number;
  scoreB?: number;
  winnerParticipantId?: string;
  status: "scheduled" | "finished" | "bye";
  bestOf: number;
  scheduledAt?: number;
  scoreCapability: {
    canEditScore: boolean;
    canCorrectScore: boolean;
    reason?: string;
    matchState: string;
    tournamentState: string;
    stageState: string;
  };
};

export type TournamentData = {
  tournament: {
    _id: string;
    name: string;
    participantMode: "individual" | "team";
    teamSize: number;
    formatPreset: string;
    status: string;
    activeStageId?: string;
    revision: number;
  };
  room: {
    _id: string;
    roomCode: string;
    title: string;
    status: string;
    maxPlayers: number;
    registrationDeadline: string;
    registrationDeadlineAt?: string;
    matchTime: string;
    matchAt?: string;
    timezoneLabel?: string;
    closedMessage: string;
    createdAt: number;
    updatedAt: number;
  };
  participants: Participant[];
  stages: Stage[];
  matches: TournamentMatch[];
  standings: Array<{
    stageId: string;
    participantId: string;
    displayName: string;
    group?: string;
    played: number;
    wins: number;
    losses: number;
    points: number;
    scoreDiff: number;
    rank: number;
  }>;
  activity: Array<{
    _id: string;
    actorLabel: string;
    action: string;
    targetType?: string;
    before?: string;
    after?: string;
    createdAt: number;
  }>;
  playerCandidates: Array<{
    _id: string;
    name: string;
    nickname: string;
    mainRole: string;
    secondaryRole: string;
    rank: string;
    status: string;
    isValid: boolean;
    eligible?: boolean;
  }>;
  teamCandidates: Array<{
    participantId?: string;
    name: string;
    sourceTeamName?: string;
    memberCount: number;
    roster?: TeamRosterMember[];
    readiness?: "complete" | "incomplete";
    status?: "selected" | "reserve" | "invalid";
    seed?: number;
    nameSource?: string;
    logoSrc?: string;
  }>;
  registration: {
    state: "open" | "closed";
    reason?: string;
    autoCloseAt?: string;
    openedAt?: number;
    closedAt?: number;
  };
  startReadiness: {
    canStart: boolean;
    blockers: string[];
    warnings: string[];
    tournamentState: string;
    firstStageState: string;
    activeRevision?: number;
    participantCount: number;
    matchCount: number;
    playableMatchCount: number;
    requiresConfirmation: boolean;
  };
  teamReadiness?: {
    canGenerateBracket: boolean;
    blockers: string[];
    warnings: string[];
    selectedTeamIds: string[];
    selectedTeamCount: number;
    requiredTeamSize: number;
    expectedCompleteTeamCount: number;
    completeTeamCount: number;
    incompleteTeamCount: number;
    eligibleParticipantCount: number;
    assignedUniqueParticipantCount: number;
    unassignedEligibleCount: number;
    rosterMemberTotal: number;
    missingMemberSlots: number;
    duplicateAssignmentCount: number;
    duplicateIdentityCount: number;
    rosterFingerprint: string;
    unassignedMembers?: TeamRosterMember[];
  };
};
