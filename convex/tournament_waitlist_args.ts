import { v } from "convex/values";

export const promoteWaitlistEntryArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  playerId: v.id("players"),
  expectedRevision: v.number(),
  reason: v.optional(v.string()),
};
