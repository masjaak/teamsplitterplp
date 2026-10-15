import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestSuperadmin } from "./test_admin_helpers";
const ADMIN = "capacity-v2-admin";
const setup = async (main: number, wait: number = 0, initialTeamCapacity = 2) => {
  const t = convexTest(schema, convexModules);
  await t.run(async (ctx) => {
    const now = Date.now();
    await createTestSuperadmin(ctx, ADMIN, { now });
    const roomId = await ctx.db.insert("rooms", {
      roomCode: `capacity-${main}-${wait}`,
      title: "Capacity Event",
      status: "Closed",
      registrationState: "closed",
      maxPlayers: initialTeamCapacity * 5,
      teamJoinEnabled: false,
      matchTime: "20:00",
      registrationDeadline: "tomorrow",
      registrationDeadlineAt: new Date(now + 86400000).toISOString(),
      matchAt: new Date(now + 172800000).toISOString(),
      timezoneLabel: "WIB",
      closedMessage: "Closed",
      createdAt: now,
      updatedAt: now,
    });
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId,
      name: "Capacity Event",
      participantMode: "team",
      teamSize: 5,
      formatPreset: "single_elimination",
      status: "registration_closed",
      registrationPolicy: "solo_v2",
      rosterStatus: "pending",
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: "QA",
      updatedBy: "QA",
    });
    for (let i = 0; i < main + wait; i++)
      await ctx.db.insert("players", {
        roomId,
        roomCode: `capacity-${main}-${wait}`,
        tournamentId,
        tournamentRegistrationState: i < main ? "main" : "waitlist",
        tournamentQueueOrder: i < main ? undefined : i - main + 1,
        name: `Player ${i + 1}`,
        nickname: `P${i + 1}`,
        mainRole: "Roamer",
        secondaryRole: "Jungler",
        rank: "Mythic",
        rankStars: 20,
        status: i < main ? "Ready" : "Waitlist",
        isValid: true,
        createdAt: now + i,
        updatedAt: now,
      });
  });
  return t;
};
describe("V2 capacity edits", () => {
  it("previews and applies a valid increase without promoting waitlist or changing registrations", async () => {
    const t = await setup(10, 3);
    const row = await t.run((ctx) => ctx.db.query("tournaments").first());
    const preview = await t.query(anyApi.tournaments.previewCapacityChange, {
      adminToken: ADMIN,
      tournamentId: row!._id,
      capacity: 3,
      expectedRevision: 1,
    });
    expect(preview).toMatchObject({
      canApply: true,
      currentCapacity: 2,
      nextCapacity: 3,
      mainRegistrationCount: 10,
      eligibleMainCount: 10,
      waitlistCount: 3,
    });
    await expect(
      t.mutation(anyApi.tournaments.applyCapacityChange, {
        adminToken: ADMIN,
        tournamentId: row!._id,
        capacity: 3,
        expectedRevision: 1,
        fingerprint: preview.fingerprint,
        confirm: false,
        reason: "Open another team",
      }),
    ).rejects.toThrow("Konfirmasi");
    await expect(
      t.mutation(anyApi.tournaments.applyCapacityChange, {
        adminToken: ADMIN,
        tournamentId: row!._id,
        capacity: 3,
        expectedRevision: 1,
        fingerprint: preview.fingerprint,
        confirm: true,
        reason: "Open another team",
      }),
    ).resolves.toMatchObject({ targetPlayers: 15, idempotent: false });
    await expect(
      t.run(async (ctx) => ({
        room: await ctx.db.get(row!.roomId),
        tournament: await ctx.db.get(row!._id),
        players: await ctx.db.query("players").collect(),
      })),
    ).resolves.toMatchObject({
      room: { maxPlayers: 15 },
      tournament: { revision: 2 },
      players: Array.from({ length: 13 }, (_, i) =>
        expect.objectContaining({ tournamentRegistrationState: i < 10 ? "main" : "waitlist" }),
      ),
    });
    await expect(
      t.mutation(anyApi.tournaments.applyCapacityChange, {
        adminToken: ADMIN,
        tournamentId: row!._id,
        capacity: 3,
        expectedRevision: 1,
        fingerprint: preview.fingerprint,
        confirm: true,
        reason: "Open another team",
      }),
    ).resolves.toMatchObject({ idempotent: true, targetPlayers: 15, revision: 2 });
  });
  it("rejects a decrease below existing main registrations and preserves all records", async () => {
    const t = await setup(15, 2, 3);
    const row = await t.run((ctx) => ctx.db.query("tournaments").first());
    const before = await t.run(async (ctx) => ({
      room: await ctx.db.get(row!.roomId),
      players: await ctx.db.query("players").collect(),
    }));
    await expect(
      t.query(anyApi.tournaments.previewCapacityChange, {
        adminToken: ADMIN,
        tournamentId: row!._id,
        capacity: 2,
        expectedRevision: 1,
      }),
    ).resolves.toMatchObject({
      canApply: false,
      blockers: expect.arrayContaining([
        "Kapasitas tidak boleh lebih kecil dari main registrations yang masih aktif.",
      ]),
    });
    const blockedPreview = await t.query(anyApi.tournaments.previewCapacityChange, {
      adminToken: ADMIN,
      tournamentId: row!._id,
      capacity: 2,
      expectedRevision: 1,
    });
    await expect(
      t.mutation(anyApi.tournaments.applyCapacityChange, {
        adminToken: ADMIN,
        tournamentId: row!._id,
        capacity: 2,
        expectedRevision: 1,
        fingerprint: blockedPreview.fingerprint,
        confirm: true,
        reason: "Downsize",
      }),
    ).rejects.toThrow("main registrations");
    await expect(
      t.run(async (ctx) => ({
        room: await ctx.db.get(row!.roomId),
        players: await ctx.db.query("players").collect(),
      })),
    ).resolves.toEqual(before);
  });
  it("revalidates stale preview, V2 team unit bounds, roster state and reason", async () => {
    const t = await setup(10);
    const row = await t.run((ctx) => ctx.db.query("tournaments").first());
    await expect(
      t.query(anyApi.tournaments.previewCapacityChange, {
        adminToken: ADMIN,
        tournamentId: row!._id,
        capacity: 41,
        expectedRevision: 1,
      }),
    ).resolves.toMatchObject({ canApply: false });
    const preview = await t.query(anyApi.tournaments.previewCapacityChange, {
      adminToken: ADMIN,
      tournamentId: row!._id,
      capacity: 3,
      expectedRevision: 1,
    });
    await t.run((ctx) => ctx.db.patch(row!._id, { revision: 2 }));
    await expect(
      t.mutation(anyApi.tournaments.applyCapacityChange, {
        adminToken: ADMIN,
        tournamentId: row!._id,
        capacity: 3,
        expectedRevision: 1,
        fingerprint: preview.fingerprint,
        confirm: true,
        reason: "Increase",
      }),
    ).rejects.toThrow("berubah");
    await t.run(async (ctx) => {
      await ctx.db.patch(row!._id, { revision: 1, rosterStatus: "review" });
      await ctx.db.insert("tournamentStages", {
        tournamentId: row!._id,
        order: 1,
        type: "single_elimination",
        name: "Single Elimination",
        status: "ready",
        config: JSON.stringify({ groupCount: 1, bestOf: 1 }),
        revision: 1,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    });
    await expect(
      t.query(anyApi.tournaments.previewCapacityChange, {
        adminToken: ADMIN,
        tournamentId: row!._id,
        capacity: 3,
        expectedRevision: 1,
      }),
    ).resolves.toMatchObject({ canApply: false });
  });
});
