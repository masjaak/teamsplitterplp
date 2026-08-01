import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import {
  resolveMatchScoreCapability,
  resolveTournamentStartReadiness,
} from "./tournament_management_core";

const ADMIN_TOKEN = "runtime-lifecycle-admin";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedPublishedTournament(t: ReturnType<typeof createTest>) {
  return await t.run(async (ctx) => {
    const now = new Date("2026-08-01T07:00:00.000Z").getTime();
    await ctx.db.insert("adminSessions", {
      token: ADMIN_TOKEN,
      label: "Runtime QA Admin",
      expiresAt: now + 365 * 24 * 60 * 60 * 1000,
      createdAt: now,
    });
    const roomId = await ctx.db.insert("rooms", {
      roomCode: "runtime-lifecycle",
      title: "Controlled Runtime Tournament",
      status: "Open",
      registrationState: "closed",
      registrationClosedReason: "manual",
      matchTime: "14.00",
      matchAt: "2026-08-17T14:00:00+07:00",
      registrationDeadline: "16.00",
      registrationDeadlineAt: "2026-08-10T16:00:00+07:00",
      maxPlayers: 4,
      closedMessage: "Registration ditutup.",
      timezoneLabel: "WIB",
      createdAt: now,
      updatedAt: now,
    });
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId,
      name: "Controlled Runtime Tournament",
      participantMode: "individual",
      teamSize: 1,
      formatPreset: "single_elimination",
      status: "ready",
      revision: 2,
      createdAt: now,
      updatedAt: now,
      createdBy: "Runtime QA Admin",
      updatedBy: "Runtime QA Admin",
    });
    const participantIds = [];
    for (let index = 1; index <= 4; index++) {
      const playerId = await ctx.db.insert("players", {
        roomId,
        roomCode: "runtime-lifecycle",
        name: `Player ${index}`,
        nickname: `P${index}`,
        mainRole: "Midlaner",
        secondaryRole: "",
        rank: "Mythic",
        status: "Ready",
        isValid: true,
        createdAt: now + index,
        updatedAt: now,
      });
      participantIds.push(
        await ctx.db.insert("tournamentParticipants", {
          tournamentId,
          sourceType: "player",
          sourcePlayerId: playerId,
          displayName: `Player ${index}`,
          profileUsername: `player-${index}`,
          avatarUrl: `https://example.test/player-${index}.png`,
          identityStatus: "complete",
          status: "selected",
          seed: index,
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
      status: "published",
      config: JSON.stringify({
        groupCount: 1,
        bestOf: 1,
        pointsWin: 3,
        pointsLoss: 0,
        seedingMethod: "manual",
      }),
      participantIds,
      appliedRevision: 1,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    const match1 = await ctx.db.insert("tournamentMatches", {
      tournamentId,
      stageId,
      matchKey: "se-m1",
      round: 1,
      matchNumber: 1,
      participantAId: participantIds[0],
      participantBId: participantIds[3],
      status: "scheduled",
      nextMatchKey: "se-m3",
      nextSlot: "A",
      bestOf: 1,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    const match2 = await ctx.db.insert("tournamentMatches", {
      tournamentId,
      stageId,
      matchKey: "se-m2",
      round: 1,
      matchNumber: 2,
      participantAId: participantIds[1],
      participantBId: participantIds[2],
      status: "scheduled",
      nextMatchKey: "se-m3",
      nextSlot: "B",
      bestOf: 1,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    const finalMatch = await ctx.db.insert("tournamentMatches", {
      tournamentId,
      stageId,
      matchKey: "se-m3",
      round: 2,
      matchNumber: 3,
      status: "scheduled",
      bestOf: 1,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    return { roomId, tournamentId, stageId, participantIds, match1, match2, finalMatch };
  });
}

describe("tournament runtime lifecycle recovery", () => {
  it("recognizes the production-shaped published first stage as start-ready", async () => {
    const t = createTest();
    const seeded = await seedPublishedTournament(t);

    const detail = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
    });
    const health = await t.query(anyApi.tournaments.healthCheck, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
    });

    expect(detail.startReadiness).toMatchObject({
      canStart: true,
      blockers: [],
      tournamentState: "ready",
      firstStageState: "published",
      activeRevision: 1,
      participantCount: 4,
      matchCount: 3,
      playableMatchCount: 2,
      requiresConfirmation: true,
    });
    expect(health.startReadiness).toEqual(detail.startReadiness);
    expect(
      health.issues.filter((issue: { severity: string }) => issue.severity === "critical"),
    ).toEqual([]);
  });

  it("starts atomically, preserves bracket/participants, and is idempotent", async () => {
    const t = createTest();
    const seeded = await seedPublishedTournament(t);
    const before = await t.run(async (ctx) => ({
      participants: await ctx.db.query("tournamentParticipants").collect(),
      matches: await ctx.db.query("tournamentMatches").collect(),
    }));

    const first = await t.mutation(anyApi.tournaments.transition, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
      event: "start",
      confirmEarlyStart: true,
    });
    const repeated = await t.mutation(anyApi.tournaments.transition, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
      event: "start",
      confirmEarlyStart: true,
    });
    const after = await t.run(async (ctx) => ({
      tournament: await ctx.db.get(seeded.tournamentId),
      stage: await ctx.db.get(seeded.stageId),
      participants: await ctx.db.query("tournamentParticipants").collect(),
      matches: await ctx.db.query("tournamentMatches").collect(),
    }));

    expect(first).toMatchObject({ status: "ongoing", idempotent: false });
    expect(repeated).toMatchObject({ status: "ongoing", idempotent: true });
    expect(after.tournament).toMatchObject({ status: "ongoing", activeStageId: seeded.stageId });
    expect(after.tournament?.startedAt).toEqual(expect.any(Number));
    expect(after.stage?.status).toBe("active");
    expect(after.participants.map((row) => row._id)).toEqual(
      before.participants.map((row) => row._id),
    );
    expect(after.matches.map((row) => row._id)).toEqual(before.matches.map((row) => row._id));
  });

  it("gates score before start, then persists winner and advances reactively", async () => {
    const t = createTest();
    const seeded = await seedPublishedTournament(t);

    await expect(
      t.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId: seeded.match1,
        scoreA: 1,
        scoreB: 0,
      }),
    ).rejects.toThrow("Mulai tournament terlebih dahulu untuk mengisi score.");

    const beforeStart = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
    });
    expect(
      beforeStart.matches.find((match: { _id: string }) => match._id === seeded.match1)
        .scoreCapability,
    ).toMatchObject({
      canEditScore: false,
      reason: "Mulai tournament terlebih dahulu untuk mengisi score.",
    });

    await t.mutation(anyApi.tournaments.transition, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
      event: "start",
      confirmEarlyStart: true,
    });
    await t.mutation(anyApi.tournaments.updateMatchResult, {
      adminToken: ADMIN_TOKEN,
      matchId: seeded.match1,
      scoreA: 1,
      scoreB: 0,
    });

    const member = await t.query(anyApi.tournaments.getPublishedBracketForRoom, {
      roomCode: "runtime-lifecycle",
    });
    const source = member.matches.find((match: { _id: string }) => match._id === seeded.match1);
    const destination = member.matches.find(
      (match: { _id: string }) => match._id === seeded.finalMatch,
    );
    expect(source).toMatchObject({
      scoreA: 1,
      scoreB: 0,
      winnerParticipantId: seeded.participantIds[0],
      status: "finished",
    });
    expect(destination).toMatchObject({ participantAId: seeded.participantIds[0] });
  });

  it("shows a published bracket before start and excludes private/admin data", async () => {
    const t = createTest();
    const seeded = await seedPublishedTournament(t);
    const member = await t.query(anyApi.tournaments.getPublishedBracketForRoom, {
      roomCode: "runtime-lifecycle",
    });

    expect(member).toMatchObject({
      state: "published",
      roomId: seeded.roomId,
      tournament: { _id: seeded.tournamentId, status: "ready" },
      activeRevision: 1,
    });
    expect(member.participants).toHaveLength(4);
    expect(member.matches).toHaveLength(3);
    expect(JSON.stringify(member)).not.toMatch(/email|phone|clerkUserId|adminToken|moderation/i);
  });

  it("rejects unauthorized score mutation and invalid scores", async () => {
    const t = createTest();
    const seeded = await seedPublishedTournament(t);
    await t.mutation(anyApi.tournaments.transition, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
      event: "start",
      confirmEarlyStart: true,
    });
    await expect(
      t.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken: "not-admin",
        matchId: seeded.match1,
        scoreA: 1,
        scoreB: 0,
      }),
    ).rejects.toThrow("Akses admin ditolak.");
    await expect(
      t.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId: seeded.match1,
        scoreA: -1,
        scoreB: 0,
      }),
    ).rejects.toThrow("Score harus bilangan non-negatif");
    await expect(
      t.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId: seeded.match1,
        scoreA: 0,
        scoreB: 0,
      }),
    ).rejects.toThrow("tidak boleh seri");
  });

  it("completes the final, records the champion, and keeps repeated result idempotent", async () => {
    const t = createTest();
    const seeded = await seedPublishedTournament(t);
    await t.mutation(anyApi.tournaments.transition, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
      event: "start",
      confirmEarlyStart: true,
    });
    for (const matchId of [seeded.match1, seeded.match2]) {
      await t.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId,
        scoreA: 1,
        scoreB: 0,
      });
    }
    const final = await t.mutation(anyApi.tournaments.updateMatchResult, {
      adminToken: ADMIN_TOKEN,
      matchId: seeded.finalMatch,
      scoreA: 1,
      scoreB: 0,
    });
    const repeated = await t.mutation(anyApi.tournaments.updateMatchResult, {
      adminToken: ADMIN_TOKEN,
      matchId: seeded.finalMatch,
      scoreA: 1,
      scoreB: 0,
    });
    const state = await t.run(async (ctx) => ({
      tournament: await ctx.db.get(seeded.tournamentId),
      stage: await ctx.db.get(seeded.stageId),
    }));

    expect(final).toMatchObject({ completed: true, tournamentCompleted: true, idempotent: false });
    expect(repeated).toMatchObject({ completed: true, idempotent: true });
    expect(state.stage?.status).toBe("completed");
    expect(state.tournament).toMatchObject({
      status: "completed",
      championParticipantId: seeded.participantIds[0],
      completedAt: expect.any(Number),
    });
  });

  it("corrects an unfinished downstream slot without leaving the old winner behind", async () => {
    const t = createTest();
    const seeded = await seedPublishedTournament(t);
    await t.mutation(anyApi.tournaments.transition, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
      event: "start",
      confirmEarlyStart: true,
    });
    await t.mutation(anyApi.tournaments.updateMatchResult, {
      adminToken: ADMIN_TOKEN,
      matchId: seeded.match1,
      scoreA: 1,
      scoreB: 0,
    });
    await t.mutation(anyApi.tournaments.correctMatchResult, {
      adminToken: ADMIN_TOKEN,
      matchId: seeded.match1,
      scoreA: 0,
      scoreB: 1,
      reason: "Score admin salah input",
    });
    const state = await t.run(async (ctx) => ({
      source: await ctx.db.get(seeded.match1),
      destination: await ctx.db.get(seeded.finalMatch),
      oldWinner: await ctx.db.get(seeded.participantIds[0]),
      newWinner: await ctx.db.get(seeded.participantIds[3]),
    }));

    expect(state.source).toMatchObject({
      scoreA: 0,
      scoreB: 1,
      winnerParticipantId: seeded.participantIds[3],
    });
    expect(state.destination?.participantAId).toBe(seeded.participantIds[3]);
    expect(state.oldWinner?.eliminatedAt).toEqual(expect.any(Number));
    expect(state.newWinner?.eliminatedAt).toBeUndefined();
  });

  it("makes a newly published linked-room bracket discoverable without manual sync", async () => {
    const t = createTest();
    const seeded = await seedPublishedTournament(t);
    await t.run(async (ctx) => {
      await ctx.db.patch(seeded.tournamentId, { status: "draft" });
      await ctx.db.patch(seeded.stageId, { status: "ready" });
    });
    const before = await t.query(anyApi.tournaments.getPublishedBracketForRoom, {
      roomCode: "runtime-lifecycle",
    });
    expect(before).toMatchObject({ state: "unpublished" });

    await t.mutation(anyApi.tournaments.publishStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
      stageId: seeded.stageId,
      expectedRevision: 2,
    });
    const after = await t.query(anyApi.tournaments.getPublishedBracketForRoom, {
      roomCode: "runtime-lifecycle",
    });
    expect(after).toMatchObject({ state: "published", activeRevision: 1 });
    expect(after.matches).toHaveLength(3);
  });

  it("never falls back to a stale published tournament when a newer room tournament exists", async () => {
    const t = createTest();
    const seeded = await seedPublishedTournament(t);
    await t.run(async (ctx) => {
      await ctx.db.insert("tournaments", {
        roomId: seeded.roomId,
        name: "New Room Tournament",
        participantMode: "individual",
        teamSize: 1,
        formatPreset: "single_elimination",
        status: "draft",
        revision: 1,
        createdAt: Date.now() + 1,
        updatedAt: Date.now() + 1,
        createdBy: "Runtime QA Admin",
        updatedBy: "Runtime QA Admin",
      });
    });

    const member = await t.query(anyApi.tournaments.getPublishedBracketForRoom, {
      roomCode: "runtime-lifecycle",
    });
    expect(member).toMatchObject({
      state: "unpublished",
      tournament: { name: "New Room Tournament" },
    });
  });
});

describe("canonical tournament runtime state machines", () => {
  const readyInput = {
    tournamentState: "ready",
    registrationState: "closed",
    participantMode: "individual" as const,
    matchAt: "2026-08-17T14:00:00+07:00",
    now: new Date("2026-08-01T07:00:00.000Z").getTime(),
    firstStage: {
      id: "stage-1",
      status: "published",
      participantIds: ["p1", "p2"],
      appliedRevision: 7,
    },
    participants: [
      { id: "p1", sourcePlayerId: "player-1", status: "selected" },
      { id: "p2", sourcePlayerId: "player-2", status: "selected" },
    ],
    matches: [
      {
        id: "m1",
        round: 1,
        status: "scheduled",
        participantAId: "p1",
        participantBId: "p2",
        revision: 7,
      },
    ],
  };

  it("documents readiness transitions and rejects each invalid guard", () => {
    expect(resolveTournamentStartReadiness(readyInput)).toMatchObject({
      canStart: true,
      blockers: [],
      warnings: ["Jadwal tournament belum tiba. Tetap mulai sekarang?"],
    });
    expect(
      resolveTournamentStartReadiness({ ...readyInput, firstStage: undefined }).blockers,
    ).toContain("Stage pertama belum tersedia.");
    expect(
      resolveTournamentStartReadiness({
        ...readyInput,
        firstStage: { ...readyInput.firstStage, status: "ready" },
      }).blockers,
    ).toContain("Bracket stage pertama belum dipublikasikan.");
    expect(
      resolveTournamentStartReadiness({
        ...readyInput,
        matches: [{ ...readyInput.matches[0], revision: 6 }],
      }).blockers,
    ).toContain("Revision bracket dan match tidak konsisten.");
    expect(
      resolveTournamentStartReadiness({
        ...readyInput,
        matches: [{ ...readyInput.matches[0], participantBId: undefined }],
      }).blockers,
    ).toContain("First round memiliki entrant yang belum resolved.");
  });

  it("does not require future-round qualifiers before round one starts", () => {
    const result = resolveTournamentStartReadiness({
      ...readyInput,
      matches: [
        readyInput.matches[0],
        {
          id: "m2",
          round: 2,
          status: "scheduled",
          participantAId: undefined,
          participantBId: undefined,
          revision: 7,
        },
      ],
    });
    expect(result).toMatchObject({ canStart: true, playableMatchCount: 1 });
  });

  it("documents score capability transitions", () => {
    const scheduled = {
      status: "scheduled",
      participantAId: "p1",
      participantBId: "p2",
    };
    expect(resolveMatchScoreCapability("ready", "published", scheduled)).toMatchObject({
      canEditScore: false,
      reason: "Mulai tournament terlebih dahulu untuk mengisi score.",
    });
    expect(resolveMatchScoreCapability("ongoing", "active", scheduled)).toMatchObject({
      canEditScore: true,
    });
    expect(
      resolveMatchScoreCapability("ongoing", "active", {
        ...scheduled,
        participantBId: undefined,
      }),
    ).toMatchObject({ canEditScore: false, reason: "Participant match belum lengkap." });
    expect(
      resolveMatchScoreCapability("ongoing", "active", { ...scheduled, status: "bye" }),
    ).toMatchObject({ canEditScore: false, reason: "Match BYE tidak memerlukan score." });
  });
});
