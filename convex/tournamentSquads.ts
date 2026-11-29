// Captain-led squad registration for squad_v1 tournaments (see tournament_squad_rules.ts).
import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  disputeSquadRosterHandler,
  generateSquadLogoUploadUrlHandler,
  getMySquadHandler,
  listSquadsAdminHandler,
  reviewSquadHandler,
  submitSquadHandler,
  withdrawSquadHandler,
} from "./tournament_squad_handlers";

export const generateLogoUploadUrl = mutation({
  args: {},
  handler: generateSquadLogoUploadUrlHandler,
});

export const submit = mutation({
  args: {
    tournamentId: v.id("tournaments"),
    squadId: v.optional(v.id("tournamentSquads")),
    name: v.string(),
    logoStorageId: v.id("_storage"),
    playerProfileIds: v.array(v.id("profiles")),
    substituteProfileIds: v.array(v.id("profiles")),
    consentConfirmed: v.boolean(),
  },
  handler: submitSquadHandler,
});

export const withdraw = mutation({
  args: { squadId: v.id("tournamentSquads") },
  handler: withdrawSquadHandler,
});

export const disputeRoster = mutation({
  args: { squadId: v.id("tournamentSquads") },
  handler: disputeSquadRosterHandler,
});

export const getMine = query({
  args: { tournamentId: v.id("tournaments") },
  handler: getMySquadHandler,
});

export const listAdmin = query({
  args: { adminToken: v.string(), tournamentId: v.id("tournaments") },
  handler: listSquadsAdminHandler,
});

export const review = mutation({
  args: {
    adminToken: v.string(),
    squadId: v.id("tournamentSquads"),
    decision: v.union(v.literal("approve"), v.literal("reject")),
    reason: v.optional(v.string()),
  },
  handler: reviewSquadHandler,
});
