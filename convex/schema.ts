import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  players: defineTable({
    name: v.string(),
    nickname: v.string(),
    mainRole: v.string(),
    // Empty string sentinel = no secondary role. Keeps the field non-optional
    // so admin filtering/searching never hits undefined.
    secondaryRole: v.string(),
    rank: v.string(),
    status: v.string(),
    isValid: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_nickname", ["nickname"])
    .index("by_status", ["status"])
    .index("by_isValid", ["isValid"]),

  mabarSettings: defineTable({
    registrationStatus: v.string(),
    maxPlayers: v.number(),
    registrationDeadline: v.string(),
    matchTime: v.string(),
    closedMessage: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
  }),
});
