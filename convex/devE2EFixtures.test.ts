import { afterEach, describe, expect, it, vi } from "vitest";
import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin, createTestSuperadmin } from "./test_admin_helpers";

const FIXTURE_TARGET = "formal-peccary-255";
const ROLES = ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner"];

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedEvent(
  t: ReturnType<typeof createTest>,
  options: { name?: string; capacity?: number; initialMain?: number; roomCode?: string } = {},
) {
  return t.run(async (ctx) => {
    const now = Date.now();
    const capacity = options.capacity ?? 32;
    const roomCode = options.roomCode ?? `T2E2E${capacity}${now}`;
    const roomId = await ctx.db.insert("rooms", {
      roomCode,
      title: options.name ?? "PLP V2 E2E Fixture Event",
      status: "Open",
      registrationState: "open",
      registrationOpenedAt: now,
      maxPlayers: capacity * 5,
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
      name: options.name ?? "PLP V2 E2E Fixture Event",
      participantMode: "team",
      teamSize: 5,
      formatPreset: "double_elimination",
      status: "registration_open",
      registrationPolicy: "solo_v2",
      rosterStatus: "pending",
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: "E2E fixture",
      updatedBy: "E2E fixture",
    });
    const mainPlayerIds = [];
    for (let index = 0; index < (options.initialMain ?? 1); index++) {
      mainPlayerIds.push(
        await ctx.db.insert("players", {
          roomId,
          roomCode,
          tournamentId,
          tournamentRegistrationState: "main",
          tournamentNicknameKey: `real-member-${index}`,
          clerkUserId: `user_real_member_${index}`,
          participationMode: "solo",
          name: `PLP V2 E2E Member ${index}`,
          nickname: `PLPV2E2EMember${index}`,
          mainRole: "Jungle",
          secondaryRole: "Roam",
          rank: "Mythic",
          rankStars: 10,
          status: "Ready",
          isValid: true,
          createdAt: now + index,
          updatedAt: now + index,
        }),
      );
    }
    return { roomId, roomCode, tournamentId, mainPlayerIds, now };
  });
}

async function seedPendingProfile(t: ReturnType<typeof createTest>, clerkUserId: string) {
  return t.run(async (ctx) => {
    const now = Date.now();
    return ctx.db.insert("profiles", {
      clerkUserId,
      displayName: "PLP V2 E2E Member A",
      whatsappName: "628000000001",
      ingameNickname: "t2e2emembera",
      ingameNicknameDisplay: "T2E2E-MemberA",
      mobileLegendId: "123456789012",
      mlbbId: "123456789012",
      mlbbServerId: "8310",
      mainRole: "Jungle",
      secondaryRole: "Roam",
      currentRank: "Mythical Glory",
      currentRankStars: 50,
      province: "Jawa Barat",
      cityOrRegency: "Kota Bandung",
      alreadyJoinedCommunityGroup: "no",
      reasonToJoin: "Development E2E fixture profile.",
      cultureConsent: true,
      memberStatus: "pending_review",
      whatsappReconciliationState: "WAITING_WHATSAPP_RECONCILIATION",
      whatsappReconciliationRequestedAt: now,
      whatsappReconciliationReason: "profile_completed",
      submittedAt: now,
      participationStatus: "active",
      allowNotifications: true,
      calendarConnected: false,
      registrationMode: "solo",
      createdAt: now,
      updatedAt: now,
    });
  });
}

describe("temporary development E2E fixtures", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("recovers only a lower-case fixture room code after a partial UI commit", async () => {
    const t = createTest();
    vi.stubEnv("PLP_V2_E2E_FIXTURE_TARGET", FIXTURE_TARGET);
    const adminToken = await t.run((ctx) => createTestSuperadmin(ctx, "fixture-superadmin"));
    const event = await seedEvent(t, { roomCode: "t2e2e32partial" });

    await expect(
      t.query(anyApi.devE2EFixtures.findTestEventByRoomCode, {
        adminToken,
        roomCode: "T2E2E32PARTIAL",
      }),
    ).resolves.toEqual({ tournamentId: event.tournamentId, roomId: event.roomId });
  });

  it("creates a fixed, idempotent 160-player-ready roster fixture", async () => {
    const t = createTest();
    vi.stubEnv("PLP_V2_E2E_FIXTURE_TARGET", FIXTURE_TARGET);
    const adminToken = await t.run((ctx) => createTestSuperadmin(ctx, "fixture-superadmin"));
    const event = await seedEvent(t, { initialMain: 1, roomCode: "t2e2e32seed" });

    const first = await t.mutation(anyApi.devE2EFixtures.seedRosterParticipants, {
      adminToken,
      tournamentId: event.tournamentId,
    });
    const retry = await t.mutation(anyApi.devE2EFixtures.seedRosterParticipants, {
      adminToken,
      tournamentId: event.tournamentId,
    });

    expect(first.count).toBe(159);
    expect(retry.playerIds).toEqual(first.playerIds);
    expect(new Set(first.playerIds).size).toBe(159);
    const fixtureRows = await t.run(async (ctx) =>
      ctx.db
        .query("players")
        .withIndex("by_tournamentId_registrationState", (q) =>
          q.eq("tournamentId", event.tournamentId).eq("tournamentRegistrationState", "main"),
        )
        .take(161),
    );
    expect(fixtureRows).toHaveLength(160);
    expect(new Set(fixtureRows.map((row) => row._id)).size).toBe(160);
    const generatedRows = fixtureRows.filter(
      (row) => row.manualNote === "tournament-v2-e2e-fixture-v1",
    );
    expect(new Set(generatedRows.map((row) => row.mainRole))).toEqual(new Set(ROLES));
    expect(new Set(generatedRows.map((row) => row.rank))).toEqual(
      new Set([
        "Mythical Immortal",
        "Mythical Glory",
        "Mythical Honor",
        "Mythic",
        "Legend",
        "Epic",
      ]),
    );
    expect(generatedRows).toHaveLength(159);
  });

  it("requires the real superadmin capability and exact test-profile identity before simulating the external proof", async () => {
    const t = createTest();
    vi.stubEnv("PLP_V2_E2E_FIXTURE_TARGET", FIXTURE_TARGET);
    const adminToken = await t.run((ctx) => createTestSuperadmin(ctx, "fixture-superadmin"));
    const operatorToken = await t.run((ctx) =>
      createTestAdmin(ctx, "fixture-operator", ["bracket_match"]),
    );
    const profileId = await seedPendingProfile(t, "user_test_member_a");
    const member = t.withIdentity({ subject: "user_test_member_a", issuer: "https://clerk.test" });
    const event = await seedEvent(t, { capacity: 2, initialMain: 0 });

    await expect(
      member.mutation(anyApi.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: "user_test_member_a",
        roomId: event.roomId,
      }),
    ).rejects.toThrow("Akses member belum tersedia.");
    await expect(
      t.mutation(anyApi.devE2EFixtures.grantTestMembershipFixture, {
        adminToken: operatorToken,
        profileId,
        expectedClerkUserId: "user_test_member_a",
      }),
    ).rejects.toThrow();
    await expect(
      t.mutation(anyApi.devE2EFixtures.grantTestMembershipFixture, {
        adminToken,
        profileId,
        expectedClerkUserId: "user_wrong_identity",
      }),
    ).rejects.toThrow("Test profile identity does not match.");

    await expect(
      t.mutation(anyApi.devE2EFixtures.grantTestMembershipFixture, {
        adminToken,
        profileId,
        expectedClerkUserId: "user_test_member_a",
      }),
    ).resolves.toMatchObject({ fixtureApplied: true, memberStatus: "verified_member" });
    await expect(
      member.mutation(anyApi.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: "user_test_member_a",
        roomId: event.roomId,
      }),
    ).resolves.toMatchObject({ action: "created", registrationState: "main" });
  });

  it("expires only an active bracket-only E2E operator session", async () => {
    const t = createTest();
    vi.stubEnv("PLP_V2_E2E_FIXTURE_TARGET", FIXTURE_TARGET);
    const superadminToken = await t.run((ctx) => createTestSuperadmin(ctx, "fixture-superadmin"));
    const operatorToken = await t.run((ctx) =>
      createTestAdmin(ctx, "plp_v2_e2e_operator_session", ["bracket_match"]),
    );
    const operator = await t.run((ctx) =>
      ctx.db
        .query("admins")
        .withIndex("by_username", (q) => q.eq("username", "plp_v2_e2e_operator_session"))
        .unique(),
    );
    expect(operator).toBeTruthy();

    await expect(
      t.mutation(anyApi.devE2EFixtures.expireTestAdminSessions, {
        adminToken: superadminToken,
        targetAdminId: operator!._id,
      }),
    ).resolves.toMatchObject({ expiredSessions: 1 });
    await expect(
      t.query(anyApi.auth.getCurrentAdminAccess, { adminToken: operatorToken }),
    ).resolves.toBeNull();
    await expect(
      t.query(anyApi.auth.getCurrentAdmin, { adminToken: operatorToken }),
    ).resolves.toBeNull();
  });

  it("removes only recorded E2E event, participant, and test-profile rows", async () => {
    const t = createTest();
    vi.stubEnv("PLP_V2_E2E_FIXTURE_TARGET", FIXTURE_TARGET);
    const adminToken = await t.run((ctx) => createTestSuperadmin(ctx, "fixture-superadmin"));
    const event = await seedEvent(t, {
      capacity: 2,
      initialMain: 1,
      roomCode: "t2e2e2cleanup",
    });
    const profileId = await seedPendingProfile(t, "user_test_member_a");
    const playerId = event.mainPlayerIds[0];
    const adminNotifications = await t.run(async (ctx) => {
      const admin = await ctx.db
        .query("admins")
        .withIndex("by_username", (q) => q.eq("username", "fixture_superadmin"))
        .unique();
      if (!admin) throw new Error("Fixture superadmin was not seeded.");
      const now = Date.now();
      const fixtureNotificationId = await ctx.db.insert("userNotifications", {
        recipientClerkUserId: `admin:${String(admin._id)}`,
        recipientAdminId: admin._id,
        type: "verification",
        title: "Member baru menunggu verifikasi",
        body: "PLP V2 E2E Member A masuk ke Pending Review.",
        priority: "high",
        actionType: "none",
        sourceType: "member_verification",
        sourceReference: String(profileId),
        dedupeKey: `member-pending-review:${String(profileId)}:fixture-audit`,
        createdAt: now,
        expiresAt: now + 86_400_000,
      });
      const unrelatedNotificationId = await ctx.db.insert("userNotifications", {
        recipientClerkUserId: `admin:${String(admin._id)}`,
        recipientAdminId: admin._id,
        type: "verification",
        title: "Unrelated member notification",
        body: "Keep this record.",
        priority: "normal",
        actionType: "none",
        sourceType: "member_verification",
        sourceReference: "unrelated-profile-id",
        dedupeKey: "member-pending-review:unrelated-profile-id:other-audit",
        createdAt: now,
        expiresAt: now + 86_400_000,
      });
      return { fixtureNotificationId, unrelatedNotificationId };
    });
    const unrelated = await seedEvent(t, {
      name: "Unrelated dev event",
      capacity: 2,
      initialMain: 1,
    });
    await t.run(async (ctx) => {
      await ctx.db.insert("profileVerificationAuditLogs", {
        profileId,
        action: "dev_e2e_test_membership_fixture",
        actorLabel: "E2E fixture",
        afterStatus: "verified_member",
        createdAt: Date.now(),
      });
      await ctx.db.delete(event.tournamentId);
    });

    await expect(
      t.mutation(anyApi.devE2EFixtures.cleanupDevE2EFixtures, {
        adminToken,
        tournamentId: event.tournamentId,
        roomId: event.roomId,
        playerIds: [playerId],
        clerkUserIds: ["user_real_member_0", "user_test_member_a"],
      }),
    ).resolves.toMatchObject({ deletedPlayers: 1, deletedProfiles: 1, deletedRoom: true });

    await expect(
      t.run(async (ctx) => ({
        event: await ctx.db.get(event.tournamentId),
        room: await ctx.db.get(event.roomId),
        player: await ctx.db.get(playerId),
        profile: await ctx.db.get(profileId),
        fixtureNotification: await ctx.db.get(adminNotifications.fixtureNotificationId),
        unrelatedNotification: await ctx.db.get(adminNotifications.unrelatedNotificationId),
        unrelatedRoom: await ctx.db.get(unrelated.roomId),
        unrelatedPlayer: await ctx.db.get(unrelated.mainPlayerIds[0]),
      })),
    ).resolves.toMatchObject({
      event: null,
      room: null,
      player: null,
      profile: null,
      fixtureNotification: null,
      unrelatedNotification: { _id: adminNotifications.unrelatedNotificationId },
      unrelatedRoom: { _id: unrelated.roomId },
      unrelatedPlayer: { _id: unrelated.mainPlayerIds[0] },
    });
  });
});
