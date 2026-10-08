import { v } from "convex/values";

export const createArgs = {
  adminToken: v.string(),
  roomId: v.id("rooms"),
  name: v.string(),
  participantMode: v.string(),
  teamSize: v.number(),
  formatPreset: v.string(),
};

export const syncParticipantsArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  entries: v.array(
    v.object({
      sourcePlayerId: v.optional(v.id("players")),
      sourceTeamName: v.optional(v.string()),
      tournamentParticipantId: v.optional(v.id("tournamentParticipants")),
      status: v.string(),
    }),
  ),
};
