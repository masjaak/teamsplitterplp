import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";

const ADMIN_TOKEN = "tournament-recovery-admin";
const FUTURE_MATCH = "2026-08-17T21:00:00+07:00";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedBase(t: ReturnType<typeof createTest>, deadline = "2026-08-10T23:59:00+07:00") {
  return await t.run(async (ctx) => {
    const now = new Date("2026-08-01T07:00:00.000Z").getTime();
    await ctx.db.insert("adminSessions", {
      token: ADMIN_TOKEN,
      label: "Tournament Recovery Admin",
      expiresAt: now + 365 * 24 * 60 * 60 * 1000,
      createdAt: now,
    });
    const roomId = await ctx.db.insert("rooms", {
      roomCode: "turney17agus",
      title: "TURNAMEN 17 AGUSTUS",
      status: "Open",
      matchTime: "21.00",
      matchAt: FUTURE_MATCH,
      registrationDeadline: "23.59",
      registrationDeadlineAt: deadline,
      maxPlayers: 64,
      closedMessage: "Registration ditutup.",
      timezoneLabel: "WIB",
      createdAt: now,
      updatedAt: now,
    });
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId,
      name: "TURNAMEN 17 AGUSTUS",
      participantMode: "individual",
      teamSize: 1,
      formatPreset: "custom",
      status: "draft",
      revision: 4,
      createdAt: now,
      updatedAt: now,
      createdBy: "Tournament Recovery Admin",
      updatedBy: "Tournament Recovery Admin",
    });
    return { now, roomId, tournamentId };
  });
}

const eliminationConfig = JSON.stringify({
  groupCount: 1,
  bestOf: 1,
  pointsWin: 3,
  pointsLoss: 0,
  advancement: { mode: "overall", topN: 8 },
  seedingMethod: "standings",
});

const roundRobinConfig = JSON.stringify({
  groupCount: 1,
  bestOf: 1,
  pointsWin: 3,
  pointsLoss: 0,
});

describe("Tournament 17 Agustus recovery", () => {
  it("keeps getAdmin readable when a later Round Robin stage has no qualifiers yet", async () => {
    const t = createTest();
    const base = await seedBase(t);
    const stageIds = await t.run(async (ctx) => {
      const stage1 = await ctx.db.insert("tournamentStages", {
        tournamentId: base.tournamentId,
        order: 1,
        type: "single_elimination",
        name: "Stage 1",
        status: "published",
        config: eliminationConfig,
        revision: 4,
        createdAt: base.now,
        updatedAt: base.now,
      });
      const stage2 = await ctx.db.insert("tournamentStages", {
        tournamentId: base.tournamentId,
        order: 2,
        type: "round_robin",
        name: "Stage 2",
        status: "configured",
        config: roundRobinConfig,
        revision: 4,
        createdAt: base.now,
        updatedAt: base.now,
      });
      return [stage1, stage2];
    });

    const detail = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
    });

    expect(detail.tournament.name).toBe("TURNAMEN 17 AGUSTUS");
    expect(detail.standings).toEqual([]);
    await expect(
      t.query(anyApi.tournaments.previewStage, {
        adminToken: ADMIN_TOKEN,
        tournamentId: base.tournamentId,
        stageId: stageIds[1],
        expectedRevision: detail.tournament.revision,
      }),
    ).rejects.toThrow("Stage sebelumnya harus selesai sebelum membuat bracket stage ini.");
  });

  it("separates manual registration close/open from tournament and bracket state", async () => {
    vi.useFakeTimers();
    vi.setSystemTime("2026-08-01T07:00:00.000Z");
    try {
      const t = createTest();
      const base = await seedBase(t);
      const stageId = await t.run(async (ctx) =>
        ctx.db.insert("tournamentStages", {
          tournamentId: base.tournamentId,
          order: 1,
          type: "single_elimination",
          name: "Bracket",
          status: "published",
          config: eliminationConfig,
          revision: 4,
          createdAt: base.now,
          updatedAt: base.now,
        }),
      );

      await t.mutation(anyApi.rooms.closeRegistration, {
        adminToken: ADMIN_TOKEN,
        id: base.roomId,
      });
      await t.mutation(anyApi.rooms.openRegistration, {
        adminToken: ADMIN_TOKEN,
        id: base.roomId,
      });

      const state = await t.run(async (ctx) => ({
        room: await ctx.db.get(base.roomId),
        tournament: await ctx.db.get(base.tournamentId),
        stage: await ctx.db.get(stageId),
      }));
      expect(state.room).toMatchObject({ registrationState: "open" });
      expect(state.tournament).toMatchObject({ status: "draft", revision: 4 });
      expect(state.stage).toMatchObject({ status: "published", revision: 4 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("rejects reopen after its auto-close time until admin updates the deadline", async () => {
    const t = createTest();
    const base = await seedBase(t, "2026-07-30T23:00:00+07:00");
    await t.run(async (ctx) => {
      await ctx.db.patch(base.roomId, {
        registrationState: "closed",
        registrationClosedReason: "deadline",
        registrationAutoCloseAt: "2026-07-30T23:00:00+07:00",
      });
    });

    await expect(
      t.mutation(anyApi.rooms.openRegistration, {
        adminToken: ADMIN_TOKEN,
        id: base.roomId,
      }),
    ).rejects.toThrow("deadline");
  });

  it("auto-close changes registration only at the exact deadline boundary", async () => {
    const t = createTest();
    const base = await seedBase(t, "2020-01-01T00:00:00+07:00");
    const stageId = await t.run(async (ctx) => {
      await ctx.db.patch(base.roomId, {
        registrationState: "open",
        registrationAutoCloseAt: "2020-01-01T00:00:00+07:00",
      });
      return await ctx.db.insert("tournamentStages", {
        tournamentId: base.tournamentId,
        order: 1,
        type: "single_elimination",
        name: "Bracket",
        status: "published",
        config: eliminationConfig,
        revision: 4,
        createdAt: base.now,
        updatedAt: base.now,
      });
    });

    await t.mutation(anyApi.rooms.autoCloseRegistrations, {});
    const state = await t.run(async (ctx) => ({
      room: await ctx.db.get(base.roomId),
      tournament: await ctx.db.get(base.tournamentId),
      stage: await ctx.db.get(stageId),
    }));
    expect(state.room).toMatchObject({
      status: "Open",
      registrationState: "closed",
      registrationClosedReason: "deadline",
    });
    expect(state.tournament).toMatchObject({ status: "draft", revision: 4 });
    expect(state.stage).toMatchObject({ status: "published" });
  });

  it("denies registration and repair mutations without an admin session", async () => {
    const t = createTest();
    const base = await seedBase(t);
    await expect(
      t.mutation(anyApi.rooms.closeRegistration, { adminToken: "invalid", id: base.roomId }),
    ).rejects.toThrow();
    await expect(
      t.mutation(anyApi.tournaments.repairFutureArchivedRoom, {
        adminToken: "invalid",
        tournamentId: base.tournamentId,
        dryRun: true,
      }),
    ).rejects.toThrow();
  });

  it("repairs only an explicitly archived future-event room and preserves tournament data", async () => {
    vi.useFakeTimers();
    vi.setSystemTime("2026-08-01T07:00:00.000Z");
    try {
      const t = createTest();
      const base = await seedBase(t, "2026-07-30T23:00:00+07:00");
      await t.run(async (ctx) => {
        await ctx.db.patch(base.roomId, { status: "Archived", archivedAt: base.now });
      });

      const preview = await t.mutation(anyApi.tournaments.repairFutureArchivedRoom, {
        adminToken: ADMIN_TOKEN,
        tournamentId: base.tournamentId,
        dryRun: true,
      });
      expect(preview).toMatchObject({ repairAction: "restore_future_event", dryRun: true });

      await t.mutation(anyApi.tournaments.repairFutureArchivedRoom, {
        adminToken: ADMIN_TOKEN,
        tournamentId: base.tournamentId,
        dryRun: false,
      });
      const state = await t.run(async (ctx) => ({
        room: await ctx.db.get(base.roomId),
        tournament: await ctx.db.get(base.tournamentId),
      }));
      expect(state.room).toMatchObject({
        status: "Open",
        registrationState: "closed",
        registrationClosedReason: "deadline",
      });
      expect(state.room?.archivedAt).toBeUndefined();
      expect(state.tournament).toMatchObject({ status: "draft", revision: 4 });
    } finally {
      vi.useRealTimers();
    }
  });

  it("replaces generated structure with no results while preserving participants", async () => {
    const t = createTest();
    const base = await seedBase(t);
    const seeded = await t.run(async (ctx) => {
      const participantIds = [];
      for (const displayName of ["Player One", "Player Two"]) {
        participantIds.push(
          await ctx.db.insert("tournamentParticipants", {
            tournamentId: base.tournamentId,
            sourceType: "player",
            displayName,
            status: "selected",
            createdAt: base.now,
            updatedAt: base.now,
          }),
        );
      }
      const stageId = await ctx.db.insert("tournamentStages", {
        tournamentId: base.tournamentId,
        order: 1,
        type: "single_elimination",
        name: "Bracket",
        status: "published",
        config: eliminationConfig,
        participantIds,
        revision: 4,
        createdAt: base.now,
        updatedAt: base.now,
      });
      await ctx.db.insert("tournamentMatches", {
        tournamentId: base.tournamentId,
        stageId,
        matchKey: "M1",
        round: 1,
        matchNumber: 1,
        participantAId: participantIds[0],
        participantBId: participantIds[1],
        status: "scheduled",
        bestOf: 1,
        revision: 4,
        createdAt: base.now,
        updatedAt: base.now,
      });
      return { participantIds };
    });

    const result = await t.mutation(anyApi.tournaments.saveFormat, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
      formatPreset: "single_elimination",
      groupCount: 1,
      topN: 1,
      bestOf: 3,
      finalBestOf: 5,
    });

    expect(result.changed).toBe(true);
    const after = await t.run(async (ctx) => ({
      participants: await ctx.db
        .query("tournamentParticipants")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", base.tournamentId))
        .collect(),
      matches: await ctx.db
        .query("tournamentMatches")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", base.tournamentId))
        .collect(),
    }));
    expect(after.participants.map((row) => row._id)).toEqual(seeded.participantIds);
    expect(after.matches).toEqual([]);
  });

  it("projects canonical profile name and avatar for individual bracket entries", async () => {
    const t = createTest();
    const base = await seedBase(t);
    const stageId = await t.run(async (ctx) => {
      const profileId = await ctx.db.insert("profiles", {
        clerkUserId: "user_recovery",
        displayName: "Canonical Member",
        plpUsername: "canonical.plp",
        whatsappName: "Member",
        ingameNickname: "canonicalign",
        ingameNicknameDisplay: "Canonical IGN",
        mobileLegendId: "123456",
        mainRole: "Mid",
        currentRank: "Mythic",
        memberStatus: "verified_member",
        participationStatus: "active",
        allowNotifications: true,
        calendarConnected: false,
        registrationMode: "solo",
        avatar: "https://cdn.example/avatar.png",
        createdAt: base.now,
        updatedAt: base.now,
      });
      const playerId = await ctx.db.insert("players", {
        roomId: base.roomId,
        roomCode: "turney17agus",
        clerkUserId: "user_recovery",
        name: "Imported Name",
        nickname: "Imported Nickname",
        mainRole: "Midlaner",
        secondaryRole: "",
        rank: "Mythic",
        status: "Ready",
        isValid: true,
        createdAt: base.now,
        updatedAt: base.now,
      });
      const participantId = await ctx.db.insert("tournamentParticipants", {
        tournamentId: base.tournamentId,
        sourceType: "player",
        sourcePlayerId: playerId,
        displayName: "Tim A",
        status: "selected",
        seed: 1,
        createdAt: base.now,
        updatedAt: base.now,
      });
      const stage = await ctx.db.insert("tournamentStages", {
        tournamentId: base.tournamentId,
        order: 1,
        type: "single_elimination",
        name: "Bracket",
        status: "ready",
        config: eliminationConfig,
        participantIds: [participantId],
        revision: 4,
        createdAt: base.now,
        updatedAt: base.now,
      });
      await ctx.db.patch(base.tournamentId, { status: "ready" });
      return stage;
    });

    const bracket = await t.query(anyApi.tournaments.getPublishedBracket, {
      tournamentId: base.tournamentId,
      stageId,
    });
    expect(bracket.participants[0]).toMatchObject({
      participantType: "individual",
      displayName: "Canonical IGN",
      avatarUrl: "https://cdn.example/avatar.png",
    });
    expect(bracket.participants[0].displayName).not.toMatch(/^(Tim|Team) [AB]$/);
  });

  it("regenerates only generated team names and preserves roster, seed, and match references", async () => {
    const t = createTest();
    const base = await seedBase(t);
    await t.run(async (ctx) => {
      await ctx.db.patch(base.tournamentId, { participantMode: "team", teamSize: 5 });
      const playerA = await ctx.db.insert("players", {
        roomId: base.roomId,
        roomCode: "turney17agus",
        name: "Captain Alpha",
        nickname: "Alpha",
        mainRole: "Midlaner",
        secondaryRole: "",
        rank: "Mythic",
        status: "Ready",
        isValid: true,
        teamName: "Team A",
        isCaptain: true,
        createdAt: base.now,
        updatedAt: base.now,
      });
      await ctx.db.insert("players", {
        roomId: base.roomId,
        roomCode: "turney17agus",
        name: "Member Alpha",
        nickname: "MemberA",
        mainRole: "Roamer",
        secondaryRole: "",
        rank: "Mythic",
        status: "Ready",
        isValid: true,
        teamName: "Team A",
        createdAt: base.now + 1,
        updatedAt: base.now,
      });
      const participantId = await ctx.db.insert("tournamentParticipants", {
        tournamentId: base.tournamentId,
        sourceType: "team",
        sourceTeamName: "Team A",
        displayName: "Team A",
        nameSource: "generated",
        status: "selected",
        seed: 7,
        createdAt: base.now,
        updatedAt: base.now,
      });
      const stageId = await ctx.db.insert("tournamentStages", {
        tournamentId: base.tournamentId,
        order: 1,
        type: "single_elimination",
        name: "Bracket",
        status: "configured",
        config: eliminationConfig,
        participantIds: [participantId],
        revision: 4,
        createdAt: base.now,
        updatedAt: base.now,
      });
      await ctx.db.insert("tournamentMatches", {
        tournamentId: base.tournamentId,
        stageId,
        matchKey: "M1",
        round: 1,
        matchNumber: 1,
        participantAId: participantId,
        status: "scheduled",
        bestOf: 1,
        revision: 4,
        createdAt: base.now,
        updatedAt: base.now,
      });
      void playerA;
    });

    const preview = await t.query(anyApi.tournaments.previewTeamNameRegeneration, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
    });
    expect(preview.changes).toEqual([
      expect.objectContaining({ oldName: "Team A", newName: "Tim Alpha" }),
    ]);

    const before = await t.run(async (ctx) => ({
      participant: (await ctx.db.query("tournamentParticipants").collect())[0],
      match: (await ctx.db.query("tournamentMatches").collect())[0],
    }));
    await t.mutation(anyApi.tournaments.regenerateTeamNames, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
    });
    const after = await t.run(async (ctx) => ({
      participant: (await ctx.db.query("tournamentParticipants").collect())[0],
      match: (await ctx.db.query("tournamentMatches").collect())[0],
    }));
    expect(after.participant?.displayName).toBe("Tim Alpha");
    expect(after.participant?.sourceTeamName).toBe(before.participant?.sourceTeamName);
    expect(after.participant?.seed).toBe(before.participant?.seed);
    expect(after.match?.participantAId).toBe(before.match?.participantAId);
  });

  it("keeps catalog identities when syncing generated room teams into a tournament", async () => {
    const t = createTest();
    const base = await seedBase(t);
    await t.run(async (ctx) => {
      await ctx.db.patch(base.tournamentId, { participantMode: "team", teamSize: 5 });
      for (const [index, teamName] of ["Ronda Midlane", "Cicilan Savage"].entries()) {
        await ctx.db.insert("players", {
          roomId: base.roomId,
          roomCode: "turney17agus",
          name: `${teamName} Captain`,
          nickname: `Captain${index}`,
          mainRole: "Midlaner",
          secondaryRole: "",
          rank: "Mythic",
          status: "Ready",
          isValid: true,
          teamName,
          isCaptain: true,
          createdAt: base.now + index,
          updatedAt: base.now,
        });
      }
    });

    await t.mutation(anyApi.tournaments.syncParticipants, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
      entries: [
        { sourceTeamName: "Ronda Midlane", status: "selected" },
        { sourceTeamName: "Cicilan Savage", status: "selected" },
      ],
    });

    const rows = await t.run(async (ctx) =>
      (await ctx.db.query("tournamentParticipants").collect()).sort((a, b) =>
        a.displayName.localeCompare(b.displayName),
      ),
    );
    expect(rows.map((row) => row.displayName)).toEqual(["Cicilan Savage", "Ronda Midlane"]);
    expect(rows.map((row) => row.displayName)).not.toEqual(["Tim Captain0", "Tim Captain1"]);

    const regeneration = await t.query(anyApi.tournaments.previewTeamNameRegeneration, {
      adminToken: ADMIN_TOKEN,
      tournamentId: base.tournamentId,
    });
    expect(regeneration.changes).toEqual([]);
  });
});
