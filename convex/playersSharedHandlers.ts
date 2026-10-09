import type { MutationCtx } from "./_generated/server";
import { normalizePlayerName } from "./playersInput";

export async function findDup(ctx: MutationCtx, nickname: string, roomId?: string) {
  const target = normalizePlayerName(nickname);
  const rows = roomId
    ? await ctx.db
        .query("players")
        .withIndex("by_roomId", (query: any) => query.eq("roomId", roomId))
        .collect()
    : await ctx.db.query("players").collect();
  return rows.find((player) => normalizePlayerName(player.nickname) === target);
}
