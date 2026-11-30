import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestSuperadmin } from "./test_admin_helpers";

/*
 * Event trash state machine (a flag over the existing archive status, no new enum):
 *   live (any non-result status) --trash--> trashed (room Archived + tournament archived + deletedAt)
 *   trashed --trash--> trashed (idempotent)
 *   trashed --restoreFromTrash--> archived (deletedAt cleared; nothing reopens or republishes)
 *   ongoing | completed | has results --trash--> rejected (history is protected; use archive)
 *   not trashed --restoreFromTrash--> rejected
 */
const ADMIN = "event-trash-admin";

async function setup(openRegistration = true) {
  const t = convexTest(schema, convexModules);
  await t.run((ctx) => createTestSuperadmin(ctx, ADMIN));
  const now = Date.now();
  const created = await t.mutation(anyApi.tournaments.createEvent, {
    adminToken: ADMIN,
    idempotencyKey: `trash-${openRegistration}`,
    name: "Dummy Trash Cup",
    competitionType: "5v5",
    capacity: 4,
    formatPreset: "single_elimination",
    bestOf: 1,
    finalBestOf: 1,
    openRegistration,
    registrationStartsAt: new Date(now - 60_000).toISOString(),
    registrationDeadlineAt: new Date(now + 86_400_000).toISOString(),
    matchAt: new Date(now + 2 * 86_400_000).toISOString(),
    timezoneLabel: "WIB",
  });
  return { t, roomId: created.roomId, tournamentId: created.tournamentId };
}

describe("event trash and restore", () => {
  it("trashes room and tournament together, keeps data, and is idempotent", async () => {
    const { t, roomId, tournamentId } = await setup(true);
    const stagesBefore = await t.run((ctx) =>
      ctx.db
        .query("tournamentStages")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournamentId))
        .collect(),
    );

    const first = await t.mutation(anyApi.tournaments.trashEvent, { adminToken: ADMIN, roomId });
    const retry = await t.mutation(anyApi.tournaments.trashEvent, { adminToken: ADMIN, roomId });
    const { room, tournament, stages } = await t.run(async (ctx) => ({
      room: await ctx.db.get(roomId),
      tournament: await ctx.db.get(tournamentId),
      stages: await ctx.db
        .query("tournamentStages")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournamentId))
        .collect(),
    }));

    expect(first).toMatchObject({ idempotent: false });
    expect(retry).toMatchObject({ idempotent: true });
    expect(room).toMatchObject({ status: "Archived", registrationState: "closed" });
    expect(room?.deletedAt).toBeTypeOf("number");
    expect(tournament).toMatchObject({
      status: "archived",
      archivedFromStatus: "registration_open",
    });
    expect(tournament?.deletedAt).toBeTypeOf("number");
    expect(stages).toHaveLength(stagesBefore.length);
  });

  it("restores to the archive without reopening registration", async () => {
    const { t, roomId, tournamentId } = await setup(true);
    await t.mutation(anyApi.tournaments.trashEvent, { adminToken: ADMIN, roomId });
    await t.mutation(anyApi.tournaments.restoreEventFromTrash, { adminToken: ADMIN, roomId });
    const { room, tournament } = await t.run(async (ctx) => ({
      room: await ctx.db.get(roomId),
      tournament: await ctx.db.get(tournamentId),
    }));

    expect(room?.deletedAt).toBeUndefined();
    expect(tournament?.deletedAt).toBeUndefined();
    expect(room).toMatchObject({ status: "Archived", registrationState: "closed" });
    expect(tournament).toMatchObject({
      status: "archived",
      archivedFromStatus: "registration_open",
    });
  });

  it("rejects restoring an event that is not in the trash", async () => {
    const { t, roomId } = await setup(false);
    await expect(
      t.mutation(anyApi.tournaments.restoreEventFromTrash, { adminToken: ADMIN, roomId }),
    ).rejects.toThrow(/tidak ada di Trash/);
  });

  it.each(["ongoing", "completed"])("protects a %s tournament from trash", async (status) => {
    const { t, roomId, tournamentId } = await setup(false);
    await t.run((ctx) => ctx.db.patch(tournamentId, { status }));
    await expect(
      t.mutation(anyApi.tournaments.trashEvent, { adminToken: ADMIN, roomId }),
    ).rejects.toThrow(/Arsipkan/);
  });

  it("rejects a non-admin token", async () => {
    const { t, roomId } = await setup(false);
    await expect(
      t.mutation(anyApi.tournaments.trashEvent, { adminToken: "nope", roomId }),
    ).rejects.toThrow();
  });

  it("trashes a casual room that has no tournament", async () => {
    const { t, roomId, tournamentId } = await setup(false);
    const casualId = await t.run(async (ctx) => {
      const { _id, _creationTime, ...room } = (await ctx.db.get(roomId))!;
      await ctx.db.delete(tournamentId);
      return ctx.db.insert("rooms", { ...room, roomCode: "casual1", status: "Open" });
    });
    await t.mutation(anyApi.tournaments.trashEvent, { adminToken: ADMIN, roomId: casualId });
    const room = await t.run((ctx) => ctx.db.get(casualId));
    expect(room).toMatchObject({ status: "Archived", deletedFromStatus: "Open" });
  });
});

// Room cascade purge: only a test event that is already in Trash.
describe("room cascade purge policy", () => {
  it("refuses a real room and a test room that is not in Trash, then purges a trashed test room", async () => {
    const { t, roomId, tournamentId } = await setup(false);
    await t.run((ctx) => ctx.db.patch(roomId, { isTestEvent: true, deletedAt: 1 }));
    await expect(
      t.mutation(anyApi.rooms.deleteRoomWithCascade, { adminToken: ADMIN, id: roomId }),
    ).rejects.toThrow(/yatim/);
    await t.run(async (ctx) => {
      await ctx.db.delete(tournamentId);
      await ctx.db.patch(roomId, { isTestEvent: undefined, deletedAt: undefined });
    });
    await expect(
      t.mutation(anyApi.rooms.deleteRoomWithCascade, { adminToken: ADMIN, id: roomId }),
    ).rejects.toThrow(/event uji/);
    await t.run((ctx) => ctx.db.patch(roomId, { isTestEvent: true }));
    await expect(
      t.mutation(anyApi.rooms.deleteRoomWithCascade, { adminToken: ADMIN, id: roomId }),
    ).rejects.toThrow(/Trash/);
    await t.mutation(anyApi.tournaments.trashEvent, { adminToken: ADMIN, roomId });
    await t.mutation(anyApi.rooms.deleteRoomWithCascade, { adminToken: ADMIN, id: roomId });
    expect(await t.run((ctx) => ctx.db.get(roomId))).toBeNull();
  });
});

describe("test events", () => {
  it("createEvent marks the room as a test event", async () => {
    const t = convexTest(schema, convexModules);
    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN));
    const now = Date.now();
    const created = await t.mutation(anyApi.tournaments.createEvent, {
      adminToken: ADMIN,
      idempotencyKey: "qa-event",
      name: "QA",
      competitionType: "5v5",
      capacity: 4,
      formatPreset: "single_elimination",
      openRegistration: false,
      testEvent: true,
      registrationStartsAt: new Date(now).toISOString(),
      registrationDeadlineAt: new Date(now + 86_400_000).toISOString(),
      matchAt: new Date(now + 2 * 86_400_000).toISOString(),
      timezoneLabel: "WIB",
    });
    expect(await t.run((ctx) => ctx.db.get(created.roomId))).toMatchObject({ isTestEvent: true });
    expect(await t.query(anyApi.rooms.getLatestActiveRoom, {})).toBeNull();
  });
});
