import { v } from "convex/values";

export const updateMatchResultArgs = {
  adminToken: v.string(),
  matchId: v.id("tournamentMatches"),
  scoreA: v.number(),
  scoreB: v.number(),
  confirmEarlyStart: v.optional(v.boolean()),
  expectedResultRevision: v.optional(v.number()),
};
export const setTournamentMatchScheduleArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  matchId: v.id("tournamentMatches"),
  scheduledAt: v.union(v.number(), v.null()),
  confirmPast: v.optional(v.boolean()),
  expectedScheduleRevision: v.optional(v.number()),
  reason: v.optional(v.string()),
};
export const setTournamentMatchBroadcastArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  matchId: v.id("tournamentMatches"),
  isBroadcast: v.boolean(),
};
export const setMatchKillDiffArgs = {
  adminToken: v.string(),
  matchId: v.id("tournamentMatches"),
  killDiffA: v.union(v.number(), v.null()),
  killDiffB: v.union(v.number(), v.null()),
  expectedResultRevision: v.number(),
  reason: v.optional(v.string()),
};
export const correctMatchResultArgs = {
  adminToken: v.string(),
  matchId: v.id("tournamentMatches"),
  scoreA: v.number(),
  scoreB: v.number(),
  reason: v.string(),
  expectedResultRevision: v.optional(v.number()),
  expectedRevision: v.optional(v.number()),
  previewFingerprint: v.optional(v.string()),
  confirmResetImpact: v.optional(v.boolean()),
};
