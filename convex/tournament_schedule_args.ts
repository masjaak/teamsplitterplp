import { v } from "convex/values";

export const schedulePlanConfigValidator = v.object({
  startDate: v.string(),
  timezone: v.union(v.literal("WIB"), v.literal("WITA"), v.literal("WIT")),
  dailyStart: v.string(),
  dailyEnd: v.string(),
  slotIntervalMinutes: v.number(),
  bo1Minutes: v.number(),
  bo3Minutes: v.number(),
  bo5Minutes: v.number(),
  parallelCapacity: v.number(),
  restBufferMinutes: v.number(),
  allowedWeekdays: v.optional(v.array(v.number())),
  replaceMatchIds: v.optional(v.array(v.string())),
  roundsOnSeparateDays: v.optional(v.boolean()),
});

export const previewScheduleArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  stageId: v.id("tournamentStages"),
  expectedRevision: v.number(),
  config: schedulePlanConfigValidator,
};

export const applyScheduleArgs = {
  ...previewScheduleArgs,
  fingerprint: v.string(),
  confirm: v.boolean(),
};
