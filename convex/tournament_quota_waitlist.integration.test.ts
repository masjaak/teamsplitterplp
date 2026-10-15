import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin, createTestSuperadmin } from "./test_admin_helpers";

const ADMIN_TOKEN = "quota-waitlist-admin";
const ROLES = ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner"];

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedV2TeamEvent(
  t: ReturnType<typeof createTest>,
  mainCount: number,
  waitlistCount: number,
  capacity = 10,
) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    await createTestSuperadmin(ctx, ADMIN_TOKEN, { now });
    const roomId = await ctx.db.insert("rooms", {
      roomCode: `quota-${mainCount}-${waitlistCount}`,
      title: "V2 Quota Event",
      status: "Closed",
      registrationState: "closed",
      maxPlayers: capacity,
      teamJoinEnabled: false,
      matchTime: "20:00 WIB",
      registrationDeadline: "Besok",
      registrationDeadlineAt: new Date(now + 86_400_000).toISOString(),
      matchAt: new Date(now + 172_800_000).toISOString(),
      timezoneLabel: "WIB",
      closedMessage: "Registration ditutup.",
      createdAt: now,
      updatedAt: now,
    });
    const tournamentId = await ctx.db.insert("tournaments", {
      roomId,
      name: "V2 Quota Event",
      participantMode: "team",
      teamSize: 5,
      formatPreset: "single_elimination",
      status: "registration_closed",
      registrationPolicy: "solo_v2",
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: "Quota Admin",
      updatedBy: "Quota Admin",
    });
    const mainPlayerIds = [];
    const waitlistPlayerIds = [];
    for (let index = 0; index < mainCount + waitlistCount; index++) {
      const isWaitlist = index >= mainCount;
      const role = ROLES[index % ROLES.length];
      const playerId = await ctx.db.insert("players", {
        roomId,
        roomCode: `quota-${mainCount}-${waitlistCount}`,
        tournamentId,
        tournamentRegistrationState: isWaitlist ? "waitlist" : "main",
        tournamentQueueOrder: isWaitlist ? index - mainCount + 1 : undefined,
        tournamentNicknameKey: `member-${index + 1}`,
        name: `Member ${index + 1}`,
        nickname: `member-${index + 1}`,
        mainRole: role,
        secondaryRole: ROLES[(index + 1) % ROLES.length],
        rank: isWaitlist ? "Mythical Immortal" : "Mythic",
        rankStars: isWaitlist ? 100 : 10,
        status: isWaitlist ? "Waitlist" : "Ready",
        isValid: true,
        createdAt: now + index,
        updatedAt: now,
      });
      (isWaitlist ? waitlistPlayerIds : mainPlayerIds).push(playerId);
    }
    return { roomId, tournamentId, mainPlayerIds, waitlistPlayerIds };
  });
}

describe("V2 exact quota and waitlist generation boundary", () => {
  it("simulates a 160-player 32-team preview, approval and roster lock with waitlist exclusion", async () => {
    const t = createTest();
    const seeded = await seedV2TeamEvent(t, 160, 5, 160);
    const preview = await t.query(anyApi.tournaments.previewTeamGeneration, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
    });
    expect(preview.teamCount).toBe(32);
    expect(
      preview.teams.every((team) => team.players.length === 5 && team.roleCoverage.length === 5),
    ).toBe(true);
    const generated = await t.mutation(anyApi.tournaments.generateTeams, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
      expectedRevision: preview.expectedRevision,
      previewFingerprint: preview.fingerprint,
    });
    await t.mutation(anyApi.tournaments.lockRoster, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
      expectedRevision: generated.revision,
    });
    const locked = await t.query(anyApi.tournaments.getPublic, {
      tournamentId: seeded.tournamentId,
    });
    expect(locked?.participants).toHaveLength(32);
    const rosterIds = locked?.participants.flatMap((team) =>
      team.roster.map((member) => member.playerId),
    );
    expect(new Set(rosterIds)).toEqual(new Set(seeded.mainPlayerIds.map(String)));
    for (const waitlistId of seeded.waitlistPlayerIds)
      expect(rosterIds).not.toContain(String(waitlistId));
  });
  it("blocks generation below exact main quota even when waitlist entries fill the room row count", async () => {
    const t = createTest();
    const seeded = await seedV2TeamEvent(t, 10, 5, 15);
    const adminDetail = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
    });
    expect(adminDetail.playerCandidates).toHaveLength(10);
    expect(adminDetail.waitlistCandidates).toHaveLength(5);
    expect(adminDetail.waitlistCandidates.map((player) => player.tournamentQueueOrder)).toEqual([
      1, 2, 3, 4, 5,
    ]);

    await expect(
      t.query(anyApi.tournaments.previewTeamGeneration, {
        adminToken: ADMIN_TOKEN,
        tournamentId: seeded.tournamentId,
      }),
    ).rejects.toThrow("Kuota peserta utama harus tepat 15");
    await expect(t.run((ctx) => ctx.db.query("tournamentParticipants").collect())).resolves.toEqual(
      [],
    );
  });

  it("keeps registration and waitlist candidates out of bracket-only admin projection", async () => {
    const t = createTest();
    const seeded = await seedV2TeamEvent(t, 1, 1, 2);
    await t.run((ctx) => createTestAdmin(ctx, "bracket-query-only", ["bracket_match"]));

    const bracketView = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: "bracket-query-only",
      tournamentId: seeded.tournamentId,
    });
    const managementView = await t.query(anyApi.tournaments.getAdmin, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
    });

    expect(bracketView.playerCandidates).toEqual([]);
    expect(bracketView.waitlistCandidates).toEqual([]);
    expect(managementView.playerCandidates).toHaveLength(1);
    expect(managementView.waitlistCandidates).toHaveLength(1);
  });

  it("generates exactly the eligible main quota and never assigns a waitlisted player", async () => {
    const t = createTest();
    const seeded = await seedV2TeamEvent(t, 15, 1, 15);
    const preview = await t.query(anyApi.tournaments.previewTeamGeneration, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
    });
    await expect(t.run((ctx) => ctx.db.query("tournamentParticipants").collect())).resolves.toEqual(
      [],
    );
    const generated = await t.mutation(anyApi.tournaments.generateTeams, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
      expectedRevision: preview.expectedRevision,
      previewFingerprint: preview.fingerprint,
    });
    const teams = await t.run(async (ctx) =>
      ctx.db
        .query("tournamentParticipants")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", seeded.tournamentId))
        .collect(),
    );
    const assignedPlayerIds = teams.flatMap((team) => (team.rosterPlayerIds ?? []).map(String));

    expect(generated).toMatchObject({ teamCount: 3, assignedPlayerCount: 15 });
    expect(teams).toHaveLength(3);
    expect(new Set(assignedPlayerIds)).toEqual(new Set(seeded.mainPlayerIds.map(String)));
    expect(assignedPlayerIds).not.toContain(String(seeded.waitlistPlayerIds[0]));
    await expect(t.run((ctx) => ctx.db.get(seeded.tournamentId))).resolves.toMatchObject({
      rosterStatus: "review",
      lastTeamGenerationFingerprint: preview.fingerprint,
    });
  });

  it("rejects an approval when the tournament revision changed after preview", async () => {
    const t = createTest();
    const seeded = await seedV2TeamEvent(t, 10, 0, 10);
    const preview = await t.query(anyApi.tournaments.previewTeamGeneration, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
    });
    await t.run((ctx) => ctx.db.patch(seeded.tournamentId, { revision: 2 }));

    await expect(
      t.mutation(anyApi.tournaments.generateTeams, {
        adminToken: ADMIN_TOKEN,
        tournamentId: seeded.tournamentId,
        expectedRevision: preview.expectedRevision,
        previewFingerprint: preview.fingerprint,
      }),
    ).rejects.toThrow("Roster berubah setelah preview.");
    await expect(t.run((ctx) => ctx.db.query("tournamentParticipants").collect())).resolves.toEqual(
      [],
    );
  });

  it("supports a manual player swap only when every team keeps all five role slots valid", async () => {
    const t = createTest();
    const seeded = await seedV2TeamEvent(t, 15, 0, 15);
    const preview = await t.query(anyApi.tournaments.previewTeamGeneration, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
    });
    const teamAssignments = preview.teams.map((team) => ({
      teamIndex: team.teamIndex,
      playerIds: team.players.map((player) => player.playerId),
    }));
    const firstPlayer = teamAssignments[0].playerIds[0];
    const secondPlayer = teamAssignments[1].playerIds[0];
    teamAssignments[0].playerIds[0] = secondPlayer;
    teamAssignments[1].playerIds[0] = firstPlayer;

    const adjustedPreview = await t.query(anyApi.tournaments.previewTeamGeneration, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
      teamAssignments,
    });
    expect(adjustedPreview.warnings).toContain(
      "Pembagian team diubah manual dan role coverage sudah divalidasi ulang.",
    );
    expect(adjustedPreview.teams.every((team) => team.players.length === 5)).toBe(true);
    expect(
      adjustedPreview.teams.every(
        (team) => new Set(team.players.map((player) => player.assignedRole)).size === 5,
      ),
    ).toBe(true);

    const generated = await t.mutation(anyApi.tournaments.generateTeams, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
      expectedRevision: adjustedPreview.expectedRevision,
      previewFingerprint: adjustedPreview.fingerprint,
      teamAssignments,
    });
    expect(generated.assignedPlayerCount).toBe(15);
    const stored = await t.run(async (ctx) =>
      ctx.db
        .query("tournamentParticipants")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", seeded.tournamentId))
        .collect(),
    );
    expect(new Set(stored.flatMap((team) => (team.rosterPlayerIds ?? []).map(String)))).toEqual(
      new Set(seeded.mainPlayerIds.map(String)),
    );
    expect(stored.every((team) => team.rosterRoleAssignments?.length === 5)).toBe(true);
  });

  it("rejects duplicate player IDs in a manual generation preview", async () => {
    const t = createTest();
    const seeded = await seedV2TeamEvent(t, 10, 0, 10);
    const preview = await t.query(anyApi.tournaments.previewTeamGeneration, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
    });
    const assignments = preview.teams.map((team) => ({
      teamIndex: team.teamIndex,
      playerIds: team.players.map((player) => player.playerId),
    }));
    assignments[1].playerIds[0] = assignments[0].playerIds[0];

    await expect(
      t.query(anyApi.tournaments.previewTeamGeneration, {
        adminToken: ADMIN_TOKEN,
        tournamentId: seeded.tournamentId,
        teamAssignments: assignments,
      }),
    ).rejects.toThrow("Satu peserta tidak boleh muncul pada lebih dari satu team.");
  });

  it("locks only an approved, complete five-player role-covered roster", async () => {
    const t = createTest();
    const seeded = await seedV2TeamEvent(t, 15, 0, 15);
    await expect(
      t.query(anyApi.tournaments.getPublic, { tournamentId: seeded.tournamentId }),
    ).resolves.toMatchObject({ participants: [] });
    const preview = await t.query(anyApi.tournaments.previewTeamGeneration, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
    });
    const generated = await t.mutation(anyApi.tournaments.generateTeams, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
      expectedRevision: preview.expectedRevision,
      previewFingerprint: preview.fingerprint,
    });
    await expect(
      t.mutation(anyApi.tournaments.transition, {
        adminToken: ADMIN_TOKEN,
        tournamentId: seeded.tournamentId,
        event: "mark_ready",
      }),
    ).rejects.toThrow("Kunci roster sebelum menyiapkan bracket tournament.");
    await expect(
      t.query(anyApi.tournaments.getPublic, { tournamentId: seeded.tournamentId }),
    ).resolves.toMatchObject({ participants: [] });

    await expect(
      t.mutation(anyApi.tournaments.lockRoster, {
        adminToken: ADMIN_TOKEN,
        tournamentId: seeded.tournamentId,
        expectedRevision: generated.revision,
      }),
    ).resolves.toMatchObject({ rosterStatus: "locked", revision: generated.revision + 1 });
    await expect(t.run((ctx) => ctx.db.get(seeded.tournamentId))).resolves.toMatchObject({
      rosterStatus: "locked",
      revision: generated.revision + 1,
    });
    const publicRoster = await t.query(anyApi.tournaments.getPublic, {
      tournamentId: seeded.tournamentId,
    });
    expect(publicRoster?.participants).toHaveLength(3);
    expect(publicRoster?.participants.every((participant) => participant.roster.length === 5)).toBe(
      true,
    );
    expect(JSON.stringify(publicRoster)).not.toMatch(
      /clerkUserId|profileId|whatsappName|mobileLegendId/i,
    );
    await expect(
      t.mutation(anyApi.tournaments.lockRoster, {
        adminToken: ADMIN_TOKEN,
        tournamentId: seeded.tournamentId,
        expectedRevision: generated.revision,
      }),
    ).resolves.toMatchObject({
      rosterStatus: "locked",
      revision: generated.revision + 1,
      idempotent: true,
    });
  });

  it("does not grant roster lock to a bracket-only operator", async () => {
    const t = createTest();
    const seeded = await seedV2TeamEvent(t, 10, 0, 10);
    await t.run((ctx) => createTestAdmin(ctx, "bracket-lock-only", ["bracket_match"]));
    const preview = await t.query(anyApi.tournaments.previewTeamGeneration, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
    });
    const generated = await t.mutation(anyApi.tournaments.generateTeams, {
      adminToken: ADMIN_TOKEN,
      tournamentId: seeded.tournamentId,
      expectedRevision: preview.expectedRevision,
      previewFingerprint: preview.fingerprint,
    });

    await expect(
      t.mutation(anyApi.tournaments.lockRoster, {
        adminToken: "bracket-lock-only",
        tournamentId: seeded.tournamentId,
        expectedRevision: generated.revision,
      }),
    ).rejects.toThrow("Tidak memiliki izin 'tournament_management'.");
    await expect(t.run((ctx) => ctx.db.get(seeded.tournamentId))).resolves.toMatchObject({
      rosterStatus: "review",
      revision: generated.revision,
    });
  });
});
