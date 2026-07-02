import { query } from "./_generated/server";

const MAX_SCAN = 5000;
const UNKNOWN_CITY_VALUES = new Set(["unknown", "tanpa kota", "tanpa domisili", "-", "—"]);

function cleanCity(value: unknown) {
  const city = String(value ?? "")
    .normalize("NFKC")
    .replace(/\s+/g, " ")
    .trim();
  if (!city || UNKNOWN_CITY_VALUES.has(city.toLowerCase())) return null;
  return city.toLowerCase();
}

export const getLandingStats = query({
  args: {},
  handler: async (ctx) => {
    const signedUsers = await ctx.db.query("signedUsers").withIndex("by_createdAt").take(MAX_SCAN);
    const signedClerkIds = new Set(signedUsers.map((row) => row.clerkUserId));

    const linkedRows = await Promise.all(
      [...signedClerkIds].map((clerkUserId) =>
        ctx.db
          .query("memberDatabaseRows")
          .withIndex("by_matchedClerkUserId", (q) => q.eq("matchedClerkUserId", clerkUserId))
          .first(),
      ),
    );
    const uniqueCities = new Set<string>();
    for (const row of linkedRows) {
      const city = cleanCity(row?.city);
      if (city) uniqueCities.add(city);
    }

    const rooms = await ctx.db.query("rooms").withIndex("by_createdAt").order("desc").take(100);
    const activeRooms = rooms.filter((room) => room.status !== "Archived");

    return {
      signedInMembersCount: signedUsers.length,
      uniqueCitiesCount: uniqueCities.size,
      activeRoomCount: activeRooms.length,
      activeRoomLabel: activeRooms[0]?.title ?? null,
      seasonCount: rooms.length,
      updatedAt: Date.now(),
    };
  },
});
