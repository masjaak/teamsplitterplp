import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestSuperadmin } from "./test_admin_helpers";

/*
 * Event-level cleanup state machine (one mutation per transition, each atomic):
 *   live test event (even completed / with results) --trashEvent--> trashed
 *   live real event with results                    --trashEvent--> rejected (archive instead)
 *   trashed test event --purgeEvent--> gone (room, tournament, squads, participants,
 *                                            stages, matches, registrations, room-scoped rows)
 *   trashed real event --purgeEvent--> rejected
 *   live test event    --purgeEvent--> rejected (trash first)
 *   legacy room, no registrations/tournament --markLegacyTestEvent--> test event
 *   legacy room with registrations or results --markLegacyTestEvent--> rejected
 */
const ADMIN = "event-purge-admin";
const api = anyApi;

async function setup(name = "Squad Clash Dummy", key = "purge-key-a") {
  const t = convexTest(schema, convexModules);
  await t.run((ctx) => createTestSuperadmin(ctx, ADMIN));
  return { t, ...(await createSquadEvent(t, name, key)) };
}

async function createSquadEvent(t: ReturnType<typeof convexTest>, name: string, key: string) {
  const now = Date.now();
  return (await t.mutation(api.tournaments.createEvent, {
    adminToken: ADMIN,
    idempotencyKey: key,
    name,
    competitionType: "5v5",
    capacity: 8,
    formatPreset: "group_to_single",
    registrationMode: "squad",
    bestOf: 1,
    playoffBestOf: 3,
    finalBestOf: 5,
    openRegistration: true,
    testEvent: true,
    registrationStartsAt: new Date(now - 60_000).toISOString(),
    registrationDeadlineAt: new Date(now + 7 * 86_400_000).toISOString(),
    matchAt: new Date(now + 14 * 86_400_000).toISOString(),
    timezoneLabel: "WIB",
  })) as { roomId: any; tournamentId: any };
}

async function seedDependents(t: ReturnType<typeof convexTest>, roomId: any, tournamentId: any) {
  await t.run(async (ctx) => {
    const now = Date.now();
    const room = (await ctx.db.get(roomId))!;
    const profileId = await ctx.db.insert("profiles", {
      clerkUserId: "purge-member",
      displayName: "Purge Member",
      whatsappName: "0812",
      ingameNickname: "pm",
      ingameNicknameDisplay: "PM",
      mobileLegendId: "1",
      mainRole: "Mid",
      secondaryRole: "Roam",
      currentRank: "Mythic",
      province: "DKI Jakarta",
      cityOrRegency: "Jakarta",
      reasonToJoin: "x",
      cultureConsent: true,
      memberStatus: "verified_member",
      submittedAt: now,
      participationStatus: "active",
      allowNotifications: true,
      calendarConnected: false,
      registrationMode: "solo",
      createdAt: now,
      updatedAt: now,
    });
    const logo = await ctx.storage.store(new Blob([new Uint8Array(8)], { type: "image/png" }));
    const participantId = await ctx.db.insert("tournamentParticipants", {
      tournamentId,
      sourceType: "team",
      displayName: "Dummy Squad",
      status: "selected",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("tournamentSquads", {
      tournamentId,
      name: "Dummy Squad",
      nameKey: "dummy squad",
      logoStorageId: logo,
      captainProfileId: profileId,
      playerProfileIds: [profileId],
      substituteProfileIds: [],
      status: "approved",
      participantId,
      submittedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    const stage = await ctx.db
      .query("tournamentStages")
      .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournamentId))
      .first();
    await ctx.db.insert("tournamentMatches", {
      tournamentId,
      stageId: stage!._id,
      matchKey: "g-m1",
      round: 1,
      matchNumber: 1,
      bestOf: 1,
      status: "finished",
      participantAId: participantId,
      scoreA: 1,
      scoreB: 0,
      winnerParticipantId: participantId,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    } as never);
    await ctx.db.insert("players", {
      roomId,
      roomCode: room.roomCode,
      profileId,
      name: "PM",
      status: "Ready",
      nickname: "n",
      mainRole: "Mid",
      secondaryRole: "Roam",
      rank: "Mythic",
      isValid: true,
      createdAt: now,
      updatedAt: now,
    } as never);
    await ctx.db.patch(tournamentId, { status: "completed" });
    return profileId;
  });
}

async function countFor(t: ReturnType<typeof convexTest>, tournamentId: any, roomId: any) {
  return await t.run(async (ctx) => {
    const byT = async (table: any) =>
      (await ctx.db.query(table).collect()).filter((r: any) => r.tournamentId === tournamentId)
        .length;
    return {
      room: (await ctx.db.get(roomId)) ? 1 : 0,
      tournament: (await ctx.db.get(tournamentId)) ? 1 : 0,
      squads: await byT("tournamentSquads"),
      participants: await byT("tournamentParticipants"),
      stages: await byT("tournamentStages"),
      matches: await byT("tournamentMatches"),
      players: (await ctx.db.query("players").collect()).filter((r) => r.roomId === roomId).length,
      profiles: (await ctx.db.query("profiles").collect()).length,
    };
  });
}

describe("event-level dummy cleanup", () => {
  it("trashes a completed test event that has results", async () => {
    const { t, roomId, tournamentId } = await setup();
    await seedDependents(t, roomId, tournamentId);
    await expect(
      t.mutation(api.tournaments.trashEvent, { adminToken: ADMIN, roomId }),
    ).resolves.toMatchObject({ idempotent: false });
  });

  it("purges a trashed test event and every exclusively owned row in one call", async () => {
    const { t, roomId, tournamentId } = await setup();
    await seedDependents(t, roomId, tournamentId);
    const other = await createSquadEvent(t, "Squad Clash Dummy", "purge-key-b");
    await t.mutation(api.tournaments.trashEvent, { adminToken: ADMIN, roomId });

    const preview = await t.query(api.tournaments.previewEventPurge, { adminToken: ADMIN, roomId });
    expect(preview).toMatchObject({
      canPurge: true,
      counts: { squads: 1, matches: 1, players: 1 },
    });
    await t.mutation(api.tournaments.purgeEvent, {
      adminToken: ADMIN,
      roomId,
      previewToken: preview.previewToken,
    });

    expect(await countFor(t, tournamentId, roomId)).toEqual({
      room: 0,
      tournament: 0,
      squads: 0,
      participants: 0,
      stages: 0,
      matches: 0,
      players: 0,
      profiles: 1, // member account survives
    });
    const untouched = await countFor(t, other.tournamentId, other.roomId);
    expect(untouched).toMatchObject({ room: 1, tournament: 1 });
    expect(untouched.stages).toBeGreaterThan(0);
  });

  it("is safe to retry after success", async () => {
    const { t, roomId } = await setup();
    await t.mutation(api.tournaments.trashEvent, { adminToken: ADMIN, roomId });
    const preview = await t.query(api.tournaments.previewEventPurge, { adminToken: ADMIN, roomId });
    const args = { adminToken: ADMIN, roomId, previewToken: preview.previewToken };
    await t.mutation(api.tournaments.purgeEvent, args);
    await expect(t.mutation(api.tournaments.purgeEvent, args)).resolves.toMatchObject({
      alreadyGone: true,
    });
  });

  it("rejects purge before trash and for real events", async () => {
    const { t, roomId } = await setup();
    await expect(
      t.mutation(api.tournaments.purgeEvent, { adminToken: ADMIN, roomId, previewToken: "x" }),
    ).rejects.toThrow(/Trash/);
    await t.run((ctx) => ctx.db.patch(roomId, { isTestEvent: undefined, deletedAt: Date.now() }));
    await expect(
      t.mutation(api.tournaments.purgeEvent, { adminToken: ADMIN, roomId, previewToken: "x" }),
    ).rejects.toThrow(/event uji/);
  });
});

describe("legacy test-room reclassification", () => {
  async function legacyRoom(t: ReturnType<typeof convexTest>, withPlayer: boolean) {
    return await t.run(async (ctx) => {
      const now = Date.now();
      const roomId = await ctx.db.insert("rooms", {
        roomCode: withPlayer ? "legacy-used" : "legacy-empty",
        title: "TESTING ROOM",
        status: "Closed",
        registrationState: "closed",
        matchTime: "21.00",
        registrationDeadline: "20.50",
        maxPlayers: 40,
        closedMessage: "x",
        createdAt: now,
        updatedAt: now,
      });
      if (withPlayer)
        await ctx.db.insert("players", {
          roomId,
          roomCode: "legacy-used",
          name: "Real",
          status: "Ready",
          nickname: "n",
          mainRole: "Mid",
          secondaryRole: "Roam",
          rank: "Mythic",
          isValid: true,
          createdAt: now,
          updatedAt: now,
        } as never);
      return roomId;
    });
  }

  it("marks an empty legacy room as a test event, then it can be trashed and purged", async () => {
    const t = convexTest(schema, convexModules);
    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN));
    const roomId = await legacyRoom(t, false);
    await t.mutation(api.tournaments.markLegacyTestEvent, { adminToken: ADMIN, roomId });
    await t.mutation(api.tournaments.trashEvent, { adminToken: ADMIN, roomId });
    const preview = await t.query(api.tournaments.previewEventPurge, { adminToken: ADMIN, roomId });
    await t.mutation(api.tournaments.purgeEvent, {
      adminToken: ADMIN,
      roomId,
      previewToken: preview.previewToken,
    });
    expect(await t.run((ctx) => ctx.db.get(roomId))).toBeNull();
  });

  it("refuses to reclassify a room with registrations", async () => {
    const t = convexTest(schema, convexModules);
    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN));
    const roomId = await legacyRoom(t, true);
    await expect(
      t.mutation(api.tournaments.markLegacyTestEvent, { adminToken: ADMIN, roomId }),
    ).rejects.toThrow(/pendaftar/);
  });

  it("allows the one owner-authorized room despite registrations, nothing else", async () => {
    const t = convexTest(schema, convexModules);
    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN));
    const roomId = await legacyRoom(t, true);
    const { OWNER_AUTHORIZED_TEST_ROOMS } = await import("./event_purge_handlers");
    OWNER_AUTHORIZED_TEST_ROOMS.add(String(roomId));
    await t.mutation(api.tournaments.markLegacyTestEvent, { adminToken: ADMIN, roomId });
    expect((await t.run((ctx) => ctx.db.get(roomId)))!.isTestEvent).toBe(true);
    OWNER_AUTHORIZED_TEST_ROOMS.delete(String(roomId));
  });
});
