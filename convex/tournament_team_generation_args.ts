import { v } from "convex/values";

export const generateTeamsArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  regenerate: v.optional(v.boolean()),
  expectedRevision: v.optional(v.number()),
  previewFingerprint: v.optional(v.string()),
  teamAssignments: v.optional(
    v.array(
      v.object({
        teamIndex: v.number(),
        playerIds: v.array(v.id("players")),
      }),
    ),
  ),
};

export const previewTeamGenerationArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  regenerate: v.optional(v.boolean()),
  teamAssignments: v.optional(
    v.array(
      v.object({
        teamIndex: v.number(),
        playerIds: v.array(v.id("players")),
      }),
    ),
  ),
};

export const lockTournamentRosterArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  expectedRevision: v.number(),
};
