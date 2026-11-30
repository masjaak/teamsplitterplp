import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import type { Doc } from "./_generated/dataModel";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestSuperadmin } from "./test_admin_helpers";
import { createPresetStages, type FormatPreset } from "./tournament_management_core";

const ADMIN_TOKEN = "canonical-format-simulation-admin";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedTournament(
  t: ReturnType<typeof createTest>,
  input: {
    preset: FormatPreset;
    participantCount: number;
    groupCount?: number;
    topN?: number;
    playoffBestOf?: number;
    finalBestOf?: number;
  },
) {
  const plans = createPresetStages(input.preset, {
    ...(input.groupCount === undefined ? {} : { groupCount: input.groupCount }),
    ...(input.topN === undefined ? {} : { topN: input.topN }),
  });
  if (input.preset === "double_elimination" || input.preset === "round_robin_to_double") {
    plans.at(-1)!.config.finalBestOf = 3;
  }
  if (input.playoffBestOf !== undefined) plans.at(-1)!.config.bestOf = input.playoffBestOf;
  if (input.finalBestOf !== undefined) plans.at(-1)!.config.finalBestOf = input.finalBestOf;
  const seeded = await t.run(async (ctx) => {
    const now = Date.now();
    await createTestSuperadmin(ctx, ADMIN_TOKEN, { label: "Format Simulation", now });
    const roomId = await ctx.db.insert("rooms", {
      roomCode: `simulation-${input.preset}`,
      title: `Simulation ${input.preset}`,
      status: "Open",
      registrationState: "closed",
      registrationClosedReason: "manual",
      matchTime: "20.00",
      registrationDeadline: "19.00",
      maxPlayers: input.participantCount,
      closedMessage: "Closed",
      createdAt: now,
      updatedAt: now,
    });
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId,
      name: `Simulation ${input.preset}`,
      participantMode: "individual",
      teamSize: 1,
      formatPreset: input.preset,
      status: "draft",
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: "Format Simulation",
      updatedBy: "Format Simulation",
    });
    const participantIds = [];
    for (let index = 0; index < input.participantCount; index++) {
      const playerId = await ctx.db.insert("players", {
        roomId,
        roomCode: `simulation-${input.preset}`,
        name: `Player ${index + 1}`,
        nickname: `P${index + 1}`,
        mainRole: "Midlaner",
        secondaryRole: "Roamer",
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
          displayName: `Player ${index + 1}`,
          status: "selected",
          seed: index + 1,
          createdAt: now,
          updatedAt: now,
        }),
      );
    }
    const stageIds = [];
    for (const plan of plans) {
      stageIds.push(
        await ctx.db.insert("tournamentStages", {
          tournamentId,
          order: plan.order,
          type: plan.type,
          name: plan.name,
          status: "configured",
          config: JSON.stringify(plan.config),
          sourceStageId: plan.order > 1 ? stageIds[stageIds.length - 1] : undefined,
          revision: 1,
          createdAt: now,
          updatedAt: now,
        }),
      );
    }
    return { tournamentId, participantIds, stageIds };
  });
  return { ...seeded, plans };
}

async function applyStagePreview(
  t: ReturnType<typeof createTest>,
  fixture: Awaited<ReturnType<typeof seedTournament>>,
  stageId: string,
  expectedRevision = 1,
) {
  const preview = await t.query(anyApi.tournaments.previewStage, {
    adminToken: ADMIN_TOKEN,
    tournamentId: fixture.tournamentId,
    stageId,
    expectedRevision,
  });
  await t.mutation(anyApi.tournaments.applyStage, {
    adminToken: ADMIN_TOKEN,
    tournamentId: fixture.tournamentId,
    stageId,
    expectedRevision,
    previewToken: preview.previewToken,
  });
  return preview;
}

async function applyPublishAndStartFirstStage(
  t: ReturnType<typeof createTest>,
  fixture: Awaited<ReturnType<typeof seedTournament>>,
) {
  const stageId = fixture.stageIds[0];
  const preview = await applyStagePreview(t, fixture, stageId);
  await t.mutation(anyApi.tournaments.publishStage, {
    adminToken: ADMIN_TOKEN,
    tournamentId: fixture.tournamentId,
    stageId,
    expectedRevision: 1,
  });
  await t.mutation(anyApi.tournaments.transition, {
    adminToken: ADMIN_TOKEN,
    tournamentId: fixture.tournamentId,
    event: "start",
    confirmEarlyStart: true,
  });
  return preview;
}

function orderedMatches(matches: Doc<"tournamentMatches">[]) {
  return [...matches].sort(
    (a, b) =>
      a.round - b.round || a.matchNumber - b.matchNumber || a.matchKey.localeCompare(b.matchKey),
  );
}

async function simulateStage(
  t: ReturnType<typeof createTest>,
  fixture: Awaited<ReturnType<typeof seedTournament>>,
  stageId: string,
  options: { grandFinalOne?: "upper" | "lower"; resetWinner?: "upper" | "lower" } = {},
) {
  const seedByParticipantId = new Map(
    fixture.participantIds.map((id, index) => [String(id), index + 1]),
  );
  for (let step = 0; step < 100; step++) {
    const state = await t.run(async (ctx) => ({
      tournament: await ctx.db.get(fixture.tournamentId),
      matches: orderedMatches(
        await ctx.db
          .query("tournamentMatches")
          .withIndex("by_stageId", (q) => q.eq("stageId", stageId))
          .take(300),
      ),
    }));
    if (state.tournament?.status === "completed") return state;

    const match = state.matches.find(
      (candidate) =>
        candidate.status === "scheduled" && candidate.participantAId && candidate.participantBId,
    );
    if (!match) {
      const unsettled = state.matches.filter(
        (candidate) => !["finished", "bye", "not_required"].includes(candidate.status),
      );
      if (unsettled.length === 0) return state;
      throw new Error(
        `Simulation stalled at ${unsettled.map((row) => `${row.matchKey}:${row.status}`).join(", ")}`,
      );
    }

    let winnerId: string;
    if (match.bracketSection === "grand_final" && match.round === 1) {
      winnerId =
        options.grandFinalOne === "lower"
          ? String(match.participantBId)
          : String(match.participantAId);
    } else if (match.matchKey === "de-gf-reset") {
      winnerId =
        options.resetWinner === "lower"
          ? String(match.participantBId)
          : String(match.participantAId);
    } else {
      const seedA =
        seedByParticipantId.get(String(match.participantAId)) ?? Number.MAX_SAFE_INTEGER;
      const seedB =
        seedByParticipantId.get(String(match.participantBId)) ?? Number.MAX_SAFE_INTEGER;
      winnerId = seedA <= seedB ? String(match.participantAId) : String(match.participantBId);
    }
    const winsNeeded = Math.ceil(match.bestOf / 2);
    await t.mutation(anyApi.tournaments.updateMatchResult, {
      adminToken: ADMIN_TOKEN,
      matchId: match._id,
      scoreA: winnerId === String(match.participantAId) ? winsNeeded : 0,
      scoreB: winnerId === String(match.participantBId) ? winsNeeded : 0,
    });
  }
  throw new Error("Simulation exceeded its deterministic match limit.");
}

async function finishSingleStageTournament(
  t: ReturnType<typeof createTest>,
  fixture: Awaited<ReturnType<typeof seedTournament>>,
  options: { grandFinalOne?: "upper" | "lower"; resetWinner?: "upper" | "lower" } = {},
) {
  const preview = await applyPublishAndStartFirstStage(t, fixture);
  const result = await simulateStage(t, fixture, fixture.stageIds[0], options);
  return { preview, result };
}

describe("canonical tournament format simulations", () => {
  it("plays a complete Round Robin and selects its unique standings leader", async () => {
    const t = createTest();
    const fixture = await seedTournament(t, {
      preset: "round_robin",
      participantCount: 4,
      groupCount: 1,
    });
    const { preview, result } = await finishSingleStageTournament(t, fixture);

    expect(preview.matches).toHaveLength(6);
    expect(result.tournament).toMatchObject({
      status: "completed",
      championParticipantId: fixture.participantIds[0],
    });
    expect(result.matches.every((match) => match.status === "finished")).toBe(true);
  });

  it("plays Single Elimination with deterministic non-power-of-two BYE seeding", async () => {
    const t = createTest();
    const fixture = await seedTournament(t, { preset: "single_elimination", participantCount: 6 });
    const { preview, result } = await finishSingleStageTournament(t, fixture);

    expect(preview.byeCount).toBe(2);
    expect(result.tournament).toMatchObject({
      status: "completed",
      championParticipantId: fixture.participantIds[0],
    });
    expect(result.matches.some((match) => match.round > 1)).toBe(true);
  });

  it("publishes and starts the canonical six-team Double Elimination BYE graph", async () => {
    const t = createTest();
    const fixture = await seedTournament(t, { preset: "double_elimination", participantCount: 6 });
    const stageId = fixture.stageIds[0];
    const preview = await applyStagePreview(t, fixture, stageId);

    expect(preview.byeCount).toBeGreaterThan(0);
    const openingMatch = await t.run(async (ctx) =>
      ctx.db
        .query("tournamentMatches")
        .withIndex("by_stageId", (q) => q.eq("stageId", stageId))
        .take(100)
        .then((matches) =>
          matches.find(
            (match) =>
              match.round === 1 &&
              match.status === "scheduled" &&
              match.participantAId &&
              match.participantBId,
          ),
        ),
    );
    expect(openingMatch).toBeDefined();
    const scheduledAt = Date.now() + 60 * 60 * 1000;
    await t.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      matchId: openingMatch!._id,
      scheduledAt,
      expectedScheduleRevision: 0,
      reason: "Simulation preplanned slot",
    });
    const tournamentAfterSchedule = await t.run((ctx) => ctx.db.get(fixture.tournamentId));
    const matchAfterSchedule = await t.run((ctx) => ctx.db.get(openingMatch!._id));
    expect(matchAfterSchedule).toMatchObject({ scheduledAt, scheduleSource: "manual" });
    expect(matchAfterSchedule?.revision).toBe(1);

    await t.mutation(anyApi.tournaments.publishStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      stageId,
      expectedRevision: tournamentAfterSchedule!.revision,
    });
    await t.mutation(anyApi.tournaments.transition, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      event: "start",
      confirmEarlyStart: true,
    });

    const state = await t.run(async (ctx) => ({
      tournament: await ctx.db.get(fixture.tournamentId),
      stage: await ctx.db.get(stageId),
      match: await ctx.db.get(openingMatch!._id),
    }));
    expect(state.tournament?.status).toBe("ongoing");
    expect(state.stage?.status).toBe("active");
    expect(state.stage?.appliedRevision).toBe(state.match?.revision);
    expect(state.match?.scheduledAt).toBe(scheduledAt);
  });

  it("plays Double Elimination with BYEs and completes directly after an Upper Champion win", async () => {
    const t = createTest();
    const fixture = await seedTournament(t, { preset: "double_elimination", participantCount: 6 });
    const { preview, result } = await finishSingleStageTournament(t, fixture, {
      grandFinalOne: "upper",
    });

    expect(preview.byeCount).toBeGreaterThan(0);
    expect(result.matches.some((match) => match.status === "bye")).toBe(true);
    expect(result.tournament).toMatchObject({
      status: "completed",
      championParticipantId: result.matches.find(
        (match) => match.bracketSection === "grand_final" && match.round === 1,
      )?.participantAId,
    });
    expect(result.matches.find((match) => match.matchKey === "de-gf-reset")?.status).toBe(
      "not_required",
    );
  });

  it("activates the Double Elimination reset after a Lower Champion win and crowns the reset winner", async () => {
    const t = createTest();
    const fixture = await seedTournament(t, { preset: "double_elimination", participantCount: 6 });
    const { preview, result } = await finishSingleStageTournament(t, fixture, {
      grandFinalOne: "lower",
      resetWinner: "lower",
    });
    const grandFinalOne = result.matches.find(
      (match) => match.bracketSection === "grand_final" && match.round === 1,
    );
    const reset = result.matches.find((match) => match.matchKey === "de-gf-reset");

    expect(preview.byeCount).toBeGreaterThan(0);
    expect(result.tournament).toMatchObject({
      status: "completed",
      championParticipantId: reset?.winnerParticipantId,
    });
    expect(grandFinalOne?.winnerParticipantId).toBe(grandFinalOne?.participantBId);
    expect(reset).toMatchObject({
      status: "finished",
      winnerParticipantId: reset?.participantBId,
    });
    expect(new Set([reset?.participantAId, reset?.participantBId])).toEqual(
      new Set([grandFinalOne?.participantAId, grandFinalOne?.participantBId]),
    );
  });

  it("confirms Round Robin qualifiers before playing the hybrid elimination final", async () => {
    const t = createTest();
    const fixture = await seedTournament(t, {
      preset: "round_robin_to_single",
      participantCount: 4,
      groupCount: 2,
      topN: 1,
    });
    const preview = await applyPublishAndStartFirstStage(t, fixture);
    expect(preview.groups).toHaveLength(2);
    const roundRobin = await simulateStage(t, fixture, fixture.stageIds[0]);
    expect(roundRobin.tournament?.status).toBe("ongoing");

    const current = await t.run((ctx) => ctx.db.get(fixture.tournamentId));
    const advancement = await t.query(anyApi.tournaments.previewAdvancement, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      stageId: fixture.stageIds[0],
      expectedRevision: current!.revision,
    });
    expect(advancement.canAdvance).toBe(true);
    expect(advancement.qualifierIds).toHaveLength(2);
    const confirmed = await t.mutation(anyApi.tournaments.confirmAdvancement, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      stageId: fixture.stageIds[0],
      expectedRevision: current!.revision,
    });
    const playoffId = fixture.stageIds[1];
    const playoffPreview = await t.query(anyApi.tournaments.previewStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      stageId: playoffId,
      expectedRevision: confirmed.revision,
    });
    await t.mutation(anyApi.tournaments.applyStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      stageId: playoffId,
      expectedRevision: confirmed.revision,
      previewToken: playoffPreview.previewToken,
    });
    await t.mutation(anyApi.tournaments.publishStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      stageId: playoffId,
      expectedRevision: confirmed.revision,
    });
    await t.mutation(anyApi.tournaments.startStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      stageId: playoffId,
    });
    const playoff = await simulateStage(t, fixture, playoffId);

    expect(confirmed.qualifierIds).toHaveLength(2);
    expect(playoff.matches.filter((match) => match.status === "finished")).toHaveLength(1);
    expect(playoff.tournament).toMatchObject({
      status: "completed",
      championParticipantId: fixture.participantIds[0],
    });
  });

  it("plays Round Robin into a Double Elimination playoff to a champion", async () => {
    const t = createTest();
    const fixture = await seedTournament(t, {
      preset: "round_robin_to_double",
      participantCount: 6,
      groupCount: 2,
      topN: 2,
    });
    const preview = await applyPublishAndStartFirstStage(t, fixture);
    expect(preview.groups).toHaveLength(2);
    const roundRobin = await simulateStage(t, fixture, fixture.stageIds[0]);
    expect(roundRobin.tournament?.status).toBe("ongoing");

    const current = await t.run((ctx) => ctx.db.get(fixture.tournamentId));
    const advancement = await t.query(anyApi.tournaments.previewAdvancement, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      stageId: fixture.stageIds[0],
      expectedRevision: current!.revision,
    });
    expect(advancement.canAdvance).toBe(true);
    expect(advancement.qualifierIds).toHaveLength(4);
    const confirmed = await t.mutation(anyApi.tournaments.confirmAdvancement, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      stageId: fixture.stageIds[0],
      expectedRevision: current!.revision,
    });
    const playoffId = fixture.stageIds[1];
    const playoffPreview = await t.query(anyApi.tournaments.previewStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      stageId: playoffId,
      expectedRevision: confirmed.revision,
    });
    await t.mutation(anyApi.tournaments.applyStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      stageId: playoffId,
      expectedRevision: confirmed.revision,
      previewToken: playoffPreview.previewToken,
    });
    await t.mutation(anyApi.tournaments.publishStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      stageId: playoffId,
      expectedRevision: confirmed.revision,
    });
    await t.mutation(anyApi.tournaments.startStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      stageId: playoffId,
    });
    const playoff = await simulateStage(t, fixture, playoffId);

    expect(confirmed.qualifierIds).toHaveLength(4);
    expect(playoff.tournament?.status).toBe("completed");
    expect(confirmed.qualifierIds.map(String)).toContain(String(playoff.tournament?.championParticipantId));
  });

  it("plays Squad Clash: 2x4 BO1 groups, crossover BO3 semifinals, BO5 grand final", async () => {
    const t = createTest();
    const fixture = await seedTournament(t, {
      preset: "group_to_single",
      participantCount: 8,
      playoffBestOf: 3,
      finalBestOf: 5,
    });
    const groupPreview = await applyPublishAndStartFirstStage(t, fixture);
    expect(
      groupPreview.groups.map((group: { participantIds: string[] }) => group.participantIds.length),
    ).toEqual([4, 4]);

    const groupStage = await simulateStage(t, fixture, fixture.stageIds[0]);
    const groupOf = new Map<string, string>();
    for (const group of groupPreview.groups as Array<{ name: string; participantIds: string[] }>) {
      for (const id of group.participantIds) groupOf.set(String(id), group.name);
    }
    expect(groupStage.matches).toHaveLength(12);
    expect(groupStage.matches.every((match) => match.bestOf === 1)).toBe(true);
    expect(
      groupStage.matches.every(
        (match) =>
          groupOf.get(String(match.participantAId)) === groupOf.get(String(match.participantBId)),
      ),
    ).toBe(true);
    const pairs = groupStage.matches.map((match) =>
      [String(match.participantAId), String(match.participantBId)].sort().join(":"),
    );
    expect(new Set(pairs).size).toBe(12);

    const current = await t.run((ctx) => ctx.db.get(fixture.tournamentId));
    const advancement = await t.query(anyApi.tournaments.previewAdvancement, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      stageId: fixture.stageIds[0],
      expectedRevision: current!.revision,
    });
    expect(advancement.canAdvance).toBe(true);
    expect(advancement.qualifierIds).toHaveLength(4);
    const rankOf = (group: string, rank: number) =>
      String(
        advancement.standings.find(
          (row: { group?: string; rank: number }) => row.group === group && row.rank === rank,
        )!.participantId,
      );
    const [groupA, groupB] = (groupPreview.groups as Array<{ name: string }>).map(
      (group) => group.name,
    );

    const confirmed = await t.mutation(anyApi.tournaments.confirmAdvancement, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      stageId: fixture.stageIds[0],
      expectedRevision: current!.revision,
    });
    const playoffId = fixture.stageIds[1];
    const playoffPreview = await t.query(anyApi.tournaments.previewStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      stageId: playoffId,
      expectedRevision: confirmed.revision,
    });
    await t.mutation(anyApi.tournaments.applyStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      stageId: playoffId,
      expectedRevision: confirmed.revision,
      previewToken: playoffPreview.previewToken,
    });
    await t.mutation(anyApi.tournaments.publishStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      stageId: playoffId,
      expectedRevision: confirmed.revision,
    });
    await t.mutation(anyApi.tournaments.startStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      stageId: playoffId,
    });
    const before = await t.run((ctx) =>
      ctx.db
        .query("tournamentMatches")
        .withIndex("by_stageId", (q) => q.eq("stageId", playoffId))
        .collect(),
    );
    const semis = before.filter((match) => match.nextMatchKey);
    const final = before.find((match) => !match.nextMatchKey)!;
    expect(semis).toHaveLength(2);
    expect(semis.every((match) => match.bestOf === 3)).toBe(true);
    expect(final.bestOf).toBe(5);
    expect(
      semis
        .map((match) =>
          [String(match.participantAId), String(match.participantBId)].sort().join(":"),
        )
        .sort(),
    ).toEqual(
      [
        [rankOf(groupA, 1), rankOf(groupB, 2)].sort().join(":"),
        [rankOf(groupB, 1), rankOf(groupA, 2)].sort().join(":"),
      ].sort(),
    );

    const playoff = await simulateStage(t, fixture, playoffId);
    expect(playoff.matches.filter((match) => match.status === "finished")).toHaveLength(3);
    expect(playoff.tournament?.status).toBe("completed");
    expect(playoff.tournament?.championParticipantId).toBeDefined();
  });

  it("rejects a BO3 score that does not reach two wins", async () => {
    const t = createTest();
    const fixture = await seedTournament(t, {
      preset: "single_elimination",
      participantCount: 2,
      playoffBestOf: 3,
    });
    await applyPublishAndStartFirstStage(t, fixture);
    const [match] = await t.run((ctx) =>
      ctx.db
        .query("tournamentMatches")
        .withIndex("by_stageId", (q) => q.eq("stageId", fixture.stageIds[0]))
        .collect(),
    );
    expect(match.bestOf).toBe(3);
    for (const [scoreA, scoreB] of [
      [1, 0],
      [3, 1],
      [2, 2],
    ]) {
      await expect(
        t.mutation(anyApi.tournaments.updateMatchResult, {
          adminToken: ADMIN_TOKEN,
          matchId: match._id,
          scoreA,
          scoreB,
        }),
      ).rejects.toThrow();
    }
  });
});
