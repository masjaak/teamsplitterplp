import { ConvexError } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import type {
  AdminRoomCodeArgs,
  AdminTokenArgs,
  ClearRoomWinnerPhotoArgs,
  SetRoomOgImageArgs,
  SetRoomWinnerPhotoArgs,
} from "./roomHandlerTypes";

export const generateRoomOgUploadUrlHandler = async (
  ctx: MutationCtx,
  { adminToken }: AdminTokenArgs,
) => {
  await requireAdminCapability(ctx, adminToken, "tournament_management");
  return await ctx.storage.generateUploadUrl();
};

export const setRoomOgImageHandler = async (
  ctx: MutationCtx,
  { adminToken, roomCode, storageId }: SetRoomOgImageArgs,
) => {
  await requireAdminCapability(ctx, adminToken, "tournament_management");
  const room = await ctx.db
    .query("rooms")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode.trim()))
    .unique();
  if (!room) throw new ConvexError("Room mabar tidak ditemukan.");

  if (room.ogImageStorageId) {
    try {
      await ctx.storage.delete(room.ogImageStorageId);
    } catch {
      // A stale storage ID should not block replacing the room image.
    }
  }
  await ctx.db.patch(room._id, { ogImageStorageId: storageId, updatedAt: Date.now() });
  return null;
};

export const clearRoomOgImageHandler = async (
  ctx: MutationCtx,
  { adminToken, roomCode }: AdminRoomCodeArgs,
) => {
  await requireAdminCapability(ctx, adminToken, "tournament_management");
  const room = await ctx.db
    .query("rooms")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode.trim()))
    .unique();
  if (!room) throw new ConvexError("Room mabar tidak ditemukan.");
  if (!room.ogImageStorageId) return null;
  try {
    await ctx.storage.delete(room.ogImageStorageId);
  } catch {
    // Clearing the row reference is the important half.
  }
  await ctx.db.patch(room._id, { ogImageStorageId: undefined, updatedAt: Date.now() });
  return null;
};

export const setRoomWinnerPhotoHandler = async (
  ctx: MutationCtx,
  { adminToken, roomCode, slot, storageId }: SetRoomWinnerPhotoArgs,
) => {
  await requireAdminCapability(ctx, adminToken, "tournament_management");
  const room = await ctx.db
    .query("rooms")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode.trim()))
    .unique();
  if (!room) throw new ConvexError("Room mabar tidak ditemukan.");
  const previous =
    slot === "portrait" ? room.winnerPhotoPortraitStorageId : room.winnerPhotoLandscapeStorageId;
  if (previous) {
    try {
      await ctx.storage.delete(previous);
    } catch {
      // Best-effort cleanup.
    }
  }
  await ctx.db.patch(
    room._id,
    slot === "portrait"
      ? { winnerPhotoPortraitStorageId: storageId, updatedAt: Date.now() }
      : { winnerPhotoLandscapeStorageId: storageId, updatedAt: Date.now() },
  );
  return null;
};

export const clearRoomWinnerPhotoHandler = async (
  ctx: MutationCtx,
  { adminToken, roomCode, slot }: ClearRoomWinnerPhotoArgs,
) => {
  await requireAdminCapability(ctx, adminToken, "tournament_management");
  const room = await ctx.db
    .query("rooms")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", roomCode.trim()))
    .unique();
  if (!room) throw new ConvexError("Room mabar tidak ditemukan.");
  const previous =
    slot === "portrait" ? room.winnerPhotoPortraitStorageId : room.winnerPhotoLandscapeStorageId;
  if (!previous) return null;
  try {
    await ctx.storage.delete(previous);
  } catch {
    // Best-effort cleanup.
  }
  await ctx.db.patch(
    room._id,
    slot === "portrait"
      ? { winnerPhotoPortraitStorageId: undefined, updatedAt: Date.now() }
      : { winnerPhotoLandscapeStorageId: undefined, updatedAt: Date.now() },
  );
  return null;
};
