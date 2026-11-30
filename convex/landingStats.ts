import { isListedRoom } from "./roomShared";
import { query } from "./_generated/server";
import { isActiveRoomStatus } from "./roomStatus";

const MAX_SIGNED_USERS = 2000;

export const getLandingStats = query({
  args: {},
  handler: async (ctx) => {
    const signedUsers = await ctx.db
      .query("signedUsers")
      .withIndex("by_createdAt")
      .take(MAX_SIGNED_USERS);
    const activeSnapshot = await ctx.db
      .query("distributionSnapshots")
      .withIndex("by_status", (q) => q.eq("status", "active"))
      .order("desc")
      .first();

    const rooms = await ctx.db.query("rooms").withIndex("by_createdAt").order("desc").take(100);
    const activeRooms = rooms.filter(
      (room) => isActiveRoomStatus(room.status) && isListedRoom(room),
    );

    return {
      signedInMembersCount: signedUsers.length,
      uniqueCitiesCount: activeSnapshot?.totalCities ?? 0,
      activeRoomCount: activeRooms.length,
      activeRoomLabel: activeRooms[0]?.title ?? null,
      seasonCount: rooms.length,
      updatedAt: Date.now(),
      signedInMembersCapped: signedUsers.length >= MAX_SIGNED_USERS,
      distributionSnapshotAt: activeSnapshot?.uploadedAt ?? null,
    };
  },
});
