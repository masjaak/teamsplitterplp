import { v } from "convex/values";

export const previewAdvancementArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  stageId: v.id("tournamentStages"),
  expectedRevision: v.number(),
};

export const confirmAdvancementArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  stageId: v.id("tournamentStages"),
  expectedRevision: v.number(),
  manualQualifierIds: v.optional(v.array(v.id("tournamentParticipants"))),
  manualSeedOrder: v.optional(v.array(v.id("tournamentParticipants"))),
};

export const publishStageArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  stageId: v.id("tournamentStages"),
  expectedRevision: v.number(),
};
