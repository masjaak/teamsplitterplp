import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";

const ADMIN_TOKEN = "team-readiness-admin";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedTeamTournament(t: ReturnType<typeof createTest>, membersPerTeam: number) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("adminSessions", {
      token: ADMIN_TOKEN,
      label: "Team Readiness QA",
      expiresAt: now + 86_400_000,
      createdAt: now,
    });
    const roomId = await ctx.db.insert("rooms", {
      roomCode: "team-readiness",
      title: "Team Readiness Fixture",
      status: "Open",
      registrationState: "closed",
      registrationClosedReason: "manual",
      matchTime: "14.00",
      registrationDeadline: "16.00",
      maxPlayers: 10,
      closedMessage: "Registration ditutup.",
      createdAt: now,
      updatedAt: now,
    });
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId,
      name: "Team Readiness Fixture",
      participantMode: "team",
      teamSize: 5,
      formatPreset: "single_elimination",
      status: "draft",
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: "Team Readiness QA",
      updatedBy: "Team Readiness QA",
    });
    const teamParticipantIds = [];
    const playerIds = [];
    for (const teamName of ["Team A", "Team B"]) {
      teamParticipantIds.push(
        await ctx.db.insert("tournamentParticipants", {
          tournamentId,
          sourceType: "team",
          sourceTeamName: teamName,
          displayName: teamName,
          status: "selected",
          seed: teamParticipantIds.length + 1,
          createdAt: now,
          updatedAt: now,
        }),
      );
      for (let index = 0; index < membersPerTeam; index++) {
        playerIds.push(
          await ctx.db.insert("players", {
            roomId,
            roomCode: "team-readiness",
            name: `${teamName} Player ${index + 1}`,
            nickname: `${teamName.replaceAll(" ", "-")}-${index + 1}`,
            mainRole: "Midlaner",
            secondaryRole: "Flex",
            rank: "Mythic",
            status: "Ready",
            isValid: true,
            teamName,
            createdAt: now + index,
            updatedAt: now,
          }),
        );
      }
    }
    const stageId = await ctx.db.insert("tournamentStages", {
      tournamentId,
      order: 1,
      type: "single_elimination",
      name: "Single Elimination",
      status: "configured",
      config: JSON.stringify({
        groupCount: 1,
        bestOf: 1,
        pointsWin: 3,
        pointsLoss: 0,
        seedingMethod: "manual",
      }),
      revision: 1,
      createdAt: now,
      updatedAt: now,
    });
    return { tournamentId, stageId, teamParticipantIds, playerIds };
  });
}

async function previewAndApply(
  t: ReturnType<typeof createTest>,
  fixture: Awaited<ReturnType<typeof seedTeamTournament>>,
) {
  const preview = await t.query(anyApi.tournaments.previewStage, {
    adminToken: ADMIN_TOKEN,
    tournamentId: fixture.tournamentId,
    stageId: fixture.stageId,
    expectedRevision: 1,
  });
  await t.mutation(anyApi.tournaments.applyStage, {
    adminToken: ADMIN_TOKEN,
    tournamentId: fixture.tournamentId,
    stageId: fixture.stageId,
    expectedRevision: 1,
    previewToken: preview.previewToken,
  });
  return preview;
}

describe("server-owned team bracket readiness", () => {
  it("blocks preview when one selected team is short-handed", async () => {
    const t = createTest();
    const fixture = await seedTeamTournament(t, 4);
    const detail = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
    });

    expect(detail.teamReadiness).toMatchObject({
      canGenerateBracket: false,
      incompleteTeamCount: 2,
      missingMemberSlots: 2,
    });
    await expect(
      t.query(anyApi.tournaments.previewStage, {
        adminToken: ADMIN_TOKEN,
        tournamentId: fixture.tournamentId,
        stageId: fixture.stageId,
        expectedRevision: 1,
      }),
    ).rejects.toThrow("Team Team A berisi 4/5 member.");
  }, 30_000);

  it("uses the same complete team population for preview", async () => {
    const t = createTest();
    const fixture = await seedTeamTournament(t, 5);
    const detail = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
    });
    const preview = await t.query(anyApi.tournaments.previewStage, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
      stageId: fixture.stageId,
      expectedRevision: 1,
    });

    expect(detail.teamReadiness).toMatchObject({
      canGenerateBracket: true,
      completeTeamCount: 2,
      assignedUniqueParticipantCount: 10,
    });
    expect(preview).toMatchObject({ participantCount: 2 });
    expect(preview.teamReadiness.selectedTeamIds).toEqual(fixture.teamParticipantIds.map(String));
  }, 30_000);

  it("rejects bracket apply when readiness is invalid", async () => {
    const t = createTest();
    const fixture = await seedTeamTournament(t, 4);

    await expect(
      t.mutation(anyApi.tournaments.applyStage, {
        adminToken: ADMIN_TOKEN,
        tournamentId: fixture.tournamentId,
        stageId: fixture.stageId,
        expectedRevision: 1,
        previewToken: "invalid",
      }),
    ).rejects.toThrow("Team Team A berisi 4/5 member.");
  });

  it("persists the exact preflight team IDs and rejects stale roster publication", async () => {
    const t = createTest();
    const fixture = await seedTeamTournament(t, 5);
    const preview = await previewAndApply(t, fixture);
    const applied = await t.run(async (ctx) => await ctx.db.get(fixture.stageId));

    expect(applied?.participantIds?.map(String)).toEqual(preview.teamReadiness.selectedTeamIds);
    await t.run(async (ctx) => {
      await ctx.db.patch(fixture.playerIds[0], { teamName: "Team B" });
      await ctx.db.patch(fixture.playerIds[5], { teamName: "Team A" });
    });
    const detail = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
    });
    expect(detail.teamReadiness).toMatchObject({
      canGenerateBracket: true,
      completeTeamCount: 2,
    });
    await expect(
      t.mutation(anyApi.tournaments.publishStage, {
        adminToken: ADMIN_TOKEN,
        tournamentId: fixture.tournamentId,
        stageId: fixture.stageId,
        expectedRevision: 1,
      }),
    ).rejects.toThrow("Team setup berubah setelah bracket dibuat.");
  });

  it("blocks tournament start after an eligible member becomes unassigned", async () => {
    const t = createTest();
    const fixture = await seedTeamTournament(t, 5);
    await previewAndApply(t, fixture);
    await t.run(async (ctx) => {
      await ctx.db.patch(fixture.tournamentId, { status: "ready" });
      await ctx.db.patch(fixture.playerIds[0], { teamName: undefined });
    });

    await expect(
      t.mutation(anyApi.tournaments.transition, {
        adminToken: ADMIN_TOKEN,
        tournamentId: fixture.tournamentId,
        event: "start",
      }),
    ).rejects.toThrow("Team Team A berisi 4/5 member.");
  });

  it("blocks direct stage start after an eligible member becomes unassigned", async () => {
    const t = createTest();
    const fixture = await seedTeamTournament(t, 5);
    await previewAndApply(t, fixture);
    await t.run(async (ctx) => {
      await ctx.db.patch(fixture.tournamentId, { status: "ongoing" });
      await ctx.db.patch(fixture.playerIds[0], { teamName: undefined });
    });

    await expect(
      t.mutation(anyApi.tournaments.startStage, {
        adminToken: ADMIN_TOKEN,
        tournamentId: fixture.tournamentId,
        stageId: fixture.stageId,
      }),
    ).rejects.toThrow("Team Team A berisi 4/5 member.");
  });

  it("blocks duplicate canonical identity before bracket generation", async () => {
    const t = createTest();
    const fixture = await seedTeamTournament(t, 5);
    await t.run(async (ctx) => {
      await ctx.db.patch(fixture.playerIds[0], { clerkUserId: "same-member" });
      await ctx.db.patch(fixture.playerIds[5], { clerkUserId: "same-member" });
    });

    const detail = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: fixture.tournamentId,
    });
    expect(detail.teamReadiness).toMatchObject({
      canGenerateBracket: false,
      duplicateIdentityCount: 1,
      duplicateAssignmentCount: 1,
    });
    await expect(
      t.query(anyApi.tournaments.previewStage, {
        adminToken: ADMIN_TOKEN,
        tournamentId: fixture.tournamentId,
        stageId: fixture.stageId,
        expectedRevision: 1,
      }),
    ).rejects.toThrow("Satu participant tidak boleh berada di lebih dari satu team.");
  });
});
