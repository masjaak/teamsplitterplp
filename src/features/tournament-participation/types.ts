import type {
  TournamentMatchProjection,
  TournamentParticipantProjection,
} from "@/lib/tournament-bridge";

export type RoomTournamentSummary = {
  tournamentId?: string;
  tournamentName: string;
  tournamentStatus: string;
  participantMode: "individual" | "team";
  registrationPolicy?: "solo_v2" | "squad_v1";
  registrationStatus: "open" | "closed";
  registrationDeadline: string | null;
  teamGenerationExpectation: "after_registration_closes" | "not_required";
};

export type TournamentParticipationView = {
  isLoggedIn: boolean;
  memberProfile: {
    whatsappName: string;
    ingameNickname: string;
    mainRole: string;
    currentRank: string;
  } | null;
  participant: { isValid: boolean } | null;
  preferredTeammates: MemberPickerOption[];
  assignedTeam: string | null;
  team: TournamentTeamAssignmentView | null;
  legacyRoomTeamLocked?: boolean;
  tournamentId?: string;
  tournamentMode: "individual" | "team" | null;
  participationMode: "solo" | "party" | null;
  status:
    "guest" | "missing_profile" | "not_joined" | "joined" | "waitlisted" | "assigned" | "cancelled";
  registrationPolicy?: "solo_v2" | "squad_v1";
  /** What the profile still lacks for solo registration; null/undefined = nothing. */
  registrationBlocker?: string | null;
  registrationState?: "none" | "main" | "waitlist" | "cancelled";
  queueOrder?: number;
  rosterStatus?: "pending" | "review" | "locked";
  canEdit: boolean;
  canLeave: boolean;
  /** Effective server-owned setting; undefined => fail-closed (solo only). */
  teamJoinEnabled?: boolean;
};

export type TournamentTeamIdentityView = {
  key: string;
  name: string;
  code: string;
  accent: string;
  logoSrc: string;
};

export type TournamentTeamAssignmentView = {
  tournamentId: string;
  roomId: string;
  teamId: string;
  teamName: string;
  catalogIdentity?: TournamentTeamIdentityView;
  rosterCount: number;
  teamSize: number;
  rosterReady: boolean;
  roster: Array<{
    displayName: string;
    isCurrentMember: boolean;
    isCaptain?: boolean;
    assignedRole?: string | null;
    fallbackUsed?: boolean;
  }>;
};

export type MemberPickerOption = {
  _id: string;
  ingameNickname: string;
  avatar: string | null;
  mainRole: string;
  currentRank: string;
  joinedThisTournament?: boolean;
};

export type MemberTournamentBracket = {
  state: "published";
  room?: { timezoneLabel?: string };
  activeRevision?: number;
  tournament: {
    _id: string;
    name: string;
    status: string;
    participantMode: "individual" | "team";
    activeStageId?: string;
  };
  stages: Array<{
    _id: string;
    order: number;
    type: string;
    name: string;
    status: string;
  }>;
  participants: TournamentParticipantProjection[];
  matches: TournamentMatchProjection[];
  standings?: Array<{
    stageId: string;
    participantId: string;
    displayName: string;
    group?: string | null;
    rank: number;
    played: number;
    wins: number;
    losses: number;
    points: number;
    scoreDiff: number;
  }>;
};

export const guestTournamentParticipation: TournamentParticipationView = {
  isLoggedIn: false,
  memberProfile: null,
  participant: null,
  preferredTeammates: [],
  assignedTeam: null,
  team: null,
  legacyRoomTeamLocked: false,
  tournamentMode: null,
  participationMode: null,
  status: "guest",
  canEdit: false,
  canLeave: false,
  teamJoinEnabled: false,
};
