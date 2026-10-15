import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { finishTournamentWhenSettled } from "./tournament_match_handlers";

type Result = { a: number; b: number };

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedRoundRobin(
  t: ReturnType<typeof createTest>,
  input: { groups?: string[]; results: Result[] },
) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const roomId = await ctx.db.insert("rooms", {
      roomCode: `champion-${now}`,
      title: "Champion test",
      status: "Open",
      matchTime: "20.00",
      registrationDeadline: "19.00",
      maxPlayers: 20,
      closedMessage: "Closed",
      createdAt: now,
      updatedAt: now,
    });
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId,
      name: "Round Robin champion test",
      participantMode: "team",
      teamSize: 5,
      formatPreset: "round_robin",
      status: "ongoing",
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: "test",
      updatedBy: "test",
    });
    const participantIds = [];
    const participantCount = input.groups?.length ?? 3;
    for (let index = 0; index < participantCount; index++) {
      participantIds.push(
        await ctx.db.insert("tournamentParticipants", {
          tournamentId,
          sourceType: "team",
          displayName: `Team ${index + 1}`,
          status: "selected",
          seed: index + 1,
          group: input.groups?.[index],
          createdAt: now,
          updatedAt: now,
        }),
      );
    }
    const stageId = await ctx.db.insert("tournamentStages", {
      tournamentId,
      order: 1,
      type: "round_robin",
      name: "Round Robin",
      status: "completed",
      config: JSON.stringify({
        groupCount: input.groups ? new Set(input.groups).size : 1,
        pointsWin: 3,
        pointsLoss: 0,
      }),
      participantIds,
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    const pairings = input.groups
      ? input.groups.length === 4
        ? [
            [0, 1],
            [2, 3],
          ]
        : []
      : [
          [0, 1],
          [0, 2],
          [1, 2],
        ];
    for (const [index, [a, b]] of pairings.entries()) {
      const result = input.results[index];
      await ctx.db.insert("tournamentMatches", {
        tournamentId,
        stageId,
        matchKey: `rr-m${index + 1}`,
        group: input.groups?.[a],
        round: index + 1,
        matchNumber: index + 1,
        participantAId: participantIds[a],
        participantBId: participantIds[b],
        scoreA: result.a,
        scoreB: result.b,
        winnerParticipantId: result.a > result.b ? participantIds[a] : participantIds[b],
        loserParticipantId: result.a > result.b ? participantIds[b] : participantIds[a],
        status: "finished",
        bestOf: 1,
        revision: 1,
        createdAt: now,
        updatedAt: now,
      });
    }
    return { tournamentId, stageId, participantIds };
  });
}

describe("canonical tournament champion selection", () => {
  it("uses the unique Round Robin standings leader instead of the last fixture winner", async () => {
    const t = createTest();
    const seeded = await seedRoundRobin(t, {
      results: [
        { a: 1, b: 0 },
        { a: 1, b: 0 },
        { a: 1, b: 0 },
      ],
    });

    await t.run(async (ctx) => {
      await finishTournamentWhenSettled(
        ctx,
        (await ctx.db.get(seeded.tournamentId))!,
        (await ctx.db.get(seeded.stageId))!,
      );
    });

    const tournament = await t.run((ctx) => ctx.db.get(seeded.tournamentId));
    expect(tournament).toMatchObject({
      status: "completed",
      championParticipantId: seeded.participantIds[0],
    });
  });

  it("does not complete a Round Robin with an unresolved top tie", async () => {
    const t = createTest();
    const seeded = await seedRoundRobin(t, {
      results: [
        { a: 1, b: 0 },
        { a: 0, b: 1 },
        { a: 1, b: 0 },
      ],
    });

    await t.run(async (ctx) => {
      await finishTournamentWhenSettled(
        ctx,
        (await ctx.db.get(seeded.tournamentId))!,
        (await ctx.db.get(seeded.stageId))!,
      );
    });

    const tournament = await t.run((ctx) => ctx.db.get(seeded.tournamentId));
    expect(tournament).toMatchObject({ status: "ongoing" });
    expect(tournament?.championParticipantId).toBeUndefined();
  });

  it("keeps grouped Round Robin open without an overall champion policy", async () => {
    const t = createTest();
    const seeded = await seedRoundRobin(t, {
      groups: ["A", "A", "B", "B"],
      results: [
        { a: 1, b: 0 },
        { a: 0, b: 1 },
      ],
    });

    await t.run(async (ctx) => {
      await finishTournamentWhenSettled(
        ctx,
        (await ctx.db.get(seeded.tournamentId))!,
        (await ctx.db.get(seeded.stageId))!,
      );
    });

    const tournament = await t.run((ctx) => ctx.db.get(seeded.tournamentId));
    expect(tournament).toMatchObject({ status: "ongoing" });
    expect(tournament?.championParticipantId).toBeUndefined();
  });
});
