import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { convexModules } from "../test.setup";

describe("shared active Room statistics", () => {
  it("keeps Home and public landing aligned without mutating Room documents", async () => {
    const t = convexTest(schema, convexModules);
    await t.run(async (ctx) => {
      for (const [index, status] of ["Open", "Closed", "Finished", "Archived"].entries()) {
        await ctx.db.insert("rooms", {
          roomCode: `room-${index}`,
          title: `${status} Room`,
          status,
          matchTime: "21.00",
          registrationDeadline: "20.50",
          maxPlayers: 50,
          closedMessage: "Closed",
          createdAt: index + 1,
          updatedAt: index + 1,
        });
      }
    });

    const before = await t.run((ctx) => ctx.db.query("rooms").collect());
    const [home, landing] = await Promise.all([
      t.query(api.communityStats.getLiveCommunityStats, {}),
      t.query(api.landingStats.getLandingStats, {}),
    ]);
    const after = await t.run((ctx) => ctx.db.query("rooms").collect());

    expect(home.openRooms + home.closedRooms).toBe(2);
    expect(landing.activeRoomCount).toBe(2);
    expect(home.latestActiveRoom?.status).toBe("Closed");
    expect(landing.activeRoomLabel).toBe("Closed Room");
    expect(after).toEqual(before);
  });
});
