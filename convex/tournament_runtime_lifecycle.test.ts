import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it, vi } from "vitest";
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

async function seedRoundRobinTournament(t: ReturnType<typeof createTest>) {
  const seeded = await seedPublishedTournament(t);
  const stage2Id = await t.run(async (ctx) => {
    await ctx.db.patch(seeded.tournamentId, { formatPreset: "round_robin_to_single" });
    await ctx.db.patch(seeded.stageId, {
      type: "round_robin",
      name: "Group Round Robin",
      config: JSON.stringify({
        groupCount: 2,
        bestOf: 1,
        pointsWin: 3,
        pointsLoss: 0,
        advancement: { mode: "per_group", topN: 1 },
      }),
    });
    await ctx.db.patch(seeded.participantIds[0], { group: "A" });
    await ctx.db.patch(seeded.participantIds[3], { group: "A" });
    await ctx.db.patch(seeded.participantIds[1], { group: "B" });
    await ctx.db.patch(seeded.participantIds[2], { group: "B" });
    await ctx.db.patch(seeded.match1, {
      group: "A",
      nextMatchKey: undefined,
      nextSlot: undefined,
    });
    await ctx.db.patch(seeded.match2, {
      group: "B",
      nextMatchKey: undefined,
      nextSlot: undefined,
    });
    await ctx.db.delete(seeded.finalMatch);
    return await ctx.db.insert("tournamentStages", {
      tournamentId: seeded.tournamentId,
      order: 2,
      type: "single_elimination",
      name: "Playoff",
      status: "configured",
      config: JSON.stringify({
        groupCount: 1,
        bestOf: 1,
        pointsWin: 3,
        pointsLoss: 0,
        seedingMethod: "standings",
      }),
      sourceStageId: seeded.stageId,
      revision: 1,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  });
  return { ...seeded, stage2Id };
}

describe("tournament runtime lifecycle recovery", () => {
  it("exposes correction capability without making finished scores freely editable", () => {
    expect(
      resolveMatchScoreCapability("ongoing", "active", {
        status: "finished",
        participantAId: "a",
        participantBId: "b",
      }),
    ).toMatchObject({ canEditScore: false, canCorrectScore: true });
    expect(
      resolveMatchScoreCapability("ongoing", "completed", {
        status: "finished",
        participantAId: "a",
        participantBId: "b",
      }),
    ).toMatchObject({ canEditScore: false, canCorrectScore: true });
  });

  it("recognizes the production-shaped published first stage as start-ready", async () => {
    vi.useFakeTimers();
    vi.setSystemTime("2026-08-01T07:00:00.000Z");
    try {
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
    } finally {
      vi.useRealTimers();
    }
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

  it("corrects a finished result atomically and keeps the match finished", async () => {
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

    await expect(
      t.mutation(anyApi.tournaments.correctMatchResult, {
        adminToken: "not-admin",
        matchId: seeded.match1,
        scoreA: 0,
        scoreB: 1,
        reason: "Koreksi hasil dari Matches",
      }),
    ).rejects.toThrow("Akses admin ditolak.");
    await expect(
      t.mutation(anyApi.tournaments.correctMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId: seeded.match1,
        scoreA: -1,
        scoreB: 1,
        reason: "Koreksi hasil dari Matches",
      }),
    ).rejects.toThrow("Score harus bilangan non-negatif");

    await t.mutation(anyApi.tournaments.correctMatchResult, {
      adminToken: ADMIN_TOKEN,
      matchId: seeded.match1,
      scoreA: 0,
      scoreB: 1,
      reason: "Koreksi hasil dari Matches",
    });

    const state = await t.run(async (ctx) => ({
      match: await ctx.db.get(seeded.match1),
      audit: await ctx.db
        .query("auditLogs")
        .withIndex("by_roomId_createdAt", (q) => q.eq("roomId", seeded.roomId))
        .order("desc")
        .first(),
    }));
    expect(state.match).toMatchObject({
      scoreA: 0,
      scoreB: 1,
      winnerParticipantId: seeded.participantIds[3],
      loserParticipantId: seeded.participantIds[0],
      status: "finished",
    });
    expect(state.audit?.action).toBe("tournament.match.correct");
    expect(state.audit?.before).toContain('"scoreA":1');
    expect(state.audit?.after).toContain('"scoreB":1');
  });

  it("corrects a completed final without reopening the tournament and updates champion", async () => {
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
    await t.mutation(anyApi.tournaments.updateMatchResult, {
      adminToken: ADMIN_TOKEN,
      matchId: seeded.finalMatch,
      scoreA: 1,
      scoreB: 0,
    });
    await t.mutation(anyApi.tournaments.correctMatchResult, {
      adminToken: ADMIN_TOKEN,
      matchId: seeded.finalMatch,
      scoreA: 0,
      scoreB: 1,
      reason: "Koreksi hasil dari Matches",
    });
    const state = await t.run(async (ctx) => ({
      tournament: await ctx.db.get(seeded.tournamentId),
      final: await ctx.db.get(seeded.finalMatch),
    }));
    expect(state.tournament).toMatchObject({
      status: "completed",
      championParticipantId: seeded.participantIds[1],
    });
    expect(state.final).toMatchObject({
      scoreA: 0,
      scoreB: 1,
      winnerParticipantId: seeded.participantIds[1],
      status: "finished",
    });
  });

  it("recalculates only the affected group standings and provisional qualifiers", async () => {
    const t = createTest();
    const seeded = await seedRoundRobinTournament(t);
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
    const before = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
    });
    await t.mutation(anyApi.tournaments.correctMatchResult, {
      adminToken: ADMIN_TOKEN,
      matchId: seeded.match1,
      scoreA: 0,
      scoreB: 1,
      reason: "Koreksi hasil dari Matches",
    });
    const after = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
    });
    const beforeGroupB = before.standings.filter((row: { group?: string }) => row.group === "B");
    const afterGroupB = after.standings.filter((row: { group?: string }) => row.group === "B");
    expect(
      after.matches.find((match: { _id: string }) => match._id === seeded.match1),
    ).toMatchObject({
      scoreA: 0,
      scoreB: 1,
      status: "finished",
    });
    expect(after.standings.filter((row: { group?: string }) => row.group === "A")).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ participantId: seeded.participantIds[3], wins: 1, points: 3 }),
        expect.objectContaining({ participantId: seeded.participantIds[0], losses: 1, points: 0 }),
      ]),
    );
    expect(afterGroupB).toEqual(beforeGroupB);
    const advancement = await t.query(anyApi.tournaments.previewAdvancement, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
      stageId: seeded.stageId,
      expectedRevision: 2,
    });
    expect(advancement.qualifierIds).toEqual(
      expect.arrayContaining([seeded.participantIds[3], seeded.participantIds[1]]),
    );
    expect(advancement.qualifierIds).not.toContain(seeded.participantIds[0]);
  });

  it("allows Round Robin correction when another completed match shares participants", async () => {
    const t = createTest();
    const seeded = await seedRoundRobinTournament(t);
    const extraMatch = await t.run(async (ctx) =>
      ctx.db.insert("tournamentMatches", {
        tournamentId: seeded.tournamentId,
        stageId: seeded.stageId,
        matchKey: "rr-extra",
        group: "A",
        round: 2,
        matchNumber: 4,
        participantAId: seeded.participantIds[0],
        participantBId: seeded.participantIds[3],
        status: "scheduled",
        bestOf: 1,
        revision: 1,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      }),
    );
    await t.mutation(anyApi.tournaments.transition, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
      event: "start",
      confirmEarlyStart: true,
    });
    for (const matchId of [seeded.match1, seeded.match2, extraMatch]) {
      await t.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId,
        scoreA: 1,
        scoreB: 0,
      });
    }
    await t.mutation(anyApi.tournaments.correctMatchResult, {
      adminToken: ADMIN_TOKEN,
      matchId: seeded.match1,
      scoreA: 0,
      scoreB: 1,
      reason: "Koreksi hasil dari Matches",
    });
    const corrected = await t.run((ctx) => ctx.db.get(seeded.match1));
    expect(corrected).toMatchObject({ scoreA: 0, scoreB: 1, status: "finished" });
  });

  it("blocks Round Robin correction after the next stage is ready", async () => {
    const t = createTest();
    const seeded = await seedRoundRobinTournament(t);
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
    await t.run((ctx) => ctx.db.patch(seeded.stage2Id, { status: "ready" }));
    await expect(
      t.mutation(anyApi.tournaments.correctMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId: seeded.match1,
        scoreA: 0,
        scoreB: 1,
        reason: "Koreksi hasil dari Matches",
      }),
    ).rejects.toThrow("Klasemen sudah digunakan untuk stage berikutnya");
  });

  it("blocks Round Robin correction after qualifiers are confirmed", async () => {
    const t = createTest();
    const seeded = await seedRoundRobinTournament(t);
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
    await t.run((ctx) =>
      ctx.db.patch(seeded.stage2Id, {
        participantIds: [seeded.participantIds[0], seeded.participantIds[1]],
      }),
    );
    await expect(
      t.mutation(anyApi.tournaments.correctMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId: seeded.match1,
        scoreA: 0,
        scoreB: 1,
        reason: "Koreksi hasil dari Matches",
      }),
    ).rejects.toThrow("Klasemen sudah digunakan untuk stage berikutnya");
  });

  it("blocks a correction whose winner already has a downstream result", async () => {
    const t = createTest();
    const seeded = await seedPublishedTournament(t);
    await t.run(async (ctx) => {
      await ctx.db.insert("tournamentMatches", {
        tournamentId: seeded.tournamentId,
        stageId: seeded.stageId,
        matchKey: "se-third-place",
        bracketSection: "third_place",
        round: 2,
        matchNumber: 4,
        participantAId: seeded.participantIds[1],
        participantBId: seeded.participantIds[2],
        status: "scheduled",
        bestOf: 1,
        revision: 1,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    });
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
    await t.mutation(anyApi.tournaments.updateMatchResult, {
      adminToken: ADMIN_TOKEN,
      matchId: seeded.finalMatch,
      scoreA: 1,
      scoreB: 0,
    });
    await expect(
      t.mutation(anyApi.tournaments.correctMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId: seeded.match1,
        scoreA: 0,
        scoreB: 1,
        reason: "Koreksi hasil dari Matches",
      }),
    ).rejects.toThrow("Reset hasil pertandingan lanjutan terlebih dahulu");
    const final = await t.run((ctx) => ctx.db.get(seeded.finalMatch));
    expect(final).toMatchObject({ scoreA: 1, scoreB: 0, status: "finished" });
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

  it("derives requiresConfirmation from match time, never from lifecycle status alone", () => {
    const futureMatch = resolveTournamentStartReadiness(readyInput);
    expect(futureMatch).toMatchObject({ requiresConfirmation: true });

    const pastMatch = resolveTournamentStartReadiness({
      ...readyInput,
      now: new Date("2026-08-20T00:00:00.000Z").getTime(),
    });
    expect(pastMatch).toMatchObject({ requiresConfirmation: false });

    const noMatchTime = resolveTournamentStartReadiness({
      ...readyInput,
      matchAt: undefined,
    });
    expect(noMatchTime).toMatchObject({ requiresConfirmation: false });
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
