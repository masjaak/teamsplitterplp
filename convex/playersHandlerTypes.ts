import type { Id } from "./_generated/dataModel";

export type ManualPlayerInput = {
  displayName: string;
  nickname: string;
  mlbbId?: string;
  rank?: string;
  rankStars?: number;
  mainRole?: string;
  secondaryRole?: string;
};

export type AddManualPlayerToRoomArgs = {
  adminToken: string;
  roomId: Id<"rooms">;
  source: "profile" | "member_database" | "admin_manual";
  profileId?: Id<"profiles">;
  memberRowId?: Id<"memberDatabaseRows">;
  manual?: ManualPlayerInput;
  status?: "Ready" | "Tentative" | "Cadangan";
  roleOverride?: string;
  note?: string;
  allowQuotaOverride?: boolean;
};

export type AdminSearchManualRoomPlayerCandidatesArgs = {
  adminToken: string;
  search?: string;
  limit?: number;
};

export type PlayerSubmissionFields = {
  name: string;
  nickname: string;
  mainRole: string;
  secondaryRole: string;
  rank: string;
  rankStars?: number;
  status: string;
  mood?: string;
};

export type SubmitPlayerArgs = PlayerSubmissionFields & { roomCode?: string };
export type SubmitPlayerToRoomArgs = PlayerSubmissionFields & { roomCode: string };

export type UpdatePlayerArgs = {
  adminToken: string;
  id: Id<"players">;
  patch: {
    name?: string;
    nickname?: string;
    mainRole?: string;
    secondaryRole?: string;
    rank?: string;
    status?: string;
    isValid?: boolean;
    mood?: string;
  };
};

export type DeletePlayerArgs = { adminToken: string; id: Id<"players"> };

export type PromotePlayerToTeamArgs = {
  adminToken: string;
  roomCode: string;
  playerId: Id<"players">;
  teamName: string;
  assignedRole?: string;
};

export type MarkPlayerValidArgs = {
  adminToken: string;
  id: Id<"players">;
  isValid: boolean;
};

export type SubstitutePlayerArgs = {
  adminToken: string;
  outgoingPlayerId: Id<"players">;
  incomingPlayerId: Id<"players">;
  outgoingStatus: string;
};

export type AssignTeamsToPlayersArgs = {
  adminToken: string;
  roomCode: string;
  assignments: Array<{
    playerId: Id<"players">;
    teamName: string;
    assignedRole?: string;
  }>;
};

export type ClearTeamAssignmentsForRoomArgs = { adminToken: string; roomCode: string };

export type MovePlayerToTeamArgs = {
  adminToken: string;
  playerId: Id<"players">;
  targetTeamName: string;
  assignedRole?: string;
};

export type AssignRoomPlayerToTeamSlotArgs = {
  adminToken: string;
  roomId: Id<"rooms">;
  playerId: Id<"players">;
  teamName: string;
  assignedRole: string;
  knownTeamNames?: string[];
};

export type MoveRoomPlayerToReserveArgs = {
  adminToken: string;
  roomId: Id<"rooms">;
  playerId: Id<"players">;
};

export type TeamMember = {
  name: string;
  nickname: string;
  mainRole: string;
  secondaryRole?: string;
  rank: string;
  rankStars?: number;
};

export type SubmitTeamToRoomArgs = {
  roomCode: string;
  teamName: string;
  mains: Array<TeamMember & { isCaptain: boolean }>;
  reserves: TeamMember[];
};

export type RemoveTeamFromRoomArgs = {
  adminToken: string;
  roomCode: string;
  teamName: string;
  actorLabel?: string;
};

export type RenameRegisteredTeamArgs = {
  adminToken: string;
  roomCode: string;
  fromName: string;
  toName: string;
  actorLabel?: string;
};
