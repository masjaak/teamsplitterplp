import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin, createTestSuperadmin } from "./test_admin_helpers";

const ADMIN_TOKEN = "tournament-event-admin";

function createTest() {
  return convexTest(schema, convexModules);
}

function dates() {
  const now = Date.now();
  return {
    registrationStartsAt: new Date(now - 60_000).toISOString(),
    registrationDeadlineAt: new Date(now + 7 * 86_400_000).toISOString(),
    matchAt: new Date(now + 14 * 86_400_000).toISOString(),
    timezoneLabel: "WIB" as const,
  };
}

describe("atomic V2 event creation", () => {
  it("creates a 32-team event with a 160-player target and returns the same records on retry", async () => {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN_TOKEN));
    const args = {
      adminToken: ADMIN_TOKEN,
      idempotencyKey: "new-plp-event-2026-32-team",
      name: "PLP Community Cup",
      competitionType: "5v5" as const,
      capacity: 32,
      formatPreset: "round_robin_to_double" as const,
      bestOf: 1,
      finalBestOf: 3,
      openRegistration: false,
      ...dates(),
    };

    const created = await t.mutation(anyApi.tournaments.createEvent, args);
    const retried = await t.mutation(anyApi.tournaments.createEvent, args);
    const state = await t.run(async (ctx) => ({
      rooms: await ctx.db.query("rooms").collect(),
      tournaments: await ctx.db.query("tournaments").collect(),
      stages: await ctx.db
        .query("tournamentStages")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", created.tournamentId))
        .collect(),
    }));

    expect(created).toMatchObject({ quotaPlayers: 160, idempotent: false });
    expect(retried).toMatchObject({
      roomId: created.roomId,
      tournamentId: created.tournamentId,
      roomCode: created.roomCode,
      quotaPlayers: 160,
      idempotent: true,
    });
    expect(state.rooms).toHaveLength(1);
    expect(state.tournaments).toHaveLength(1);
    expect(state.rooms[0]).toMatchObject({
      _id: created.roomId,
      maxPlayers: 160,
      teamJoinEnabled: false,
      status: "Closed",
      registrationState: "closed",
      registrationStartsAt: args.registrationStartsAt,
    });
    expect(state.tournaments[0]).toMatchObject({
      _id: created.tournamentId,
      roomId: created.roomId,
      participantMode: "team",
      teamSize: 5,
      status: "draft",
      registrationPolicy: "solo_v2",
    });
    expect(state.stages.map((stage) => stage.type)).toEqual(["round_robin", "double_elimination"]);
    expect(JSON.parse(state.stages[1].config)).toMatchObject({
      grandFinalReset: true,
      finalBestOf: 3,
    });
  });

  it("creates the Squad Clash shape: 2 groups of 4, top 2 per group, BO1 groups, BO3 playoffs, BO5 final", async () => {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN_TOKEN));
    const created = await t.mutation(anyApi.tournaments.createEvent, {
      adminToken: ADMIN_TOKEN,
      idempotencyKey: "squad-clash-warmup-s4-test",
      name: "Squad Clash Warm Up S4",
      competitionType: "5v5" as const,
      capacity: 8,
      formatPreset: "group_to_single" as const,
      bestOf: 1,
      playoffBestOf: 3,
      finalBestOf: 5,
      ...dates(),
    });
    const stages = await t.run((ctx) =>
      ctx.db
        .query("tournamentStages")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", created.tournamentId))
        .collect(),
    );
    const [groupStage, playoffs] = stages.sort((a, b) => a.order - b.order);
    expect(groupStage.type).toBe("round_robin");
    expect(JSON.parse(groupStage.config)).toMatchObject({
      groupCount: 2,
      bestOf: 1,
      advancement: { mode: "per_group", topN: 2 },
    });
    expect(playoffs.type).toBe("single_elimination");
    expect(JSON.parse(playoffs.config)).toMatchObject({ bestOf: 3, finalBestOf: 5 });
    expect(JSON.parse(playoffs.config).thirdPlace).toBeFalsy();
  });

  it("rejects an unsupported playoff best-of", async () => {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN_TOKEN));
    await expect(
      t.mutation(anyApi.tournaments.createEvent, {
        adminToken: ADMIN_TOKEN,
        idempotencyKey: "squad-clash-bad-bo-test",
        name: "Bad BO",
        competitionType: "5v5" as const,
        capacity: 8,
        formatPreset: "group_to_single" as const,
        playoffBestOf: 2,
        ...dates(),
      }),
    ).rejects.toThrow(/BO1, BO3, atau BO5/);
  });

  it("creates and opens a 1vs1 event with individual capacity", async () => {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN_TOKEN));
    const created = await t.mutation(anyApi.tournaments.createEvent, {
      adminToken: ADMIN_TOKEN,
      idempotencyKey: "open-1v1-event-4",
      name: "Four Player 1vs1",
      competitionType: "1vs1",
      capacity: 4,
      formatPreset: "single_elimination",
      openRegistration: true,
      ...dates(),
    });
    const state = await t.run(async (ctx) => ({
      room: await ctx.db.get(created.roomId),
      tournament: await ctx.db.get(created.tournamentId),
    }));

    expect(created).toMatchObject({ quotaPlayers: 4, idempotent: false });
    expect(state.room).toMatchObject({ maxPlayers: 4, status: "Open", registrationState: "open" });
    expect(state.tournament).toMatchObject({
      participantMode: "individual",
      teamSize: 1,
      status: "registration_open",
      registrationPolicy: "solo_v2",
    });
  });

  it("blocks anonymous room-form registration on a solo-only V2 event", async () => {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN_TOKEN));
    const created = await t.mutation(anyApi.tournaments.createEvent, {
      adminToken: ADMIN_TOKEN,
      idempotencyKey: "solo-v2-blocks-room-form",
      name: "Solo Only V2",
      competitionType: "5v5",
      capacity: 8,
      formatPreset: "single_elimination",
      openRegistration: true,
      ...dates(),
    });

    await expect(
      t.mutation(anyApi.players.submitPlayerToRoom, {
        roomCode: created.roomCode,
        name: "Anonymous Applicant",
        nickname: "anonymous-applicant",
        mainRole: "Mid",
        secondaryRole: "Roam",
        rank: "Mythic",
        status: "Ready",
      }),
    ).rejects.toThrow("Event ini hanya menerima pendaftaran member melalui akun.");
    await expect(t.run((ctx) => ctx.db.query("players").collect())).resolves.toEqual([]);
  });

  it("rejects unsupported capacity and early publication without partial writes", async () => {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN_TOKEN));
    const base = {
      adminToken: ADMIN_TOKEN,
      name: "Invalid Event",
      competitionType: "5v5" as const,
      formatPreset: "single_elimination" as const,
      openRegistration: false,
      ...dates(),
    };

    await expect(
      t.mutation(anyApi.tournaments.createEvent, {
        ...base,
        idempotencyKey: "too-many-teams",
        capacity: 41,
      }),
    ).rejects.toThrow(/40/);
    await expect(
      t.mutation(anyApi.tournaments.createEvent, {
        ...base,
        idempotencyKey: "opens-too-soon",
        capacity: 8,
        registrationStartsAt: new Date(Date.now() + 86_400_000).toISOString(),
        openRegistration: true,
      }),
    ).rejects.toThrow(/belum dimulai/i);
    await expect(
      t.run(async (ctx) => ({
        rooms: await ctx.db.query("rooms").collect(),
        tournaments: await ctx.db.query("tournaments").collect(),
      })),
    ).resolves.toEqual({ rooms: [], tournaments: [] });
  });

  it("keeps a scheduled-opening draft closed until its registration start time", async () => {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN_TOKEN));
    const created = await t.mutation(anyApi.tournaments.createEvent, {
      adminToken: ADMIN_TOKEN,
      idempotencyKey: "scheduled-opening-event",
      name: "Scheduled Opening",
      competitionType: "1vs1",
      capacity: 8,
      formatPreset: "single_elimination",
      openRegistration: false,
      registrationStartsAt: new Date(Date.now() + 86_400_000).toISOString(),
      registrationDeadlineAt: new Date(Date.now() + 7 * 86_400_000).toISOString(),
      matchAt: new Date(Date.now() + 14 * 86_400_000).toISOString(),
      timezoneLabel: "WIB",
    });

    await expect(
      t.mutation(anyApi.tournaments.transition, {
        adminToken: ADMIN_TOKEN,
        tournamentId: created.tournamentId,
        event: "open_registration",
      }),
    ).rejects.toThrow("Tanggal mulai pendaftaran belum tiba.");
    await expect(
      t.run(async (ctx) => ({
        room: await ctx.db.get(created.roomId),
        tournament: await ctx.db.get(created.tournamentId),
      })),
    ).resolves.toMatchObject({
      room: { status: "Closed", registrationState: "closed" },
      tournament: { status: "draft" },
    });
  });

  it("rejects a reused idempotency key when the event payload differs", async () => {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN_TOKEN));
    const base = {
      adminToken: ADMIN_TOKEN,
      idempotencyKey: "one-key-one-event",
      name: "Original Event",
      competitionType: "5v5" as const,
      capacity: 8,
      formatPreset: "single_elimination" as const,
      openRegistration: false,
      ...dates(),
    };
    await t.mutation(anyApi.tournaments.createEvent, base);

    await expect(
      t.mutation(anyApi.tournaments.createEvent, { ...base, capacity: 16 }),
    ).rejects.toThrow(/idempotency/i);
    const state = await t.run(async (ctx) => ({
      rooms: await ctx.db.query("rooms").collect(),
      tournaments: await ctx.db.query("tournaments").collect(),
    }));
    expect(state.rooms).toHaveLength(1);
    expect(state.tournaments).toHaveLength(1);
    expect(state.rooms[0].maxPlayers).toBe(40);
    expect(state.tournaments[0].name).toBe("Original Event");
  });

  it("requires tournament_management", async () => {
    const t = createTest();
    const token = await t.run((ctx) =>
      createTestAdmin(ctx, "bracket-only-event-create", ["bracket_match"]),
    );
    await expect(
      t.mutation(anyApi.tournaments.createEvent, {
        adminToken: token,
        idempotencyKey: "bracket-only-cannot-create",
        name: "Not Authorized",
        competitionType: "5v5",
        capacity: 8,
        formatPreset: "single_elimination",
        openRegistration: false,
        ...dates(),
      }),
    ).rejects.toThrow("Tidak memiliki izin 'tournament_management'.");
  });
});
