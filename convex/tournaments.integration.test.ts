import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin, createTestSuperadmin } from "./test_admin_helpers";

const ADMIN_TOKEN = "tournament-integration-admin";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedRoom(t: ReturnType<typeof createTest>) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    await createTestSuperadmin(ctx, ADMIN_TOKEN, { label: "Tournament QA Admin" });
    const roomId = await ctx.db.insert("rooms", {
      roomCode: "tournament-integration",
      title: "Tournament Integration Room",
      status: "Open",
      matchTime: "20:00 WIB",
      registrationDeadline: "Besok",
      maxPlayers: 32,
      closedMessage: "Ditutup",
      createdAt: now,
      updatedAt: now,
    });
    const playerIds = [];
    for (let index = 1; index <= 5; index++) {
      playerIds.push(
        await ctx.db.insert("players", {
          roomId,
          roomCode: "tournament-integration",
          name: `Player ${index}`,
          nickname: `P${index}`,
          mainRole: "Mid",
          secondaryRole: "Gold",
          rank: "Mythic",
          status: "Siap",
          isValid: true,
          createdAt: now,
          updatedAt: now,
        }),
      );
    }
    const bracketId = await ctx.db.insert("brackets", {
      roomCode: "tournament-integration",
      title: "Legacy Bracket",
      mode: "Single Elimination",
      status: "Draft",
      createdAt: now,
      updatedAt: now,
    });
    const legacyMatchId = await ctx.db.insert("bracketMatches", {
      bracketId,
      roomCode: "tournament-integration",
      round: 1,
      matchNumber: 1,
      teamAName: "Legacy A",
      teamBName: "Legacy B",
      status: "Upcoming",
      createdAt: now,
      updatedAt: now,
    });
    return { roomId, playerIds, bracketId, legacyMatchId };
  });
}

describe("tournament management server flow", () => {
  it("limits tournament room options to tournament_management admins", async () => {
    const t = createTest();
    const seeded = await seedRoom(t);
    const allowedToken = await t.run((ctx) =>
      createTestAdmin(ctx, "tournament-room-options-allowed", ["tournament_management"]),
    );
    const deniedToken = await t.run((ctx) =>
      createTestAdmin(ctx, "tournament-room-options-denied", ["hermes_ops"]),
    );
    const bracketToken = await t.run((ctx) =>
      createTestAdmin(ctx, "tournament-room-options-bracket", ["bracket_match"]),
    );

    const options = await t.query(anyApi.tournaments.roomOptions, { adminToken: allowedToken });
    expect(options).toContainEqual(
      expect.objectContaining({
        _id: seeded.roomId,
        playerCount: 5,
        validPlayerCount: 5,
        existingBracket: true,
      }),
    );
    await expect(
      t.mutation(anyApi.rooms.openRoom, { adminToken: allowedToken, id: seeded.roomId }),
    ).resolves.toBeNull();
    await expect(
      t.mutation(anyApi.rooms.closeRoom, { adminToken: deniedToken, id: seeded.roomId }),
    ).rejects.toThrow("Tidak memiliki izin 'tournament_management'.");
    await t.mutation(anyApi.players.updatePlayer, {
      adminToken: allowedToken,
      id: seeded.playerIds[0],
      patch: { status: "Tentative" },
    });
    await expect(
      t.mutation(anyApi.players.updatePlayer, {
        adminToken: deniedToken,
        id: seeded.playerIds[1],
        patch: { status: "Tentative" },
      }),
    ).rejects.toThrow("Tidak memiliki izin 'tournament_management'.");
    await expect(
      t.query(anyApi.competitive_selection.previewByRoom, {
        adminToken: allowedToken,
        roomId: seeded.roomId,
      }),
    ).resolves.toBeDefined();
    await expect(
      t.query(anyApi.tournaments.roomOptions, { adminToken: deniedToken }),
    ).rejects.toThrow("Tidak memiliki izin 'tournament_management'.");
    await expect(
      t.query(anyApi.competitive_selection.previewByRoom, {
        adminToken: deniedToken,
        roomId: seeded.roomId,
      }),
    ).rejects.toThrow("Tidak memiliki izin 'tournament_management'.");

    const created = await t.mutation(anyApi.tournaments.create, {
      adminToken: ADMIN_TOKEN,
      roomId: seeded.roomId,
      name: "Guarded Tournament",
      participantMode: "individual",
      teamSize: 1,
      formatPreset: "round_robin_to_single",
    });
    await expect(
      t.mutation(anyApi.tournaments.transition, {
        adminToken: deniedToken,
        tournamentId: created.tournamentId,
        event: "open_registration",
      }),
    ).rejects.toThrow("Tidak memiliki izin 'tournament_management'.");
    await expect(
      t.query(anyApi.tournaments.listTournamentBracketsForRoom, {
        adminToken: bracketToken,
        roomId: seeded.roomId,
      }),
    ).resolves.toEqual([]);
    await expect(
      t.query(anyApi.tournaments.listTournamentBracketsForRoom, {
        adminToken: deniedToken,
        roomId: seeded.roomId,
      }),
    ).rejects.toThrow("Tidak memiliki izin");
  });

  it("saves format configuration before entrants are selected", async () => {
    const t = createTest();
    const seeded = await seedRoom(t);
    const created = await t.mutation(anyApi.tournaments.create, {
      adminToken: ADMIN_TOKEN,
      roomId: seeded.roomId,
      name: "Config First Tournament",
      participantMode: "individual",
      teamSize: 1,
      formatPreset: "round_robin_to_single",
    });

    const saved = await t.mutation(anyApi.tournaments.saveFormat, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      formatPreset: "round_robin_to_single",
      groupCount: 1,
      topN: 1,
      bestOf: 1,
      finalBestOf: 3,
      seedingMethod: "standings",
    });
    const detail = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
    });

    expect(saved.changed).toBe(true);
    expect(detail.stages[0].config).toMatchObject({
      groupCount: 1,
      advancement: { mode: "overall", topN: 1 },
    });
    expect(detail.stages[1].config.finalBestOf).toBe(3);
  });

  it("guards admin writes and applies a fresh preview idempotently without touching legacy data", async () => {
    const t = createTest();
    const seeded = await seedRoom(t);

    await expect(
      t.mutation(anyApi.tournaments.create, {
        adminToken: "invalid",
        roomId: seeded.roomId,
        name: "Unauthorized",
        participantMode: "individual",
        teamSize: 1,
        formatPreset: "round_robin_to_double",
      }),
    ).rejects.toThrow("Akses admin ditolak.");

    const created = await t.mutation(anyApi.tournaments.create, {
      adminToken: ADMIN_TOKEN,
      roomId: seeded.roomId,
      name: "1v1 Hybrid",
      participantMode: "individual",
      teamSize: 1,
      formatPreset: "round_robin_to_double",
    });

    await expect(
      t.mutation(anyApi.tournaments.syncParticipants, {
        adminToken: ADMIN_TOKEN,
        tournamentId: created.tournamentId,
        entries: [
          { sourcePlayerId: seeded.playerIds[0], status: "selected" },
          { sourcePlayerId: seeded.playerIds[0], status: "selected" },
        ],
      }),
    ).rejects.toThrow("Player tidak boleh duplikat");

    const sync = await t.mutation(anyApi.tournaments.syncParticipants, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      entries: seeded.playerIds.map((sourcePlayerId) => ({
        sourcePlayerId,
        status: "selected",
      })),
    });
    expect(sync).toMatchObject({ revision: 2, selectedCount: 5, changed: true });

    const before = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
    });
    const firstStage = before.stages[0];
    const stalePreview = await t.query(anyApi.tournaments.previewStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      stageId: firstStage._id,
      expectedRevision: before.tournament.revision,
    });
    expect(stalePreview.matches).toHaveLength(10);
    expect(before.matches).toHaveLength(0);

    const resync = await t.mutation(anyApi.tournaments.syncParticipants, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      entries: seeded.playerIds.map((sourcePlayerId, index) => ({
        sourcePlayerId,
        status: index === seeded.playerIds.length - 1 ? "reserve" : "selected",
      })),
    });
    expect(resync.revision).toBe(3);

    await expect(
      t.mutation(anyApi.tournaments.applyStage, {
        adminToken: ADMIN_TOKEN,
        tournamentId: created.tournamentId,
        stageId: firstStage._id,
        expectedRevision: stalePreview.revision,
        previewToken: stalePreview.previewToken,
      }),
    ).rejects.toThrow("Preview stale");

    const freshPreview = await t.query(anyApi.tournaments.previewStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      stageId: firstStage._id,
      expectedRevision: resync.revision,
    });
    expect(freshPreview.matches).toHaveLength(6);

    const firstApply = await t.mutation(anyApi.tournaments.applyStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      stageId: firstStage._id,
      expectedRevision: freshPreview.revision,
      previewToken: freshPreview.previewToken,
    });
    const secondApply = await t.mutation(anyApi.tournaments.applyStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      stageId: firstStage._id,
      expectedRevision: freshPreview.revision,
      previewToken: freshPreview.previewToken,
    });
    expect(firstApply).toMatchObject({ applied: true, idempotent: false, matchCount: 6 });
    expect(secondApply).toMatchObject({ applied: true, idempotent: true, matchCount: 6 });

    const after = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
    });
    expect(after.matches).toHaveLength(6);
    expect(after.stages[0].status).toBe("ready");
    expect(
      after.participants.filter((participant: any) => participant.status === "selected"),
    ).toHaveLength(4);
    expect(after.activity.every((row: any) => row.actorLabel === "Tournament QA Admin")).toBe(true);

    const legacy = await t.run(async (ctx) => ({
      bracket: await ctx.db.get(seeded.bracketId),
      match: await ctx.db.get(seeded.legacyMatchId),
    }));
    expect(legacy.bracket?.title).toBe("Legacy Bracket");
    expect(legacy.match?.teamAName).toBe("Legacy A");
  });

  it("allows an admin to persist a safe manual group correction before generation", async () => {
    const t = createTest();
    const seeded = await seedRoom(t);
    const created = await t.mutation(anyApi.tournaments.create, {
      adminToken: ADMIN_TOKEN,
      roomId: seeded.roomId,
      name: "Editable Groups",
      participantMode: "individual",
      teamSize: 1,
      formatPreset: "group_to_single",
    });
    await t.mutation(anyApi.tournaments.syncParticipants, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      entries: seeded.playerIds.slice(0, 4).map((sourcePlayerId) => ({
        sourcePlayerId,
        status: "selected",
      })),
    });
    const saved = await t.mutation(anyApi.tournaments.saveFormat, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      formatPreset: "group_to_single",
      groupCount: 2,
      topN: 1,
      bestOf: 1,
    });
    const before = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
    });
    const stage = before.stages[0];
    const selected = before.participants.filter(
      (participant: any) => participant.status === "selected",
    );

    const correction = await t.mutation(anyApi.tournaments.updateGroupAssignments, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      stageId: stage._id,
      expectedRevision: saved.revision,
      assignments: selected.map((participant: any, index: number) => ({
        participantId: participant._id,
        group: index < 2 ? "B" : "A",
      })),
    });
    const preview = await t.query(anyApi.tournaments.previewStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      stageId: stage._id,
      expectedRevision: correction.revision,
    });

    expect(correction).toMatchObject({ changed: true });
    expect(preview.groups.map((group: any) => group.participantIds.length)).toEqual([2, 2]);
    expect(preview.groups[0].participantIds).toEqual(
      selected.slice(2).map((participant: any) => String(participant._id)),
    );
    expect(preview.groups[1].participantIds).toEqual(
      selected.slice(0, 2).map((participant: any) => String(participant._id)),
    );
  });

  it("advances completed Round Robin standings into a Double Elimination stage", async () => {
    const t = createTest();
    const seeded = await seedRoom(t);
    const created = await t.mutation(anyApi.tournaments.create, {
      adminToken: ADMIN_TOKEN,
      roomId: seeded.roomId,
      name: "1v1 Hybrid Advancement",
      participantMode: "individual",
      teamSize: 1,
      formatPreset: "round_robin_to_double",
    });
    await t.mutation(anyApi.tournaments.syncParticipants, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      entries: seeded.playerIds.map((sourcePlayerId) => ({
        sourcePlayerId,
        status: "selected",
      })),
    });
    const format = await t.mutation(anyApi.tournaments.saveFormat, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      formatPreset: "group_to_double",
      groupCount: 2,
      topN: 2,
      bestOf: 1,
      finalBestOf: 3,
      seedingMethod: "snake",
    });
    const configured = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
    });
    const roundRobin = configured.stages[0];
    const roundRobinPreview = await t.query(anyApi.tournaments.previewStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      stageId: roundRobin._id,
      expectedRevision: format.revision,
    });
    await t.mutation(anyApi.tournaments.applyStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      stageId: roundRobin._id,
      expectedRevision: format.revision,
      previewToken: roundRobinPreview.previewToken,
    });
    for (const event of ["open_registration", "close_registration", "mark_ready"]) {
      await t.mutation(anyApi.tournaments.transition, {
        adminToken: ADMIN_TOKEN,
        tournamentId: created.tournamentId,
        event,
      });
    }
    await t.mutation(anyApi.tournaments.publishStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      stageId: roundRobin._id,
      expectedRevision: format.revision,
    });
    await t.mutation(anyApi.tournaments.transition, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      event: "start",
    });

    const active = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
    });
    const seedById = new Map(
      active.participants.map((participant: any) => [String(participant._id), participant.seed]),
    );
    for (const match of active.matches) {
      const seedA = seedById.get(String(match.participantAId)) as number;
      const seedB = seedById.get(String(match.participantBId)) as number;
      await t.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId: match._id,
        scoreA: seedA < seedB ? 1 : 0,
        scoreB: seedB < seedA ? 1 : 0,
      });
    }

    const completed = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
    });
    expect(completed.stages[0].status).toBe("completed");
    const advancement = await t.query(anyApi.tournaments.previewAdvancement, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      stageId: completed.stages[0]._id,
      expectedRevision: completed.tournament.revision,
    });
    expect(advancement).toMatchObject({
      canAdvance: true,
      requiredQualifierCount: 4,
    });
    expect(new Set(advancement.qualifierIds).size).toBe(4);

    const manualQualifierIds = advancement.standings
      .filter((row: any) => (row.group === "A" ? row.rank >= 2 : row.rank <= 2))
      .map((row: any) => row.participantId);
    const overridden = await t.mutation(anyApi.tournaments.confirmAdvancement, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      stageId: completed.stages[0]._id,
      expectedRevision: completed.tournament.revision,
      manualQualifierIds,
    });
    expect(new Set(overridden.qualifierIds)).toEqual(new Set(manualQualifierIds));

    const afterAdvancement = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
    });
    const doubleElimination = afterAdvancement.stages[1];
    expect(doubleElimination.participantIds.map(String)).toEqual(overridden.qualifierIds);
    const standingById = new Map(
      advancement.standings.map((row: any) => [row.participantId, `${row.group}:${row.rank}`]),
    );
    expect(overridden.qualifierIds.map((id: string) => standingById.get(id))).toEqual([
      "B:1",
      "B:2",
      "A:2",
      "A:3",
    ]);

    const bracketPreview = await t.query(anyApi.tournaments.previewStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      stageId: doubleElimination._id,
      expectedRevision: overridden.revision,
    });
    expect(bracketPreview).toMatchObject({
      participantCount: 4,
      bracketSize: 4,
      byeCount: 0,
    });
    expect(bracketPreview.matches).toHaveLength(7);
    const finalResetPreview = bracketPreview.matches.find((match) => match.isGrandFinalReset);
    expect(finalResetPreview).toMatchObject({
      key: "de-gf-reset",
      section: "grand_final",
      round: 2,
      status: "conditional",
    });
    await t.mutation(anyApi.tournaments.applyStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      stageId: doubleElimination._id,
      expectedRevision: overridden.revision,
      previewToken: bracketPreview.previewToken,
    });
    await t.mutation(anyApi.tournaments.startStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      stageId: doubleElimination._id,
    });

    const hybrid = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
    });
    expect(hybrid.tournament.activeStageId).toBe(doubleElimination._id);
    expect(hybrid.stages[1].status).toBe("active");
    expect(
      hybrid.matches.filter((match: any) => match.stageId === doubleElimination._id),
    ).toHaveLength(7);
    expect(
      hybrid.matches
        .filter(
          (match) =>
            match.stageId === doubleElimination._id && match.bracketSection === "grand_final",
        )
        .map((match) => match.bestOf),
    ).toEqual([3, 3]);
    const storedReset = hybrid.matches.find((match) => match.matchKey === "de-gf-reset");
    expect(storedReset?.status).toBe("conditional");
    expect(storedReset?.scheduledAt).toBeUndefined();
  });

  it.each([
    ["round_robin_to_single", "single_elimination"],
    ["round_robin_to_double", "double_elimination"],
  ] as const)("connects balanced Round Robin to %s", async (formatPreset, finalStageType) => {
    const t = createTest();
    const seeded = await seedRoom(t);
    const created = await t.mutation(anyApi.tournaments.create, {
      adminToken: ADMIN_TOKEN,
      roomId: seeded.roomId,
      name: `Balanced Hybrid ${finalStageType}`,
      participantMode: "individual",
      teamSize: 1,
      formatPreset,
    });
    await t.mutation(anyApi.tournaments.syncParticipants, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      entries: seeded.playerIds.map((sourcePlayerId) => ({
        sourcePlayerId,
        status: "selected" as const,
      })),
    });
    const format = await t.mutation(anyApi.tournaments.saveFormat, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      formatPreset,
      groupCount: 1,
      topN: 1,
      finalStageSize: 4,
      bestOf: 1,
      seedingMethod: "standings",
    });
    const configured = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
    });
    expect(configured.stages[0].config).toMatchObject({
      balanced: true,
      groupCount: 1,
      advancement: { mode: "per_group", finalStageSize: 4 },
    });
    const roundRobin = configured.stages[0];
    const roundRobinPreview = await t.query(anyApi.tournaments.previewStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      stageId: roundRobin._id,
      expectedRevision: format.revision,
    });
    expect(roundRobinPreview.matches).toHaveLength(10);
    await t.mutation(anyApi.tournaments.applyStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      stageId: roundRobin._id,
      expectedRevision: format.revision,
      previewToken: roundRobinPreview.previewToken,
    });
    for (const event of ["open_registration", "close_registration", "mark_ready"]) {
      await t.mutation(anyApi.tournaments.transition, {
        adminToken: ADMIN_TOKEN,
        tournamentId: created.tournamentId,
        event,
      });
    }
    await t.mutation(anyApi.tournaments.publishStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      stageId: roundRobin._id,
      expectedRevision: format.revision,
    });
    await t.mutation(anyApi.tournaments.transition, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      event: "start",
      confirmEarlyStart: true,
    });
    const active = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
    });
    for (const match of active.matches.filter(
      (candidate: any) => candidate.stageId === roundRobin._id,
    )) {
      const seedA =
        active.participants.find((participant: any) => participant._id === match.participantAId)
          ?.seed ?? 0;
      const seedB =
        active.participants.find((participant: any) => participant._id === match.participantBId)
          ?.seed ?? 0;
      await t.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken: ADMIN_TOKEN,
        matchId: match._id,
        scoreA: seedA < seedB ? 1 : 0,
        scoreB: seedB < seedA ? 1 : 0,
      });
    }
    const completed = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
    });
    const advancement = await t.query(anyApi.tournaments.previewAdvancement, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      stageId: roundRobin._id,
      expectedRevision: completed.tournament.revision,
    });
    expect(advancement).toMatchObject({
      canAdvance: true,
      requiredQualifierCount: 4,
      qualifierSlotsByGroup: [{ group: "A", slots: 4 }],
    });
    const confirmed = await t.mutation(anyApi.tournaments.confirmAdvancement, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      stageId: roundRobin._id,
      expectedRevision: completed.tournament.revision,
    });
    const after = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
    });
    const finalStage = after.stages[1];
    expect(finalStage.type).toBe(finalStageType);
    expect(finalStage.participantIds.map(String)).toEqual(confirmed.qualifierIds);
    const finalPreview = await t.query(anyApi.tournaments.previewStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: created.tournamentId,
      stageId: finalStage._id,
      expectedRevision: confirmed.revision,
    });
    expect(finalPreview).toMatchObject({ participantCount: 4, bracketSize: 4, byeCount: 0 });
    expect(
      new Set(
        finalPreview.matches
          .flatMap((match: any) => [match.participantAId, match.participantBId])
          .filter(Boolean),
      ),
    ).toEqual(new Set(confirmed.qualifierIds));
  });
});
