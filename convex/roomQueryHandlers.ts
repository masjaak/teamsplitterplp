import type { Id } from "./_generated/dataModel";
import type { QueryCtx } from "./_generated/server";
import { requireVerifiedMemberWhenAuthenticated } from "./authz";
import { effectiveTeamJoinEnabled } from "./roomJoinPolicy";
import { squadCounts } from "./tournament_list_counts";
import { isListedRoom, pickLatestActiveRoom, sortRoomsByCreatedAtDesc } from "./roomShared";

export { pickLatestActiveRoom, sortRoomsByCreatedAtDesc } from "./roomShared";

export const listRoomsHandler = async (ctx: QueryCtx) => {
  const rows = await ctx.db.query("rooms").collect();
  const sorted = sortRoomsByCreatedAtDesc(rows);
  // Resolve storage URLs in parallel so admin sees uploads after the mutation lands.
  return await Promise.all(
    sorted.map(async (row) => ({
      ...row,
      teamJoinEnabledEffective: effectiveTeamJoinEnabled(row),
      ogImageUrl: row.ogImageStorageId ? await ctx.storage.getUrl(row.ogImageStorageId) : null,
    })),
  );
};

export const listRoomsWithCountsHandler = async (ctx: QueryCtx) => {
  const rows = await ctx.db.query("rooms").collect();
  const sorted = sortRoomsByCreatedAtDesc(rows);
  const validPlayers = await ctx.db
    .query("players")
    .withIndex("by_isValid", (q) => q.eq("isValid", true))
    .collect();
  const countsByRoomId = new Map<string, number>();
  const countsByRoomCode = new Map<string, number>();

  for (const player of validPlayers) {
    const roomId = (player as { roomId?: string }).roomId;
    const roomCode = (player as { roomCode?: string }).roomCode;
    if (roomId) {
      countsByRoomId.set(roomId, (countsByRoomId.get(roomId) ?? 0) + 1);
    } else if (roomCode) {
      countsByRoomCode.set(roomCode, (countsByRoomCode.get(roomCode) ?? 0) + 1);
    }
  }

  return await Promise.all(
    sorted.map(async (row) => ({
      ...row,
      teamJoinEnabledEffective: effectiveTeamJoinEnabled(row),
      validPlayerCount: countsByRoomId.get(row._id) ?? countsByRoomCode.get(row.roomCode) ?? 0,
      ...(await roomSquadCounts(ctx, row._id)),
      ogImageUrl: row.ogImageStorageId ? await ctx.storage.getUrl(row.ogImageStorageId) : null,
    })),
  );
};

export const getActiveRoomsHandler = async (ctx: QueryCtx) => {
  const rows = await ctx.db
    .query("rooms")
    .withIndex("by_status", (q) => q.eq("status", "Open"))
    .collect();

  const sorted = sortRoomsByCreatedAtDesc(rows.filter(isListedRoom));
  return await Promise.all(
    sorted.map(async (row) => ({
      ...row,
      teamJoinEnabledEffective: effectiveTeamJoinEnabled(row),
      ogImageUrl: row.ogImageStorageId ? await ctx.storage.getUrl(row.ogImageStorageId) : null,
    })),
  );
};

export const getLatestActiveRoomHandler = async (ctx: QueryCtx) => {
  const rows = await ctx.db.query("rooms").collect();
  const row = pickLatestActiveRoom(rows);
  if (!row) return null;
  const ogImageUrl = row.ogImageStorageId ? await ctx.storage.getUrl(row.ogImageStorageId) : null;
  return { ...row, teamJoinEnabledEffective: effectiveTeamJoinEnabled(row), ogImageUrl };
};

export const getRoomByCodeHandler = async (ctx: QueryCtx, { roomCode }: { roomCode: string }) => {
  await requireVerifiedMemberWhenAuthenticated(ctx);
  const normalizedCode = roomCode.trim();

  const row = await ctx.db
    .query("rooms")
    .withIndex("by_roomCode", (q) => q.eq("roomCode", normalizedCode))
    .unique();

  if (!row) return null;
  const ogImageUrl = row.ogImageStorageId ? await ctx.storage.getUrl(row.ogImageStorageId) : null;
  const winnerPhotoLandscapeUrl = row.winnerPhotoLandscapeStorageId
    ? await ctx.storage.getUrl(row.winnerPhotoLandscapeStorageId)
    : null;
  const winnerPhotoPortraitUrl = row.winnerPhotoPortraitStorageId
    ? await ctx.storage.getUrl(row.winnerPhotoPortraitStorageId)
    : null;
  return {
    ...row,
    teamJoinEnabledEffective: effectiveTeamJoinEnabled(row),
    ogImageUrl,
    winnerPhotoLandscapeUrl,
    winnerPhotoPortraitUrl,
  };
};

async function roomSquadCounts(ctx: QueryCtx, roomId: Id<"rooms">) {
  const tournament = await ctx.db
    .query("tournaments")
    .withIndex("by_roomId", (q) => q.eq("roomId", roomId))
    .first();
  return tournament ? squadCounts(ctx, tournament) : {};
}
