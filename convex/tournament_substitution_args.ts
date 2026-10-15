import { v } from "convex/values";
export const substitutionArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  participantId: v.id("tournamentParticipants"),
  outgoingPlayerId: v.id("players"),
  replacementPlayerId: v.id("players"),
  expectedRevision: v.number(),
  reason: v.optional(v.string()),
};
export const applySubstitutionArgs = {
  ...substitutionArgs,
  fingerprint: v.string(),
  confirm: v.boolean(),
};
