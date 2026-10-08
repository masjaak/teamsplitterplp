import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { createTestSuperadmin } from "./test_admin_helpers";
import { convexModules } from "./test.setup";

const ADMIN_TOKEN = "prod-repro-admin-token-0987654321";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedAdminSession(t: ReturnType<typeof createTest>) {
  await t.run(async (ctx) => {
    const now = Date.now();
    await createTestSuperadmin(ctx, ADMIN_TOKEN, { label: "Prod Repro QA Admin", now });
  });
}

// Mirrors the exact production shape of room `tn6uxn` (PLP Tourney
// Season 3): created 2026-08-01 00:01 WIB BEFORE the per-room team-join
// feature shipped, never edited since (updatedAt === createdAt), and with
// NO teamJoinEnabled field ever stored (nor any registration lifecycle
// fields). This is the room that reproduces the "Bareng Temen shows when
// it shouldn't" report.
async function seedProdTn6uxnFixture(t: ReturnType<typeof createTest>) {
  return await t.run(async (ctx) => {
    const createdAt = 1785517272702;
    return await ctx.db.insert("rooms", {
      roomCode: "tn6uxn",
      title: "PLP Tourney Season 3",
      status: "Open",
      matchTime: "20.00",
      registrationDeadline: "23.58",
      registrationDeadlineAt: "2026-08-05T23:58:00.000Z",
      matchAt: "2026-08-05T20:00:00.000Z",
      timezoneLabel: "WIB",
      maxPlayers: 200,
      closedMessage: "Pendaftaran sudah ditutup",
      createdAt,
      updatedAt: createdAt,
    });
  });
}

async function openRegistrationForTeamJoinTest(t: ReturnType<typeof createTest>, roomId: string) {
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.patch(roomId, {
      registrationState: "open",
      registrationDeadlineAt: new Date(now + 60_000).toISOString(),
      matchAt: new Date(now + 120_000).toISOString(),
    });
  });
}

describe("production reproduction — room tn6uxn never had teamJoinEnabled written", () => {
  it("mirrors the production record: no teamJoinEnabled, updatedAt === createdAt", async () => {
    const t = createTest();
    const id = await seedProdTn6uxnFixture(t);
    const room = await t.run(async (ctx) => await ctx.db.get(id));
    expect(room).toMatchObject({
      roomCode: "tn6uxn",
      status: "Open",
    });
    expect((room as { updatedAt: number }).updatedAt).toBe(
      (room as { createdAt: number }).createdAt,
    );
    expect("teamJoinEnabled" in (room as Record<string, unknown>)).toBe(false);
    expect("registrationState" in (room as Record<string, unknown>)).toBe(false);
  });

  it("fails closed when the legacy room has no canonical tournament mode", async () => {
    const t = createTest();
    await seedProfile(t, "prod-member-a");
    const teammateId = await seedProfile(t, "prod-member-b");
    const id = await seedProdTn6uxnFixture(t);
    await openRegistrationForTeamJoinTest(t, id);

    const caller = t.withIdentity({ subject: "prod-member-a", issuer: "https://clerk.test" });
    const view = await caller.query(api.tournamentParticipation.getMyTournamentParticipation, {
      roomId: id,
    });
    // A legacy room defaults the toggle ON, but missing tournament mode must
    // still keep the party option unavailable.
    expect(view).toMatchObject({
      tournamentMode: null,
      teamJoinEnabled: false,
      status: "not_joined",
    });

    await expect(
      caller.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "spoofed",
        roomId: id,
        selectedMemberIds: [teammateId],
      }),
    ).rejects.toThrow("Bareng Teman hanya tersedia untuk turnamen mode team.");
  });

  it("canonical OFF fix path: updateRoom with teamJoinEnabled:false flips the effective setting", async () => {
    const t = createTest();
    await seedAdminSession(t);
    await seedProfile(t, "prod-member-c");
    const id = await seedProdTn6uxnFixture(t);
    await seedTeamTournament(t, id);
    await openRegistrationForTeamJoinTest(t, id);

    await t.mutation(api.rooms.updateRoom, {
      adminToken: ADMIN_TOKEN,
      id,
      patch: { teamJoinEnabled: false },
    });

    const caller = t.withIdentity({ subject: "prod-member-c", issuer: "https://clerk.test" });
    const view = await caller.query(api.tournamentParticipation.getMyTournamentParticipation, {
      roomId: id,
    });
    expect(view).toMatchObject({ teamJoinEnabled: false, status: "not_joined" });

    const teammateId = await t.run(async (ctx) => {
      return await ctx.db.insert("profiles", {
        clerkUserId: "prod-member-d",
        displayName: "Member D",
        whatsappName: "081200000004",
        ingameNickname: "nick-d",
        ingameNicknameDisplay: "Nick D",
        mobileLegendId: "mlbb-d",
        mainRole: "Mid",
        currentRank: "Mythic",
        province: "DKI Jakarta",
        cityOrRegency: "Jakarta",
        reasonToJoin: "Community",
        cultureConsent: true,
        memberStatus: "verified_member",
        submittedAt: Date.now(),
        participationStatus: "active",
        allowNotifications: true,
        calendarConnected: false,
        registrationMode: "solo",
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    });
    await expect(
      caller.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "spoofed",
        roomId: id,
        selectedMemberIds: [teammateId],
      }),
    ).rejects.toThrow("Room ini hanya membuka pendaftaran solo.");

    const rows = await t.run(async (ctx) => await ctx.db.query("players").collect());
    expect(rows).toHaveLength(0);
  });
});

async function seedProfile(t: ReturnType<typeof createTest>, clerkUserId: string) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("profiles", {
      clerkUserId,
      displayName: `Member ${clerkUserId}`,
      whatsappName: "081234567890",
      ingameNickname: `nick-${clerkUserId}`,
      ingameNicknameDisplay: `Nick ${clerkUserId}`,
      mobileLegendId: `mlbb-${clerkUserId}`,
      mainRole: "Mid",
      currentRank: "Mythic",
      province: "DKI Jakarta",
      cityOrRegency: "Jakarta",
      reasonToJoin: "Community",
      cultureConsent: true,
      memberStatus: "verified_member",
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

async function seedTeamTournament(t: ReturnType<typeof createTest>, roomId: string) {
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("tournaments", {
      roomId,
      name: "PLP Tourney Season 3",
      participantMode: "team",
      teamSize: 5,
      formatPreset: "single_elimination",
      status: "registration_open",
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: "Prod Repro QA Admin",
      updatedBy: "Prod Repro QA Admin",
    });
  });
}
