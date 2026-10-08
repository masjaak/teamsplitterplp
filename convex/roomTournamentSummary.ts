import { v } from "convex/values";
import { query } from "./_generated/server";
import { projectRoomTournamentSummary } from "./tournament_room_summary";

export const getForRoom = query({
  args: { roomId: v.id("rooms") },
  handler: async (ctx, { roomId }) => {
    const room = await ctx.db.get(roomId);
    return room ? projectRoomTournamentSummary(ctx, room) : null;
  },
});
