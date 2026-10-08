import { v } from "convex/values";

export const teamNameRegenerationArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
};

export const repairParticipantIdentitiesArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  dryRun: v.boolean(),
};
