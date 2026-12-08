export const PARTICIPANT_MODES = ["individual", "team"] as const;

export type ParticipantMode = (typeof PARTICIPANT_MODES)[number];

export const TOURNAMENT_STATUSES = [
  "draft",
  "registration_open",
  "registration_closed",
  "ready",
  "ongoing",
  "completed",
  "archived",
] as const;

export type TournamentStatus = (typeof TOURNAMENT_STATUSES)[number];

export const STAGE_STATUSES = [
  "draft",
  "configured",
  "generated",
  "ready",
  "published",
  "active",
  "completed",
  "locked",
] as const;

export type StageStatus = (typeof STAGE_STATUSES)[number];

export const STAGE_TYPES = ["round_robin", "single_elimination", "double_elimination"] as const;

export type StageType = (typeof STAGE_TYPES)[number];

export const FORMAT_PRESETS = [
  "single_elimination",
  "double_elimination",
  "round_robin",
  "round_robin_balanced",
  "round_robin_to_single",
  "round_robin_to_double",
  "group_to_single",
  "group_to_double",
  "custom",
] as const;

export type FormatPreset = (typeof FORMAT_PRESETS)[number];

export type SeedingMethod = "standings" | "snake" | "manual";

export type AdvancementMode = "overall" | "per_group";

export type StageConfig = {
  groupCount: number;
  bestOf: number;
  pointsWin: number;
  pointsLoss: number;
  advancement?: {
    mode: AdvancementMode;
    topN: number;
    finalStageSize?: number;
  };
  seedingMethod?: SeedingMethod;
  thirdPlace?: boolean;
  finalBestOf?: number;
  grandFinalReset?: boolean;
  /** When true, use balanced group distribution (maxTeamsPerGroup) instead of fixed groupCount. */
  balanced?: boolean;
  /** Max teams per group for balanced format. Default: 8. */
  maxTeamsPerGroup?: number;
};

export type TournamentStagePlan = {
  order: number;
  type: StageType;
  name: string;
  status: StageStatus;
  source: "tournament" | "previous_stage";
  config: StageConfig;
};

export type TournamentParticipantInput = {
  id: string;
  displayName: string;
  sourcePlayerId?: string;
  sourceTeamName?: string;
  seed?: number;
  group?: string;
};

export type TournamentStartReadiness = {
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

export type StagePreviewMatch = {
  key: string;
  group?: string;
  section?: "winner" | "loser" | "grand_final" | "round_robin" | "third_place";
  isGrandFinalReset?: boolean;
  round: number;
  matchNumber: number;
  participantAId?: string;
  participantBId?: string;
  status: "scheduled" | "bye" | "conditional";
  winnerParticipantId?: string;
  nextMatchKey?: string;
  nextSlot?: "A" | "B";
  loserNextMatchKey?: string;
  loserNextSlot?: "A" | "B";
};

export type StagePreview = {
  matches: StagePreviewMatch[];
  participantCount: number;
  requiredMinimum: number;
  bracketSize?: number;
  byeCount: number;
  groups: Array<{ name: string; participantIds: string[] }>;
};

export type TournamentTeamRosterPlayer = {
  id: string;
  identityKey?: string;
  isValid: boolean;
  status: string;
  teamName?: string;
  registeredTeamName?: string;
};

export type TournamentTeamReadiness = {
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
  staleAssignmentCount: number;
  rosterMemberTotal: number;
  completeRosterMemberCount: number;
  incompleteRosterMemberCount: number;
  invalidMemberCount: number;
  remainderParticipantCount: number;
  missingMemberSlots: number;
  duplicateAssignmentCount: number;
  duplicateIdentityCount: number;
  rosterFingerprint: string;
};

export type RoomTournamentEntrant = {
  id: string;
  canonicalId: string;
  name: string;
  nickname: string;
  mainRole?: string;
  secondaryRole?: string;
  rank?: string;
  status?: string;
  isValid: boolean;
  createdAt?: number;
  teamName?: string;
  registeredTeamName?: string;
  registered: true;
  valid: boolean;
  eligible: boolean;
  selected: boolean;
  reserve: boolean;
  unresolved: boolean;
  duplicate: boolean;
  exclusionReason?: string;
};

export type TeamParticipantProjectionInput = {
  id: string;
  sourceTeamName?: string;
  displayName: string;
  status: string;
  seed?: number;
  rosterPlayerIds?: string[];
  rosterRoleAssignments?: Array<{
    playerId: string;
    assignedRole: string;
    fallbackUsed: boolean;
  }>;
};

export type TeamParticipantProjectionRow = TeamParticipantProjectionInput & {
  rosterPlayerIds: string[];
  rosterCount: number;
  readiness: "complete" | "incomplete";
};

export type RoundRobinStanding = {
  participantId: string;
  played: number;
  wins: number;
  losses: number;
  points: number;
  gameWins: number;
  gameLosses: number;
  scoreDiff: number;
  /** Sum of per-match Kill Diff; a match without Kill Diff counts as 0. */
  killDiff: number;
  rank: number;
};

export type TournamentEvent =
  | "open_registration"
  | "close_registration"
  | "mark_ready"
  | "start"
  | "complete"
  | "archive"
  | "restore";

// ---------------------------------------------------------------------------
// Per-match scheduling policy (pure).
//
// The canonical tournamentMatches.scheduledAt stores an optional ms epoch.
// Editing reuse is purely declarative here so the server mutation and any
// future consumer agree on one verdict, and so the rule table is testable:
//   A. unscheduled unfinished match  → may be scheduled
//   B. scheduled unfinished match    → may be rescheduled
//   C. scheduled unfinished match    → may be cleared (explicit null)
//   D. finished match                → schedule is historical; no edit
//   E. past timestamp (unfinished)   → allowed but requires confirmation
//   F. future timestamp              → allowed, no confirmation
//   G. no current schedule + clear   → noop (never stores undefined/0 as a value)
//   H. unknown/bye lifecycle         → denied (valid at match existence time)
// Results never touch the schedule; continuing a match resolves participants
// but leaves scheduledAt alone.
// ---------------------------------------------------------------------------

export type MatchScheduleVerdict =
  | { ok: true; action: "set" | "clear" | "noop"; requiresPastConfirmation: boolean }
  | { ok: false; reason: string };
