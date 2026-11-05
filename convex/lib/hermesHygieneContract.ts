import { v } from "convex/values";

export const hygieneCaseValidator = v.object({
  normalizedPhone: v.string(),
  state: v.string(),
  updatedAt: v.number(),
  canonicalMemberId: v.optional(v.string()),
  canonicalMemberStatus: v.optional(v.string()),
  canonicalComplete: v.optional(v.boolean()),
  participantJid: v.optional(v.string()),
  actionableFields: v.optional(v.array(v.string())),
  reasonCode: v.optional(v.string()),
  soundingAt: v.optional(v.number()),
  soundingMessageId: v.optional(v.string()),
  soundingSource: v.optional(v.string()),
  firstGraceExpiresAt: v.optional(v.number()),
  ngobrolRemovalRequestedAt: v.optional(v.number()),
  ngobrolRemovedAt: v.optional(v.number()),
  communityGraceExpiresAt: v.optional(v.number()),
  followupDetectedAt: v.optional(v.number()),
  followupSource: v.optional(v.string()),
  followupMessageId: v.optional(v.string()),
  holdReason: v.optional(v.string()),
  manualHold: v.optional(v.boolean()),
  communityRemovalRequestedAt: v.optional(v.number()),
  communityRemovedAt: v.optional(v.number()),
  lastFreshCheckAt: v.optional(v.number()),
});

export const HYGIENE_STATES = new Set([
  "KEEP", "ACTION_REQUIRED", "SOUNDED", "SOUNDING_DELIVERY_UNKNOWN",
  "NGOBROL_READY_TO_REMOVE", "NGOBROL_REMOVED", "COMMUNITY_GRACE",
  "FOLLOWUP_HOLD", "COMMUNITY_READY_TO_REMOVE", "COMMUNITY_REMOVED",
  "RESOLVED", "HELD", "PARTIAL_FAILURE",
]);
