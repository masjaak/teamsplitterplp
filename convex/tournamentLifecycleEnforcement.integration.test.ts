import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestSuperadmin } from "./test_admin_helpers";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedTournament(t: ReturnType<typeof createTest>, status: string) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const roomId = await ctx.db.insert("rooms", {
      roomCode: `lifecycle-${status}`,
      title: "Lifecycle Fixture",
      status: "Open",
      registrationState: "open",
      matchTime: "21.00",
      registrationDeadline: "20.00",
      registrationDeadlineAt: new Date(now + 60_000).toISOString(),
      maxPlayers: 20,
      closedMessage: "Closed",
      createdAt: now,
      updatedAt: now,
    });
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId,
      name: "Lifecycle Fixture",
      participantMode: "individual",
      teamSize: 1,
      formatPreset: "single_elimination",
      status,
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: "Lifecycle QA",
      updatedBy: "Lifecycle QA",
    });
    return { roomId, tournamentId };
  });
}

describe("tournament registration lifecycle enforcement", () => {
  it("moves tournament and room to registration_closed together", async () => {
    const t = createTest();
    const token = "lifecycle-close-admin";
    await t.run((ctx) => createTestSuperadmin(ctx, token));
    const { roomId, tournamentId } = await seedTournament(t, "registration_open");

    await expect(
      t.mutation(anyApi.tournaments.transition, {
        adminToken: token,
        tournamentId,
        event: "close_registration",
      }),
    ).resolves.toMatchObject({ status: "registration_closed", registrationState: "closed" });

    await expect(
      t.run(async (ctx) => ({
        tournament: await ctx.db.get(tournamentId),
        room: await ctx.db.get(roomId),
      })),
    ).resolves.toMatchObject({
      tournament: { status: "registration_closed" },
      room: { registrationState: "closed" },
    });
  });

  it("does not reopen registration after the tournament is completed", async () => {
    const t = createTest();
    const token = "lifecycle-completed-admin";
    await t.run((ctx) => createTestSuperadmin(ctx, token));
    const { roomId, tournamentId } = await seedTournament(t, "completed");

    await expect(
      t.mutation(anyApi.tournaments.transition, {
        adminToken: token,
        tournamentId,
        event: "open_registration",
      }),
    ).rejects.toThrow("Transition completed + open_registration tidak diizinkan.");
    await expect(
      t.run(async (ctx) => ({
        tournament: await ctx.db.get(tournamentId),
        room: await ctx.db.get(roomId),
      })),
    ).resolves.toMatchObject({
      tournament: { status: "completed" },
      room: { registrationState: "open" },
    });
  });

  it("requires registration to close before marking a draft tournament ready", async () => {
    const t = createTest();
    const token = "lifecycle-draft-admin";
    await t.run((ctx) => createTestSuperadmin(ctx, token));
    const { tournamentId } = await seedTournament(t, "draft");

    await expect(
      t.mutation(anyApi.tournaments.transition, {
        adminToken: token,
        tournamentId,
        event: "mark_ready",
      }),
    ).rejects.toThrow("Transition draft + mark_ready tidak diizinkan.");
  });
});
