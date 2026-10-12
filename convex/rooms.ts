import { v } from "convex/values";
import { internalMutation, mutation, query } from "./_generated/server";
import {
  archiveRoomHandler,
  autoCloseRegistrationsHandler,
  closeRegistrationHandler,
  closeRoomHandler,
  createRoomHandler,
  finishRoomHandler,
  openRegistrationHandler,
  openRoomHandler,
  updateRoomHandler,
} from "./roomLifecycleHandlers";
import { deleteRoomHandler, deleteRoomWithCascadeHandler } from "./roomDeleteHandlers";
import {
  clearRoomOgImageHandler,
  clearRoomWinnerPhotoHandler,
  generateRoomOgUploadUrlHandler,
  setRoomOgImageHandler,
  setRoomWinnerPhotoHandler,
} from "./roomMediaHandlers";
import {
  getActiveRoomsHandler,
  getLatestActiveRoomHandler,
  getRoomByCodeHandler,
  listRoomsHandler,
  listRoomsWithCountsHandler,
} from "./roomQueryHandlers";

export { pickLatestActiveRoom, sortRoomsByCreatedAtDesc } from "./roomShared";

// Public and internal registrations remain here so existing api.rooms.* and
// internal.rooms.* paths, validators, and scheduled callers stay stable.
export const listRooms = query({
  args: {},
  handler: listRoomsHandler,
});

export const listRoomsWithCounts = query({
  args: {},
  handler: listRoomsWithCountsHandler,
});

export const getActiveRooms = query({
  args: {},
  handler: getActiveRoomsHandler,
});

export const getLatestActiveRoom = query({
  args: {},
  handler: getLatestActiveRoomHandler,
});

export const getRoomByCode = query({
  args: {
    roomCode: v.string(),
  },
  handler: getRoomByCodeHandler,
});

export const createRoom = mutation({
  args: {
    adminToken: v.string(),
    title: v.optional(v.string()),
    matchTime: v.optional(v.string()),
    registrationDeadline: v.optional(v.string()),
    maxPlayers: v.optional(v.number()),
    closedMessage: v.optional(v.string()),
    customRoomCode: v.optional(v.string()),
    matchAt: v.optional(v.string()),
    registrationDeadlineAt: v.optional(v.string()),
    registrationStartsAt: v.optional(v.string()),
    timezoneLabel: v.optional(v.string()),
    teamJoinEnabled: v.optional(v.boolean()),
  },
  handler: createRoomHandler,
});

export const updateRoom = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("rooms"),
    patch: v.object({
      title: v.optional(v.string()),
      matchTime: v.optional(v.string()),
      registrationDeadline: v.optional(v.string()),
      maxPlayers: v.optional(v.number()),
      closedMessage: v.optional(v.string()),
      status: v.optional(v.string()),
      matchAt: v.optional(v.string()),
      registrationDeadlineAt: v.optional(v.string()),
      registrationStartsAt: v.optional(v.string()),
      timezoneLabel: v.optional(v.string()),
      teamJoinEnabled: v.optional(v.boolean()),
    }),
  },
  handler: updateRoomHandler,
});

export const openRoom = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("rooms"),
  },
  handler: openRoomHandler,
});

export const closeRoom = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("rooms"),
  },
  handler: closeRoomHandler,
});

export const openRegistration = mutation({
  args: { adminToken: v.string(), id: v.id("rooms") },
  handler: openRegistrationHandler,
});

export const closeRegistration = mutation({
  args: { adminToken: v.string(), id: v.id("rooms") },
  handler: closeRegistrationHandler,
});

export const autoCloseRegistrations = internalMutation({
  args: {},
  handler: autoCloseRegistrationsHandler,
});

export const archiveRoom = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("rooms"),
  },
  handler: archiveRoomHandler,
});

export const finishRoom = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("rooms"),
  },
  handler: finishRoomHandler,
});

export const deleteRoom = mutation({
  args: { adminToken: v.string(), id: v.id("rooms") },
  handler: deleteRoomHandler,
});

/** Destructive room cleanup; retain the existing typed-room UI confirmation contract. */
export const deleteRoomWithCascade = mutation({
  args: { adminToken: v.string(), id: v.id("rooms") },
  handler: deleteRoomWithCascadeHandler,
});

// The upload endpoint is shared by OG and champion images and remains a
// tournament-management capability operation.
export const generateRoomOgUploadUrl = mutation({
  args: { adminToken: v.string() },
  handler: generateRoomOgUploadUrlHandler,
});

export const setRoomOgImage = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.string(),
    storageId: v.id("_storage"),
  },
  handler: setRoomOgImageHandler,
});

export const clearRoomOgImage = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.string(),
  },
  handler: clearRoomOgImageHandler,
});

export const setRoomWinnerPhoto = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.string(),
    slot: v.union(v.literal("landscape"), v.literal("portrait")),
    storageId: v.id("_storage"),
  },
  handler: setRoomWinnerPhotoHandler,
});

export const clearRoomWinnerPhoto = mutation({
  args: {
    adminToken: v.string(),
    roomCode: v.string(),
    slot: v.union(v.literal("landscape"), v.literal("portrait")),
  },
  handler: clearRoomWinnerPhotoHandler,
});
