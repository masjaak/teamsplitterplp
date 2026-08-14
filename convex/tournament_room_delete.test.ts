import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";

const ADMIN_TOKEN = "room-delete-admin";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedRoom(t: ReturnType<typeof createTest>, withResult = false) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("adminSessions", {
      token: ADMIN_TOKEN,
      label: "Room Delete QA",
      expiresAt: now + 86_400_000,
      createdAt: now,
    });
    const roomId = await ctx.db.insert("rooms", {
      roomCode: `delete-room-${withResult ? "result" : "draft"}`,
      title: "Disposable Tournament Room",
      status: "Closed",
      registrationState: "closed",
      registrationClosedReason: "manual",
      matchTime: "14.00",
      registrationDeadline: "13.00",
      maxPlayers: 10,
      closedMessage: "Closed",
      createdAt: now,
      updatedAt: now,
    });
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId,
      name: "Disposable Tournament",
      participantMode: "individual",
      teamSize: 1,
      formatPreset: "single_elimination",
      status: withResult ? "completed" : "draft",
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: "Room Delete QA",
      updatedBy: "Room Delete QA",
    });
    const participantIds = [];
    for (const displayName of ["Player A", "Player B"]) {
      participantIds.push(
        await ctx.db.insert("tournamentParticipants", {
          tournamentId,
          sourceType: "player",
          displayName,
          status: "selected",
          createdAt: now,
          updatedAt: now,
        }),
      );
    }
    const stageId = await ctx.db.insert("tournamentStages", {
      tournamentId,
      order: 1,
      type: "single_elimination",
      name: "Single Elimination",
      status: withResult ? "completed" : "ready",
      config: JSON.stringify({
        groupCount: 1,
        bestOf: 1,
        pointsWin: 3,
        pointsLoss: 0,
      }),
      participantIds,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("tournamentMatches", {
      tournamentId,
      stageId,
      matchKey: "se-m1",
      round: 1,
      matchNumber: 1,
      participantAId: participantIds[0],
      participantBId: participantIds[1],
      scoreA: withResult ? 2 : undefined,
      scoreB: withResult ? 0 : undefined,
      winnerParticipantId: withResult ? participantIds[0] : undefined,
      status: withResult ? "finished" : "scheduled",
      bestOf: 1,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    const profileId = await ctx.db.insert("profiles", {
      clerkUserId: `delete-profile-${withResult ? "result" : "draft"}`,
      displayName: "Preserved Profile",
      whatsappName: "Preserved Profile",
      ingameNickname: "preserved-profile",
      ingameNicknameDisplay: "Preserved Profile",
      mobileLegendId: "delete-profile-1",
      mainRole: "Mid",
      currentRank: "Mythic",
      memberStatus: "verified_member",
      participationStatus: "active",
      allowNotifications: false,
      calendarConnected: false,
      registrationMode: "solo",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("players", {
      roomId,
      roomCode: `delete-room-${withResult ? "result" : "draft"}`,
      profileId,
      name: "Registered Player",
      nickname: "registered-player",
      mainRole: "Flex",
      secondaryRole: "Flex",
      rank: "Mythic",
      status: "Ready",
      isValid: true,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("teamCatalog", {
      key: "catalog-a",
      sourceIndex: 1,
      name: "Catalog A",
      code: "A",
      accent: "#000000",
      logoFile: "a.svg",
      logoSrc: "/a.svg",
      active: true,
      createdAt: now,
      updatedAt: now,
    });
    return { roomId, tournamentId, profileId };
  });
}

describe("safe tournament room deletion", () => {
  it("previews room-scoped cascade data and allows a draft room", async () => {
    const t = createTest();
    const fixture = await seedRoom(t);

    const preview = await t.query(anyApi.tournaments.previewPermanentDelete, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
    });

    expect(preview).toMatchObject({
      canDelete: true,
      counts: {
<<<<<<< HEAD
        preservedRegistrations: 1,
=======
        rooms: 1,
        registrations: 1,
>>>>>>> 8729dea924f914bd4095c5006208f703549dd0bc
        tournamentParticipants: 2,
        tournamentStages: 1,
        tournamentMatches: 1,
      },
    });
    expect(preview.previewToken).toEqual(expect.any(String));
  }, 30_000);

  it("blocks permanent deletion after a competitive result", async () => {
    const t = createTest();
    const fixture = await seedRoom(t, true);

    await expect(
      t.query(anyApi.tournaments.previewPermanentDelete, {
        adminToken: ADMIN_TOKEN,
        tournamentId: fixture.tournamentId,
      }),
    ).resolves.toMatchObject({
      canDelete: false,
      blockers: expect.arrayContaining([expect.stringContaining("hasil")]),
    });
  }, 30_000);

<<<<<<< HEAD
  it("deletes the tournament instance while preserving the source room and registrations", async () => {
=======
  it("deletes only room and tournament data, preserving catalog and profiles", async () => {
>>>>>>> 8729dea924f914bd4095c5006208f703549dd0bc
    const t = createTest();
    const fixture = await seedRoom(t);
    const preview = await t.query(anyApi.tournaments.previewPermanentDelete, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
    });

    await t.mutation(anyApi.tournaments.deletePermanent, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      previewToken: preview.previewToken,
    });

    const state = await t.run(async (ctx) => ({
      room: await ctx.db.get(fixture.roomId),
      tournament: await ctx.db.get(fixture.tournamentId),
      players: await ctx.db.query("players").collect(),
      catalog: await ctx.db.query("teamCatalog").collect(),
      profile: await ctx.db.get(fixture.profileId),
      participants: await ctx.db.query("tournamentParticipants").collect(),
      stages: await ctx.db.query("tournamentStages").collect(),
      matches: await ctx.db.query("tournamentMatches").collect(),
    }));
<<<<<<< HEAD
    expect(state.room).toMatchObject({ roomCode: "delete-room-draft" });
    expect(state.tournament).toBeNull();
    expect(state.players).toHaveLength(1);
=======
    expect(state.room).toBeNull();
    expect(state.tournament).toBeNull();
    expect(state.players).toEqual([]);
>>>>>>> 8729dea924f914bd4095c5006208f703549dd0bc
    expect(state.catalog).toHaveLength(1);
    expect(state.profile).toMatchObject({ displayName: "Preserved Profile" });
    expect(state.participants).toEqual([]);
    expect(state.stages).toEqual([]);
    expect(state.matches).toEqual([]);

<<<<<<< HEAD
    await t.run(async (ctx) => {
      await ctx.db.insert("players", {
        roomId: fixture.roomId,
        roomCode: "delete-room-draft",
        name: "Registered Player Two",
        nickname: "registered-player-two",
        mainRole: "Flex",
        secondaryRole: "Flex",
        rank: "Mythic",
        status: "Ready",
        isValid: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    });
    const sourcePlayers = await t.run(async (ctx) =>
      ctx.db
        .query("players")
        .withIndex("by_roomId", (q) => q.eq("roomId", fixture.roomId))
        .collect(),
    );

    const recreated = await t.mutation(anyApi.tournaments.create, {
      adminToken: ADMIN_TOKEN,
      roomId: fixture.roomId,
      name: "Recreated Tournament",
      participantMode: "individual",
      teamSize: 1,
      formatPreset: "single_elimination",
    });
    await t.mutation(anyApi.tournaments.syncParticipants, {
      adminToken: ADMIN_TOKEN,
      tournamentId: recreated.tournamentId,
      entries: sourcePlayers.map((player) => ({ sourcePlayerId: player._id, status: "selected" })),
    });
    const recreatedState = await t.run(async (ctx) => ({
      players: await ctx.db.query("players").collect(),
      participants: await ctx.db
        .query("tournamentParticipants")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", recreated.tournamentId))
        .collect(),
    }));
    expect(recreatedState.players).toHaveLength(2);
    expect(recreatedState.participants).toHaveLength(2);

=======
>>>>>>> 8729dea924f914bd4095c5006208f703549dd0bc
    await expect(
      t.mutation(anyApi.tournaments.deletePermanent, {
        adminToken: ADMIN_TOKEN,
        tournamentId: fixture.tournamentId,
        previewToken: preview.previewToken,
      }),
    ).rejects.toThrow("Tournament tidak ditemukan");
  }, 30_000);

  it("keeps archive non-destructive", async () => {
    const t = createTest();
    const fixture = await seedRoom(t);

    await t.mutation(anyApi.rooms.archiveRoom, {
      adminToken: ADMIN_TOKEN,
      id: fixture.roomId,
    });

    const state = await t.run(async (ctx) => ({
      room: await ctx.db.get(fixture.roomId),
      tournament: await ctx.db.get(fixture.tournamentId),
    }));
    expect(state.room).toMatchObject({ status: "Archived" });
    expect(state.tournament).toMatchObject({ status: "draft" });
  }, 30_000);
<<<<<<< HEAD

  it("archives the tournament instance without archiving its source room", async () => {
    const t = createTest();
    const fixture = await seedRoom(t);

    await t.mutation(anyApi.tournaments.transition, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      event: "archive",
    });

    const state = await t.run(async (ctx) => ({
      room: await ctx.db.get(fixture.roomId),
      tournament: await ctx.db.get(fixture.tournamentId),
    }));
    expect(state.tournament).toMatchObject({ status: "archived" });
    expect(state.room).toMatchObject({ status: "Closed", registrationState: "closed" });
  }, 30_000);
=======
>>>>>>> 8729dea924f914bd4095c5006208f703549dd0bc
});
