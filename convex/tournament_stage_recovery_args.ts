import { v } from "convex/values";

export const healthCheckArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
};

export const repairStageArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  stageId: v.id("tournamentStages"),
  dryRun: v.boolean(),
};
