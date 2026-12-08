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
export const saveKillRecapArgs = {
  adminToken: v.string(),
  stageId: v.id("tournamentStages"),
  group: v.string(),
  rows: v.array(
    v.object({
      participantId: v.id("tournamentParticipants"),
      killsFor: v.number(),
      killsAgainst: v.number(),
    }),
  ),
  expectedRevision: v.number(),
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
