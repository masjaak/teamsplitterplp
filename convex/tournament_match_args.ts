import { v } from "convex/values";

export const updateMatchResultArgs = {
  adminToken: v.string(),
  matchId: v.id("tournamentMatches"),
  scoreA: v.number(),
  scoreB: v.number(),
  confirmEarlyStart: v.optional(v.boolean()),
};
export const setTournamentMatchScheduleArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  matchId: v.id("tournamentMatches"),
  scheduledAt: v.union(v.number(), v.null()),
  confirmPast: v.optional(v.boolean()),
};
export const correctMatchResultArgs = {
  adminToken: v.string(),
  matchId: v.id("tournamentMatches"),
  scoreA: v.number(),
  scoreB: v.number(),
  reason: v.string(),
};
