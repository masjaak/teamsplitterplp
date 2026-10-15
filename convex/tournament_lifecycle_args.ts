import { v } from "convex/values";

export const TOURNAMENT_EVENTS = [
  "open_registration",
  "close_registration",
  "mark_ready",
  "start",
  "complete",
  "archive",
  "restore",
] as const;

export const transitionArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  event: v.string(),
  confirmEarlyStart: v.optional(v.boolean()),
};
export const startStageArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  stageId: v.id("tournamentStages"),
};
