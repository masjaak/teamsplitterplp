import { v } from "convex/values";

export const saveFormatArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  formatPreset: v.string(),
  groupCount: v.number(),
  topN: v.number(),
  advancementMode: v.optional(v.string()),
  bestOf: v.number(),
  // Elimination stages after a group/round-robin stage; defaults to bestOf.
  playoffBestOf: v.optional(v.number()),
  seedingMethod: v.optional(v.string()),
  thirdPlace: v.optional(v.boolean()),
  finalBestOf: v.optional(v.number()),
  finalStageSize: v.optional(v.number()),
  maxTeamsPerGroup: v.optional(v.number()),
  customStages: v.optional(
    v.array(
      v.object({
        type: v.string(),
        groupCount: v.number(),
        topN: v.optional(v.number()),
        advancementMode: v.optional(v.string()),
        bestOf: v.number(),
        finalStageSize: v.optional(v.number()),
      }),
    ),
  ),
  confirmScheduleLoss: v.optional(v.boolean()),
};

export const previewStageArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  stageId: v.id("tournamentStages"),
  expectedRevision: v.number(),
};

export const updateGroupAssignmentsArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  stageId: v.id("tournamentStages"),
  expectedRevision: v.number(),
  assignments: v.array(
    v.object({
      participantId: v.id("tournamentParticipants"),
      group: v.string(),
    }),
  ),
  confirmScheduleLoss: v.optional(v.boolean()),
};

export const applyStageArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  stageId: v.id("tournamentStages"),
  expectedRevision: v.number(),
  previewToken: v.string(),
};
