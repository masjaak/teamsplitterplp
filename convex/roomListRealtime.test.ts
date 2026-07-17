import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";

function room(roomCode: string, createdAt: number) {
  return {
    roomCode,
    title: `Room ${roomCode}`,
    status: "Open",
    matchTime: "21.00",
    registrationDeadline: "20.50",
    maxPlayers: 10,
    closedMessage: "Closed",
    createdAt,
    updatedAt: createdAt,
  };
}

describe("reactive room list query contract", () => {
  it("returns create/status and participant changes through one aggregate query", async () => {
    const t = convexTest(schema, convexModules);
    const firstId = await t.run(async (ctx) => await ctx.db.insert("rooms", room("first", 100)));

    const initial = await t.query(api.rooms.listRoomsWithCounts, {});
    expect(initial.map((row) => [row.roomCode, row.status, row.validPlayerCount])).toEqual([
      ["first", "Open", 0],
    ]);

    const secondId = await t.run(async (ctx) => await ctx.db.insert("rooms", room("second", 200)));
    const afterCreate = await t.query(api.rooms.listRoomsWithCounts, {});
    expect(afterCreate.map((row) => row.roomCode)).toEqual(["second", "first"]);

    await t.run(async (ctx) => await ctx.db.patch(secondId, { status: "Closed", updatedAt: 300 }));
    const afterStatus = await t.query(api.rooms.listRoomsWithCounts, {});
    expect(afterStatus.find((row) => row._id === secondId)?.status).toBe("Closed");

    const playerId = await t.run(async (ctx) =>
      await ctx.db.insert("players", {
        name: "Private Player",
        nickname: "private-player",
        mainRole: "Midlaner",
        secondaryRole: "Roamer",
        rank: "Mythic",
        status: "registered",
        isValid: true,
        roomId: firstId,
        roomCode: "first",
        createdAt: 400,
        updatedAt: 400,
      }),
    );
    const afterJoin = await t.query(api.rooms.listRoomsWithCounts, {});
    expect(afterJoin.find((row) => row._id === firstId)?.validPlayerCount).toBe(1);
    expect(JSON.stringify(afterJoin)).not.toContain("Private Player");

    await t.run(async (ctx) => await ctx.db.patch(playerId, { isValid: false, updatedAt: 500 }));
    const afterLeave = await t.query(api.rooms.listRoomsWithCounts, {});
    expect(afterLeave.find((row) => row._id === firstId)?.validPlayerCount).toBe(0);
  });

  it("uses roomCode as a deterministic tie-breaker", async () => {
    const t = convexTest(schema, convexModules);
    await t.run(async (ctx) => {
      await ctx.db.insert("rooms", room("z-room", 100));
      await ctx.db.insert("rooms", room("a-room", 100));
    });

    const rows = await t.query(api.rooms.listRoomsWithCounts, {});
    expect(rows.map((row) => row.roomCode)).toEqual(["a-room", "z-room"]);
  });
});
