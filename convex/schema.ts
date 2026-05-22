import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  // ---------------------------------------------------------------------------
  // Rooms (mabar sessions). Each room is one mabar event with its own form
  // link, players, and settings. Adding rooms is non-destructive: existing
  // players without a roomId continue to validate (roomId is optional).
  // ---------------------------------------------------------------------------
  rooms: defineTable({
    roomCode: v.string(),
    title: v.string(),
    status: v.string(), // "Open" | "Closed" | "Archived"
    matchTime: v.string(),
    registrationDeadline: v.string(),
    maxPlayers: v.number(),
    closedMessage: v.string(),
    createdAt: v.number(),
    updatedAt: v.number(),
    archivedAt: v.optional(v.number()),
  })
    .index("by_roomCode", ["roomCode"])
    .index("by_status", ["status"])
    .index("by_createdAt", ["createdAt"]),

  players: defineTable({
    name: v.string(),
    nickname: v.string(),
    mainRole: v.string(),
    secondaryRole: v.string(),
    rank: v.string(),
    status: v.string(),
    isValid: v.boolean(),
    createdAt: v.number(),
    updatedAt: v.number(),
    // Room linkage. Optional so legacy rows (pre-rooms) still validate.
    roomId: v.optional(v.id("rooms")),
    roomCode: v.optional(v.string()),
  })
    .index("by_nickname", ["nickname"])
    .index("by_status", ["status"])
    .index("by_isValid", ["isValid"])
    .index("by_roomId", ["roomId"])
    .index("by_roomCode", ["roomCode"]),

  // Legacy global settings table. Kept in the schema for backward compat with
  // any rows already in the DB; new code paths read settings from rooms.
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
