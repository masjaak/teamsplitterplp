import { ConvexError } from "convex/values";
import type { MutationCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import type { AdminRoomArgs } from "./roomHandlerTypes";

/** Refuse hard-delete when a room has submitted players or bracket data. */
export const deleteRoomHandler = async (ctx: MutationCtx, { adminToken, id }: AdminRoomArgs) => {
  await requireAdminCapability(ctx, adminToken, "tournament_management");
  const room = await ctx.db.get(id);
  if (!room) throw new ConvexError("Room tidak ditemukan.");

  const playerSample = await ctx.db
    .query("players")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", room.roomCode))
    .first();
  if (playerSample) {
    throw new ConvexError(
      "Room ini sudah punya player. Gunakan Archive Room agar data tidak hilang.",
    );
  }

  const bracketSample = await ctx.db
    .query("brackets")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", room.roomCode))
    .first();
  if (bracketSample) {
    throw new ConvexError(
      "Room ini sudah punya bracket. Gunakan Archive Room agar data tidak hilang.",
    );
  }

  await ctx.db.delete(id);
  return null;
};

/** Delete a room and the room-scoped rows covered by the existing cascade policy. */
export const deleteRoomWithCascadeHandler = async (
  ctx: MutationCtx,
  { adminToken, id }: AdminRoomArgs,
) => {
  await requireAdminCapability(ctx, adminToken, "tournament_management");
  const room = await ctx.db.get(id);
  if (!room) throw new ConvexError("Room tidak ditemukan.");
  if (!room.isTestEvent) {
    throw new ConvexError(
      "Hapus permanen hanya untuk event uji. Gunakan Trash untuk room komunitas.",
    );
  }
  if (!room.deletedAt)
    throw new ConvexError("Pindahkan event uji ke Trash sebelum dihapus permanen.");
  const linked = await ctx.db
    .query("tournaments")
    .withIndex("by_roomId", (q) => q.eq("roomId", id))
    .first();
  if (linked)
    throw new ConvexError("Hapus tournament event uji ini dulu agar tidak ada data yatim.");

  let auditLogsDeleted = 0;
  let bracketMatchesDeleted = 0;
  let bracketsDeleted = 0;
  let playersDeleted = 0;

  const logs = await ctx.db
    .query("auditLogs")
    .withIndex("by_roomId_createdAt", (q) => q.eq("roomId", id))
    .collect();
  for (const row of logs) {
    await ctx.db.delete(row._id);
    auditLogsDeleted++;
  }

  const matches = await ctx.db
    .query("bracketMatches")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", room.roomCode))
    .collect();
  for (const row of matches) {
    await ctx.db.delete(row._id);
    bracketMatchesDeleted++;
  }

  const brackets = await ctx.db
    .query("brackets")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", room.roomCode))
    .collect();
  for (const row of brackets) {
    await ctx.db.delete(row._id);
    bracketsDeleted++;
  }

  const players = await ctx.db
    .query("players")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", room.roomCode))
    .collect();
  for (const row of players) {
    await ctx.db.delete(row._id);
    playersDeleted++;
  }

  // Catch legacy rows that have a roomId but no roomCode.
  const playersByRoomId = await ctx.db
    .query("players")
    .withIndex("by_roomId", (q) => q.eq("roomId", id))
    .collect();
  for (const row of playersByRoomId) {
    await ctx.db.delete(row._id);
    playersDeleted++;
  }

  await ctx.db.delete(id);
  return { auditLogsDeleted, bracketMatchesDeleted, bracketsDeleted, playersDeleted };
};
