import { v } from "convex/values";

export const getPublicArgs = { tournamentId: v.id("tournaments") };

export const getPublishedBracketArgs = {
  tournamentId: v.id("tournaments"),
  stageId: v.id("tournamentStages"),
};

export const getPublishedBracketForRoomArgs = { roomCode: v.string() };

export const listTournamentBracketsForRoomArgs = {
  adminToken: v.string(),
  roomId: v.id("rooms"),
};
