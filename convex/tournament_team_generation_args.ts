import { v } from "convex/values";

export const generateTeamsArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  regenerate: v.optional(v.boolean()),
};
