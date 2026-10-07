import type { TeamRosterMember } from "../model/types";

export type TournamentParticipantRow = {
  key: string;
  name: string;
  nickname: string;
  primaryRole: string;
  secondaryRole: string;
  rank: string;
  registrationStatus: string;
  eligible: boolean;
  sourcePlayerId?: string;
  sourceTeamName?: string;
  memberCount?: number;
  readiness?: "complete" | "incomplete";
  logoSrc?: string;
  seed?: number;
  roster: TeamRosterMember[];
};
