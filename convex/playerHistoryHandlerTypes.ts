import type { Id } from "./_generated/dataModel";

export type AdminTokenArgs = { adminToken: string };
export type LogCalendarEngagementArgs = { roomId: Id<"rooms">; format: "google" | "ics" };
export type GetPlayerHistoryPageArgs = { cursor?: string; limit?: number; clerkUserId?: string };
export type BackfillTournamentHistoryArgs = {
  adminToken: string;
  dryRun?: boolean;
  roomCode?: string;
};
export type LinkUnmatchedPlayerArgs = {
  adminToken: string;
  historyId: Id<"playerTournamentHistory">;
  profileId: Id<"profiles">;
};
export type IgnoreUnmatchedPlayerArgs = {
  adminToken: string;
  historyId: Id<"playerTournamentHistory">;
};
