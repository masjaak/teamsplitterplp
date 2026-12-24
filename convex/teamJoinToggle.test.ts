import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import { effectiveTeamJoinEnabled } from "./roomJoinPolicy";
import schema from "./schema";
import { createTestSuperadmin } from "./test_admin_helpers";
import { convexModules } from "./test.setup";

const ADMIN_TOKEN = "team-join-admin-token-1234567890";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedAdminSession(t: ReturnType<typeof createTest>) {
  await t.run(async (ctx) => {
    const now = Date.now();
    await createTestSuperadmin(ctx, ADMIN_TOKEN, { label: "Team Join QA Admin", now });
  });
}

async function seedRoom(
  t: ReturnType<typeof createTest>,
  suffix: string,
  overrides: Record<string, unknown> = {},
) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const roomCode = `teamjoin-${suffix}`;
    const id = await ctx.db.insert("rooms", {
      roomCode,
      title: `Team Join ${suffix}`,
      status: "Open",
      matchTime: "23.59",
      registrationDeadline: "23.58",
      registrationDeadlineAt: new Date(now + 60_000).toISOString(),
      matchAt: new Date(now + 120_000).toISOString(),
      timezoneLabel: "WIB",
      maxPlayers: 50,
      closedMessage: "Closed",
      createdAt: now,
      updatedAt: now,
      ...overrides,
    });
    return { id, roomCode };
  });
}

async function seedTeamTournament(t: ReturnType<typeof createTest>, roomId: string) {
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("tournaments", {
      roomId,
      name: `Team Tournament ${roomId}`,
      participantMode: "team",
      teamSize: 5,
      formatPreset: "single_elimination",
      status: "registration_open",
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: "Team Join QA",
      updatedBy: "Team Join QA",
    });
  });
}

async function seedProfile(
  t: ReturnType<typeof createTest>,
  clerkUserId: string,
  overrides: Record<string, unknown> = {},
) {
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
      ...overrides,
    });
  });
}

async function seedPartyPlayer(
  t: ReturnType<typeof createTest>,
  room: { id: unknown; roomCode: string },
  clerkUserId: string,
  teammateProfileIds: string[],
) {
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("players", {
      name: "Member",
      nickname: `nick-${clerkUserId}`,
      mainRole: "Midlaner",
      secondaryRole: "",
      rank: "Mythic",
      status: "Ready",
      isValid: true,
      clerkUserId,
      roomId: room.id,
      roomCode: room.roomCode,
      participationMode: "party",
      preferredTeammateProfileIds: teammateProfileIds,
      createdAt: now,
      updatedAt: now,
    });
  });
}

describe("teamJoinEnabled — admin create/edit", () => {
  it("creates a room with team join enabled by default", async () => {
    const t = createTest();
    await seedAdminSession(t);
    const result = await t.mutation(api.rooms.createRoom, {
      adminToken: ADMIN_TOKEN,
      title: "Default Room",
      maxPlayers: 10,
      closedMessage: "Closed",
    });
    const room = await t.run(async (ctx) => await ctx.db.get(result.id));
    expect(room).not.toBeNull();
    // Stored value may be undefined; effective resolver defaults to ON.
    expect(effectiveTeamJoinEnabled(room as { teamJoinEnabled?: boolean })).toBe(true);
  });

  it("creates a room with team join disabled when explicitly false", async () => {
    const t = createTest();
    await seedAdminSession(t);
    const result = await t.mutation(api.rooms.createRoom, {
      adminToken: ADMIN_TOKEN,
      title: "Solo Only Room",
      maxPlayers: 10,
      closedMessage: "Closed",
      teamJoinEnabled: false,
    });
    const room = await t.run(async (ctx) => await ctx.db.get(result.id));
    expect(room).toMatchObject({ teamJoinEnabled: false });
  });

  it("rejects non-admin createRoom attempts", async () => {
    const t = createTest();
    await expect(
      t.mutation(api.rooms.createRoom, {
        adminToken: "not-a-valid-session-token!!",
        title: "X",
      }),
    ).rejects.toThrow("Akses admin ditolak.");
  });

  it("edits a room from ON to OFF and back to ON", async () => {
    const t = createTest();
    await seedAdminSession(t);
    const room = await seedRoom(t, "edit");
    await t.mutation(api.rooms.updateRoom, {
      adminToken: ADMIN_TOKEN,
      id: room.id,
      patch: { teamJoinEnabled: false },
    });
    const off = await t.run(async (ctx) => await ctx.db.get(room.id));
    expect(off).toMatchObject({ teamJoinEnabled: false });

    await t.mutation(api.rooms.updateRoom, {
      adminToken: ADMIN_TOKEN,
      id: room.id,
      patch: { teamJoinEnabled: true },
    });
    const on = await t.run(async (ctx) => await ctx.db.get(room.id));
    expect(on).toMatchObject({ teamJoinEnabled: true });
  });

  it("rejects non-admin updateRoom attempts", async () => {
    const t = createTest();
    const room = await seedRoom(t, "noauth-edit");
    await expect(
      t.mutation(api.rooms.updateRoom, {
        adminToken: "not-a-valid-session-token!!",
        id: room.id,
        patch: { teamJoinEnabled: false },
      }),
    ).rejects.toThrow("Akses admin ditolak.");
  });

  it("rejects unauthenticated updateRoom attempts", async () => {
    const t = createTest();
    const room = await seedRoom(t, "anon-edit");
    await expect(
      t.mutation(api.rooms.updateRoom, {
        adminToken: "",
        id: room.id,
        patch: { teamJoinEnabled: false },
      }),
    ).rejects.toThrow("Akses admin ditolak.");
  });
});

describe("teamJoinEnabled — registration enforcement", () => {
  it("accepts solo when team join is ON", async () => {
    const t = createTest();
    await seedProfile(t, "member-on");
    const room = await seedRoom(t, "on");
    const caller = t.withIdentity({ subject: "member-on", issuer: "https://clerk.test" });
    const res = await caller.mutation(api.tournamentParticipation.joinTournamentSolo, {
      clerkUserId: "spoofed",
      roomId: room.id,
    });
    expect(res).toMatchObject({ action: "created" });
  });

  it("accepts party when team join is ON", async () => {
    const t = createTest();
    await seedProfile(t, "member-on-team");
    const teammateId = await seedProfile(t, "teammate-on");
    const room = await seedRoom(t, "on-team");
    await seedTeamTournament(t, room.id);
    const caller = t.withIdentity({ subject: "member-on-team", issuer: "https://clerk.test" });
    const res = await caller.mutation(api.tournamentParticipation.joinTournamentWithParty, {
      clerkUserId: "spoofed",
      roomId: room.id,
      selectedMemberIds: [teammateId],
    });
    expect(res).toMatchObject({ action: "created" });
  });

  it("accepts solo when team join is OFF", async () => {
    const t = createTest();
    await seedProfile(t, "member-off");
    const room = await seedRoom(t, "off", { teamJoinEnabled: false });
    const caller = t.withIdentity({ subject: "member-off", issuer: "https://clerk.test" });
    const res = await caller.mutation(api.tournamentParticipation.joinTournamentSolo, {
      clerkUserId: "spoofed",
      roomId: room.id,
    });
    expect(res).toMatchObject({ action: "created" });
  });

  it("rejects party when team join is OFF with the safe domain error", async () => {
    const t = createTest();
    await seedProfile(t, "member-off-team");
    const teammateId = await seedProfile(t, "teammate-off");
    const room = await seedRoom(t, "off-team", { teamJoinEnabled: false });
    await seedTeamTournament(t, room.id);
    const caller = t.withIdentity({ subject: "member-off-team", issuer: "https://clerk.test" });

    await expect(
      caller.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "spoofed",
        roomId: room.id,
        selectedMemberIds: [teammateId],
      }),
    ).rejects.toThrow("Room ini hanya membuka pendaftaran solo.");

    // No partial team record may be created.
    const rows = await t.run(async (ctx) => await ctx.db.query("players").collect());
    expect(rows).toHaveLength(0);
  });

  it("rejects member team form submission (submitTeamToRoom) when OFF", async () => {
    const t = createTest();
    await seedProfile(t, "form-member");
    const caller = t.withIdentity({ subject: "form-member", issuer: "https://clerk.test" });
    const room = await seedRoom(t, "public-team-off", { teamJoinEnabled: false });
    const mains = Array.from({ length: 5 }, (_, i) => ({
      name: `Pemain ${i}`,
      nickname: `nick-${i}`,
      mainRole: "Midlaner",
      rank: "Mythic",
      isCaptain: i === 0,
    }));
    await expect(
      caller.mutation(api.players.submitTeamToRoom, {
        roomCode: room.roomCode,
        teamName: "Tim Solo Off",
        mains,
        reserves: [],
      }),
    ).rejects.toThrow("Room ini hanya membuka pendaftaran solo.");
    const rows = await t.run(async (ctx) => await ctx.db.query("players").collect());
    expect(rows).toHaveLength(0);
  });

  it("accepts member team form submission when ON (regression)", async () => {
    const t = createTest();
    await seedProfile(t, "form-member");
    const caller = t.withIdentity({ subject: "form-member", issuer: "https://clerk.test" });
    const room = await seedRoom(t, "public-team-on");
    const mains = Array.from({ length: 5 }, (_, i) => ({
      name: `Pemain ${i}`,
      nickname: `nick-${i}`,
      mainRole: "Midlaner",
      rank: "Mythic",
      isCaptain: i === 0,
    }));
    const res = await caller.mutation(api.players.submitTeamToRoom, {
      roomCode: room.roomCode,
      teamName: "Tim Solo On",
      mains,
      reserves: [],
    });
    expect(res).toMatchObject({ inserted: 5 });
  });
});

describe("teamJoinEnabled — existing teams + compatibility", () => {
  it("keeps existing party registrations when the toggle is turned OFF", async () => {
    const t = createTest();
    await seedAdminSession(t);
    await seedProfile(t, "legacy-party-member");
    const teammateId = await seedProfile(t, "legacy-teammate");
    const room = await seedRoom(t, "legacy-party", { teamJoinEnabled: true });
    await seedPartyPlayer(t, room, "legacy-party-member", [teammateId]);

    await t.mutation(api.rooms.updateRoom, {
      adminToken: ADMIN_TOKEN,
      id: room.id,
      patch: { teamJoinEnabled: false },
    });

    const rows = await t.run(async (ctx) => await ctx.db.query("players").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      clerkUserId: "legacy-party-member",
      participationMode: "party",
    });
    expect(rows[0].preferredTeammateProfileIds).toHaveLength(1);
  });

  it("legacy room without the field defaults team join ON", async () => {
    const t = createTest();
    await seedProfile(t, "legacy-member");
    const teammateId = await seedProfile(t, "legacy-teammate2");
    const room = await seedRoom(t, "legacy-no-field");
    await seedTeamTournament(t, room.id);
    const caller = t.withIdentity({ subject: "legacy-member", issuer: "https://clerk.test" });
    await expect(
      caller.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "spoofed",
        roomId: room.id,
        selectedMemberIds: [teammateId],
      }),
    ).resolves.toMatchObject({ action: "created" });
  });

  it("isolates the toggle between rooms", async () => {
    const t = createTest();
    await seedProfile(t, "iso-member");
    const teammateId = await seedProfile(t, "iso-teammate");
    const roomA = await seedRoom(t, "iso-a", { teamJoinEnabled: false });
    const roomB = await seedRoom(t, "iso-b", { teamJoinEnabled: true });
    await seedTeamTournament(t, roomA.id);
    await seedTeamTournament(t, roomB.id);
    const caller = t.withIdentity({ subject: "iso-member", issuer: "https://clerk.test" });

    await expect(
      caller.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "spoofed",
        roomId: roomA.id,
        selectedMemberIds: [teammateId],
      }),
    ).rejects.toThrow("Room ini hanya membuka pendaftaran solo.");

    await expect(
      caller.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "spoofed",
        roomId: roomB.id,
        selectedMemberIds: [teammateId],
      }),
    ).resolves.toMatchObject({ action: "created" });
  });

  it("race safety: a concurrent party submit is rejected once the room is OFF", async () => {
    const t = createTest();
    await seedAdminSession(t);
    await seedProfile(t, "race-member");
    const teammateId = await seedProfile(t, "race-teammate");
    const room = await seedRoom(t, "race", { teamJoinEnabled: true });
    await seedTeamTournament(t, room.id);

    // Admin flips the toggle OFF, then the member tries to submit a party.
    await t.mutation(api.rooms.updateRoom, {
      adminToken: ADMIN_TOKEN,
      id: room.id,
      patch: { teamJoinEnabled: false },
    });
    const caller = t.withIdentity({ subject: "race-member", issuer: "https://clerk.test" });
    await expect(
      caller.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "spoofed",
        roomId: room.id,
        selectedMemberIds: [teammateId],
      }),
    ).rejects.toThrow("Room ini hanya membuka pendaftaran solo.");

    const rows = await t.run(async (ctx) => await ctx.db.query("players").collect());
    expect(rows).toHaveLength(0);
  });

  it("member participation query exposes the effective team-join setting", async () => {
    const t = createTest();
    await seedProfile(t, "query-member");
    const room = await seedRoom(t, "query", { teamJoinEnabled: false });
    await seedTeamTournament(t, room.id);
    const caller = t.withIdentity({ subject: "query-member", issuer: "https://clerk.test" });
    const view = await caller.query(api.tournamentParticipation.getMyTournamentParticipation, {
      roomId: room.id,
    });
    expect(view).toMatchObject({ teamJoinEnabled: false, status: "not_joined" });
  });
});
