import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import type { Id } from "./_generated/dataModel";
import { describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestSuperadmin } from "./test_admin_helpers";
import { buildDoubleEliminationStructure } from "./double_elim_builder";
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
    await createTestSuperadmin(ctx, ADMIN_TOKEN, { now });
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

async function seedDoubleEliminationResetTournament(t: ReturnType<typeof createTest>) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    await createTestSuperadmin(ctx, ADMIN_TOKEN, { now });
    const roomId = await ctx.db.insert("rooms", {
      roomCode: "runtime-grand-final-reset",
      title: "Grand Final Reset Runtime Test",
      status: "Open",
      registrationState: "closed",
      registrationClosedReason: "manual",
      matchTime: "20.00",
      registrationDeadline: "16.00",
      maxPlayers: 20,
      closedMessage: "Registration ditutup.",
      timezoneLabel: "WIB",
      createdAt: now,
      updatedAt: now,
    });
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId,
      name: "Grand Final Reset Runtime Test",
      participantMode: "team",
      teamSize: 5,
      formatPreset: "double_elimination",
      status: "ongoing",
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: "Runtime QA Admin",
      updatedBy: "Runtime QA Admin",
    });
    const participantIds = [];
    for (let index = 1; index <= 4; index++) {
      participantIds.push(
        await ctx.db.insert("tournamentParticipants", {
          tournamentId,
          sourceType: "team",
          sourceTeamName: `Team ${index}`,
          displayName: `Team ${index}`,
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
      type: "double_elimination",
      name: "Double Elimination",
      status: "active",
      config: JSON.stringify({
        groupCount: 1,
        bestOf: 1,
        finalBestOf: 3,
        pointsWin: 3,
        pointsLoss: 0,
        grandFinalReset: true,
      }),
      participantIds,
      appliedRevision: 1,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    const structure = buildDoubleEliminationStructure(participantIds.map(String), true);
    const keyByNumber = new Map(
      structure.matches.map((match) => [
        match.matchNumber,
        match.isGrandFinalReset ? "de-gf-reset" : `de-m${match.matchNumber}`,
      ]),
    );
    const participantIdByString = new Map(participantIds.map((id) => [String(id), id]));
    const matchIds: Record<string, Id<"tournamentMatches">> = {};
    for (const match of structure.matches) {
      const matchKey = keyByNumber.get(match.matchNumber)!;
      matchIds[matchKey] = await ctx.db.insert("tournamentMatches", {
        tournamentId,
        stageId,
        matchKey,
        bracketSection: match.section,
        round: match.round,
        matchNumber: match.matchNumber,
        participantAId: match.teamA ? participantIdByString.get(match.teamA) : undefined,
        participantBId: match.teamB ? participantIdByString.get(match.teamB) : undefined,
        status: match.isGrandFinalReset ? "conditional" : "scheduled",
        scheduledAt: undefined,
        nextMatchKey:
          match.nextMatchNumber === undefined ? undefined : keyByNumber.get(match.nextMatchNumber),
        nextSlot: match.nextSlot,
        loserNextMatchKey:
          match.loserNextMatchNumber === undefined
            ? undefined
            : keyByNumber.get(match.loserNextMatchNumber),
        loserNextSlot: match.loserNextSlot,
        bestOf: match.section === "grand_final" ? 3 : 1,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      });
    }
    return {
      roomId,
      tournamentId,
      stageId,
      participantIds,
      matchIds,
      resetScheduledAt: now + 3_600_000,
    };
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

  it("starts a registration-closed tournament with its published first stage without changing matches", async () => {
    const t = createTest();
    const seeded = await seedPublishedTournament(t);
    await t.run(async (ctx) => ctx.db.patch(seeded.tournamentId, { status: "registration_closed" }));
    const before = await t.run(async (ctx) => Promise.all([seeded.match1, seeded.match2, seeded.finalMatch].map((id) => ctx.db.get(id))));
    await t.mutation(anyApi.tournaments.transition, { adminToken: ADMIN_TOKEN, tournamentId: seeded.tournamentId, event: "mark_ready" });
    const started = await t.mutation(anyApi.tournaments.transition, { adminToken: ADMIN_TOKEN, tournamentId: seeded.tournamentId, event: "start", confirmEarlyStart: true });
    expect(started).toMatchObject({ status: "ongoing", activeStageId: seeded.stageId });
    const repeated = await t.mutation(anyApi.tournaments.transition, { adminToken: ADMIN_TOKEN, tournamentId: seeded.tournamentId, event: "start" });
    expect(repeated).toMatchObject({ idempotent: true, startedAt: started.startedAt });
    const after = await t.run(async (ctx) => ({ tournament: await ctx.db.get(seeded.tournamentId), stage: await ctx.db.get(seeded.stageId), matches: await Promise.all([seeded.match1, seeded.match2, seeded.finalMatch].map((id) => ctx.db.get(id))) }));
    expect(after.tournament).toMatchObject({ status: "ongoing", activeStageId: seeded.stageId });
    expect(after.stage).toMatchObject({ status: "active" });
    expect(after.matches).toEqual(before);
    const detail = await t.query(anyApi.tournaments.getAdmin, { adminToken: ADMIN_TOKEN, tournamentId: seeded.tournamentId });
    expect(detail.matches.find((match: { _id: string }) => match._id === seeded.match1)?.scoreCapability.canEditScore).toBe(true);
  });

  it("archives with prior lifecycle state and restores without changing results or entrants", async () => {
    const t = createTest();
    const seeded = await seedPublishedTournament(t);
    await t.run((ctx) =>
      ctx.db.patch(seeded.tournamentId, { registrationPolicy: "solo_v2", status: "draft" }),
    );
    const before = await t.run(async (ctx) => ({
      participants: await ctx.db.query("tournamentParticipants").collect(),
      matches: await ctx.db.query("tournamentMatches").collect(),
    }));
    await expect(
      t.mutation(anyApi.tournaments.transition, {
        adminToken: ADMIN_TOKEN,
        tournamentId: seeded.tournamentId,
        event: "archive",
      }),
    ).resolves.toMatchObject({ status: "archived" });
    await expect(t.run((ctx) => ctx.db.get(seeded.tournamentId))).resolves.toMatchObject({
      status: "archived",
      archivedFromStatus: "draft",
    });
    await expect(
      t.query(anyApi.tournaments.getAdmin, {
        adminToken: ADMIN_TOKEN,
        tournamentId: seeded.tournamentId,
      }),
    ).resolves.toMatchObject({
      tournament: { status: "archived", archivedFromStatus: "draft" },
    });
    await expect(
      t.mutation(anyApi.tournaments.transition, {
        adminToken: ADMIN_TOKEN,
        tournamentId: seeded.tournamentId,
        event: "restore",
      }),
    ).resolves.toMatchObject({ status: "draft" });
    const after = await t.run(async (ctx) => ({
      tournament: await ctx.db.get(seeded.tournamentId),
      participants: await ctx.db.query("tournamentParticipants").collect(),
      matches: await ctx.db.query("tournamentMatches").collect(),
    }));
    expect(after.tournament).toMatchObject({ status: "draft" });
    expect(after.tournament?.archivedAt).toBeUndefined();
    expect(after.tournament?.archivedFromStatus).toBeUndefined();
    expect(after.participants).toEqual(before.participants);
    expect(after.matches).toEqual(before.matches);
  });

  it("fails closed when an archived legacy tournament has no recorded restore state", async () => {
    const t = createTest();
    const seeded = await seedPublishedTournament(t);
    await t.run((ctx) => ctx.db.patch(seeded.tournamentId, { status: "archived" }));
    await expect(
      t.mutation(anyApi.tournaments.transition, {
        adminToken: ADMIN_TOKEN,
        tournamentId: seeded.tournamentId,
        event: "restore",
      }),
    ).rejects.toThrow("Status asal sebelum archive tidak tersedia");
  });

  it("requires a current result revision for a solo_v2 score editor and rejects stale submissions", async () => {
    const t = createTest();
    const seeded = await seedPublishedTournament(t);
    await t.run((ctx) => ctx.db.patch(seeded.tournamentId, { registrationPolicy: "solo_v2" }));
    await t.mutation(anyApi.tournaments.transition, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
      event: "start",
      confirmEarlyStart: true,
    });
    await expect(
      t.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId: seeded.match1,
        scoreA: 1,
        scoreB: 0,
      }),
    ).rejects.toThrow("Revision hasil match wajib");
    await t.mutation(anyApi.tournaments.updateMatchResult, {
      adminToken: ADMIN_TOKEN,
      matchId: seeded.match1,
      scoreA: 1,
      scoreB: 0,
      expectedResultRevision: 0,
    });
    const finalBefore = await t.run((ctx) => ctx.db.get(seeded.finalMatch));
    await expect(
      t.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId: seeded.match1,
        scoreA: 0,
        scoreB: 1,
        expectedResultRevision: 0,
      }),
    ).rejects.toThrow("Hasil match berubah");
    await expect(t.run((ctx) => ctx.db.get(seeded.match1))).resolves.toMatchObject({
      scoreA: 1,
      scoreB: 0,
      resultRevision: 1,
    });
    await expect(t.run((ctx) => ctx.db.get(seeded.finalMatch))).resolves.toEqual(finalBefore);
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

  describe("Double Elimination Grand Final Reset transitions", () => {
    async function playToGrandFinal(
      t: ReturnType<typeof createTest>,
      matchIds: Record<string, Id<"tournamentMatches">>,
    ) {
      for (const matchKey of ["de-m1", "de-m2", "de-m3", "de-m4", "de-m5"]) {
        await t.mutation(anyApi.tournaments.updateMatchResult, {
          adminToken: ADMIN_TOKEN,
          matchId: matchIds[matchKey],
          scoreA: 1,
          scoreB: 0,
        });
      }
    }

    it("completes after an Upper Champion win and keeps the reset as not required", async () => {
      const t = createTest();
      const seeded = await seedDoubleEliminationResetTournament(t);
      await playToGrandFinal(t, seeded.matchIds);

      const result = await t.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId: seeded.matchIds["de-m6"],
        scoreA: 2,
        scoreB: 0,
      });
      const state = await t.run(async (ctx) => ({
        tournament: await ctx.db.get(seeded.tournamentId),
        stage: await ctx.db.get(seeded.stageId),
        final: await ctx.db.get(seeded.matchIds["de-m6"]),
        reset: await ctx.db.get(seeded.matchIds["de-gf-reset"]),
        matches: await ctx.db
          .query("tournamentMatches")
          .withIndex("by_stageId", (q) => q.eq("stageId", seeded.stageId))
          .collect(),
      }));

      await expect(
        t.mutation(anyApi.tournaments.updateMatchResult, {
          adminToken: ADMIN_TOKEN,
          matchId: seeded.matchIds["de-gf-reset"],
          scoreA: 0,
          scoreB: 2,
          confirmEarlyStart: true,
        }),
      ).rejects.toThrow("Grand Final Reset tidak diperlukan");
      expect(result).toMatchObject({
        completed: true,
        tournamentCompleted: true,
        idempotent: false,
      });
      expect(state.tournament).toMatchObject({
        status: "completed",
        championParticipantId: seeded.participantIds[0],
      });
      expect(state.stage?.status).toBe("completed");
      expect(state.final).toMatchObject({ scoreA: 2, scoreB: 0, status: "finished" });
      expect(state.reset?.status).toBe("not_required");
      expect(state.reset?.scheduledAt).toBeUndefined();
      expect(state.reset?.scoreA).toBeUndefined();
      expect(state.matches).toHaveLength(7);
    });

    it("activates the mandatory reset after a Lower Champion win and only completes on the reset result", async () => {
      const t = createTest();
      const seeded = await seedDoubleEliminationResetTournament(t);
      await t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
        adminToken: ADMIN_TOKEN,
        tournamentId: seeded.tournamentId,
        matchId: seeded.matchIds["de-gf-reset"],
        scheduledAt: seeded.resetScheduledAt,
      });
      await expect(
        t.mutation(anyApi.tournaments.updateMatchResult, {
          adminToken: ADMIN_TOKEN,
          matchId: seeded.matchIds["de-gf-reset"],
          scoreA: 2,
          scoreB: 0,
          confirmEarlyStart: true,
        }),
      ).rejects.toThrow("Grand Final Reset belum diaktifkan");
      await playToGrandFinal(t, seeded.matchIds);

      const grandFinal1 = await t.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId: seeded.matchIds["de-m6"],
        scoreA: 0,
        scoreB: 2,
      });
      let state = await t.run(async (ctx) => ({
        tournament: await ctx.db.get(seeded.tournamentId),
        stage: await ctx.db.get(seeded.stageId),
        final: await ctx.db.get(seeded.matchIds["de-m6"]),
        reset: await ctx.db.get(seeded.matchIds["de-gf-reset"]),
        latestAudit: await ctx.db
          .query("auditLogs")
          .withIndex("by_roomId_createdAt", (q) => q.eq("roomId", seeded.roomId))
          .order("desc")
          .first(),
      }));

      expect(grandFinal1).toMatchObject({ completed: false, tournamentCompleted: false });
      expect(state.tournament?.status).toBe("ongoing");
      expect(state.tournament?.championParticipantId).toBeUndefined();
      expect(state.stage?.status).toBe("active");
      expect(state.final).toMatchObject({ scoreA: 0, scoreB: 2, status: "finished" });
      expect(state.reset).toMatchObject({
        status: "scheduled",
        scheduledAt: seeded.resetScheduledAt,
      });
      expect(JSON.parse(state.latestAudit?.after ?? "{}")).toMatchObject({
        matchKey: "de-m6",
        grandFinalResetStatus: "activated",
      });
      expect(new Set([state.reset?.participantAId, state.reset?.participantBId])).toEqual(
        new Set([seeded.participantIds[0], seeded.participantIds[1]]),
      );

      await expect(
        t.mutation(anyApi.tournaments.transition, {
          adminToken: ADMIN_TOKEN,
          tournamentId: seeded.tournamentId,
          event: "complete",
        }),
      ).rejects.toThrow("Semua stage harus selesai");
      await expect(
        t.mutation(anyApi.tournaments.updateMatchResult, {
          adminToken: ADMIN_TOKEN,
          matchId: seeded.matchIds["de-gf-reset"],
          scoreA: 1,
          scoreB: 0,
          confirmEarlyStart: true,
        }),
      ).rejects.toThrow("best-of-3 harus mencapai 2");

      const resetResult = await t.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId: seeded.matchIds["de-gf-reset"],
        scoreA: 2,
        scoreB: 0,
        confirmEarlyStart: true,
      });
      state = await t.run(async (ctx) => ({
        tournament: await ctx.db.get(seeded.tournamentId),
        stage: await ctx.db.get(seeded.stageId),
        final: await ctx.db.get(seeded.matchIds["de-m6"]),
        reset: await ctx.db.get(seeded.matchIds["de-gf-reset"]),
        matches: await ctx.db
          .query("tournamentMatches")
          .withIndex("by_stageId", (q) => q.eq("stageId", seeded.stageId))
          .collect(),
        latestAudit: await ctx.db
          .query("auditLogs")
          .withIndex("by_roomId_createdAt", (q) => q.eq("roomId", seeded.roomId))
          .order("desc")
          .first(),
      }));

      expect(resetResult).toMatchObject({ completed: true, tournamentCompleted: true });
      expect(state.tournament).toMatchObject({
        status: "completed",
        championParticipantId: seeded.participantIds[1],
      });
      expect(state.stage?.status).toBe("completed");
      expect(state.final).toMatchObject({ scoreA: 0, scoreB: 2, status: "finished" });
      expect(state.reset).toMatchObject({
        scoreA: 2,
        scoreB: 0,
        status: "finished",
        scheduledAt: seeded.resetScheduledAt,
      });
      expect(state.matches).toHaveLength(7);
    });

    it("previews and confirms a GF1 correction that activates reset without erasing final or schedule", async () => {
      const t = createTest();
      const seeded = await seedDoubleEliminationResetTournament(t);
      await t.run((ctx) =>
        ctx.db.patch(seeded.matchIds["de-gf-reset"], {
          scheduledAt: seeded.resetScheduledAt,
          scheduleSource: "manual",
          scheduleRevision: 1,
        }),
      );
      await playToGrandFinal(t, seeded.matchIds);
      await t.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId: seeded.matchIds["de-m6"],
        scoreA: 2,
        scoreB: 0,
      });
      const args = {
        adminToken: ADMIN_TOKEN,
        matchId: seeded.matchIds["de-m6"],
        scoreA: 0,
        scoreB: 2,
      };
      const before = await t.run((ctx) => ctx.db.get(seeded.matchIds["de-gf-reset"]));
      const preview = await t.query(anyApi.tournaments.previewMatchCorrection, args);
      expect(preview).toMatchObject({
        canApply: true,
        resetImpact: "activate",
        tournamentStatusAfter: "ongoing",
      });
      await expect(t.run((ctx) => ctx.db.get(seeded.matchIds["de-gf-reset"]))).resolves.toEqual(
        before,
      );
      await t.mutation(anyApi.tournaments.correctMatchResult, {
        ...args,
        reason: "Score verified by referee",
        confirmResetImpact: true,
        expectedRevision: preview.expectedRevision,
        previewFingerprint: preview.fingerprint,
      });
      const after = await t.run(async (ctx) => ({
        tournament: await ctx.db.get(seeded.tournamentId),
        stage: await ctx.db.get(seeded.stageId),
        final: await ctx.db.get(seeded.matchIds["de-m6"]),
        reset: await ctx.db.get(seeded.matchIds["de-gf-reset"]),
      }));
      expect(after.tournament).toMatchObject({ status: "ongoing" });
      expect(after.tournament?.championParticipantId).toBeUndefined();
      expect(after.stage?.status).toBe("active");
      expect(after.final).toMatchObject({ status: "finished", scoreA: 0, scoreB: 2 });
      expect(after.reset).toMatchObject({
        status: "scheduled",
        scheduledAt: seeded.resetScheduledAt,
        participantAId: after.final?.winnerParticipantId,
        participantBId: after.final?.loserParticipantId,
      });
    });
    it("confirms an unplayed reset is not required after correcting GF1 to Upper champion win", async () => {
      const t = createTest();
      const seeded = await seedDoubleEliminationResetTournament(t);
      await t.run((ctx) =>
        ctx.db.patch(seeded.matchIds["de-gf-reset"], {
          scheduledAt: seeded.resetScheduledAt,
          scheduleSource: "manual",
          scheduleRevision: 1,
        }),
      );
      await playToGrandFinal(t, seeded.matchIds);
      await t.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId: seeded.matchIds["de-m6"],
        scoreA: 0,
        scoreB: 2,
      });
      const args = {
        adminToken: ADMIN_TOKEN,
        matchId: seeded.matchIds["de-m6"],
        scoreA: 2,
        scoreB: 0,
      };
      const preview = await t.query(anyApi.tournaments.previewMatchCorrection, args);
      expect(preview.resetImpact).toBe("not_required");
      await t.mutation(anyApi.tournaments.correctMatchResult, {
        ...args,
        reason: "Referee correction",
        confirmResetImpact: true,
        expectedRevision: preview.expectedRevision,
        previewFingerprint: preview.fingerprint,
      });
      const after = await t.run(async (ctx) => ({
        tournament: await ctx.db.get(seeded.tournamentId),
        final: await ctx.db.get(seeded.matchIds["de-m6"]),
        reset: await ctx.db.get(seeded.matchIds["de-gf-reset"]),
      }));
      expect(after.tournament).toMatchObject({
        status: "completed",
        championParticipantId: after.final?.winnerParticipantId,
      });
      expect(after.reset).toMatchObject({
        status: "not_required",
        scheduledAt: seeded.resetScheduledAt,
      });
    });
    it("blocks stale impact confirmations and preserves an already played reset", async () => {
      const t = createTest();
      const seeded = await seedDoubleEliminationResetTournament(t);
      await playToGrandFinal(t, seeded.matchIds);
      await t.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId: seeded.matchIds["de-m6"],
        scoreA: 0,
        scoreB: 2,
      });
      const args = {
        adminToken: ADMIN_TOKEN,
        matchId: seeded.matchIds["de-m6"],
        scoreA: 2,
        scoreB: 0,
      };
      const preview = await t.query(anyApi.tournaments.previewMatchCorrection, args);
      await t.run((ctx) =>
        ctx.db.patch(seeded.matchIds["de-gf-reset"], {
          scheduledAt: seeded.resetScheduledAt + 3600000,
        }),
      );
      await expect(
        t.mutation(anyApi.tournaments.correctMatchResult, {
          ...args,
          reason: "Correction",
          confirmResetImpact: true,
          expectedRevision: preview.expectedRevision,
          previewFingerprint: preview.fingerprint,
        }),
      ).rejects.toThrow("Preview dampak sudah berubah");
      await t.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId: seeded.matchIds["de-gf-reset"],
        scoreA: 2,
        scoreB: 0,
        confirmEarlyStart: true,
      });
      const played = await t.query(anyApi.tournaments.previewMatchCorrection, args);
      expect(played).toMatchObject({ canApply: false });
      await expect(
        t.mutation(anyApi.tournaments.correctMatchResult, {
          ...args,
          reason: "Correction",
          confirmResetImpact: true,
          expectedRevision: played.expectedRevision,
          previewFingerprint: played.fingerprint,
        }),
      ).rejects.toThrow("Reset sudah memiliki hasil");
    });
    it("blocks a correction that would change reset state until an impact-preview flow exists", async () => {
      const t = createTest();
      const seeded = await seedDoubleEliminationResetTournament(t);
      await playToGrandFinal(t, seeded.matchIds);
      await t.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId: seeded.matchIds["de-m6"],
        scoreA: 2,
        scoreB: 0,
      });

      const before = await t.run(async (ctx) => ({
        tournament: await ctx.db.get(seeded.tournamentId),
        stage: await ctx.db.get(seeded.stageId),
        final: await ctx.db.get(seeded.matchIds["de-m6"]),
        reset: await ctx.db.get(seeded.matchIds["de-gf-reset"]),
        audit: await ctx.db
          .query("auditLogs")
          .withIndex("by_roomId_createdAt", (q) => q.eq("roomId", seeded.roomId))
          .collect(),
      }));
      await expect(
        t.mutation(anyApi.tournaments.correctMatchResult, {
          adminToken: ADMIN_TOKEN,
          matchId: seeded.matchIds["de-m6"],
          scoreA: 0,
          scoreB: 2,
          reason: "Corrected Grand Final 1 result",
        }),
      ).rejects.toThrow("Grand Final Reset result correction memerlukan preview dampak.");
      const after = await t.run(async (ctx) => ({
        tournament: await ctx.db.get(seeded.tournamentId),
        stage: await ctx.db.get(seeded.stageId),
        final: await ctx.db.get(seeded.matchIds["de-m6"]),
        reset: await ctx.db.get(seeded.matchIds["de-gf-reset"]),
        audit: await ctx.db
          .query("auditLogs")
          .withIndex("by_roomId_createdAt", (q) => q.eq("roomId", seeded.roomId))
          .collect(),
      }));
      expect(after).toEqual(before);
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
