import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedRoom(t: ReturnType<typeof createTest>) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("rooms", {
      roomCode: "individual-party-block",
      title: "Individual Tournament",
      status: "Open",
      registrationState: "open",
      teamJoinEnabled: true,
      matchTime: "23.59",
      registrationDeadline: "23.58",
      registrationDeadlineAt: new Date(now + 60_000).toISOString(),
      matchAt: new Date(now + 120_000).toISOString(),
      timezoneLabel: "WIB",
      maxPlayers: 20,
      closedMessage: "Closed",
      createdAt: now,
      updatedAt: now,
    });
  });
}

async function seedTournament(
  t: ReturnType<typeof createTest>,
  roomId: string,
  options: { participantMode?: "individual" | "team"; status?: string } = {},
) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("tournaments", {
      roomId,
      name: "Individual Tournament",
      participantMode: options.participantMode ?? "individual",
      teamSize: options.participantMode === "team" ? 5 : 1,
      formatPreset: "single_elimination",
      status: options.status ?? "registration_open",
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: "test-admin",
      updatedBy: "test-admin",
    });
  });
}

async function seedProfile(t: ReturnType<typeof createTest>, clerkUserId: string) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("profiles", {
      clerkUserId,
      displayName: `Member ${clerkUserId}`,
      whatsappName: `0812345${clerkUserId.length}890`,
      ingameNickname: `nick-${clerkUserId}`,
      ingameNicknameDisplay: `Nick ${clerkUserId}`,
      mobileLegendId: `mlbb-${clerkUserId}`,
      mainRole: "Mid",
      secondaryRole: "Roam",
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

describe("tournament participation mode boundaries", () => {
  it("hides party permission and legacy room-team identity from the member projection", async () => {
    const t = createTest();
    const roomId = await seedRoom(t);
    await seedTournament(t, roomId);
    await seedProfile(t, "individual-member");
    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("players", {
        name: "Legacy Member",
        nickname: "legacy-member",
        mainRole: "Midlaner",
        secondaryRole: "Roamer",
        rank: "Mythic",
        status: "Ready",
        isValid: true,
        clerkUserId: "individual-member",
        roomId,
        roomCode: "individual-party-block",
        participationMode: "party",
        teamName: "Legacy Team Label",
        createdAt: now,
        updatedAt: now,
      });
    });

    const member = t.withIdentity({
      subject: "individual-member",
      issuer: "https://clerk.test",
    });
    const view = await member.query(api.tournamentParticipation.getMyTournamentParticipation, {
      roomId,
    });

    expect(view).toMatchObject({
      tournamentMode: "individual",
      teamJoinEnabled: false,
      participationMode: "solo",
      status: "joined",
      assignedTeam: null,
      team: null,
    });
  });

  it("waits for tournament team generation despite a legacy room team label", async () => {
    const t = createTest();
    const roomId = await seedRoom(t);
    await seedTournament(t, roomId, { participantMode: "team" });
    await seedProfile(t, "team-mode-member");
    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("players", {
        name: "Legacy Member",
        nickname: "legacy-member",
        mainRole: "Midlaner",
        secondaryRole: "Roamer",
        rank: "Mythic",
        status: "Ready",
        isValid: true,
        clerkUserId: "team-mode-member",
        roomId,
        roomCode: "individual-party-block",
        teamName: "Previous Room Team",
        createdAt: now,
        updatedAt: now,
      });
    });

    const member = t.withIdentity({ subject: "team-mode-member", issuer: "https://clerk.test" });
    await expect(
      member.query(api.tournamentParticipation.getMyTournamentParticipation, { roomId }),
    ).resolves.toMatchObject({
      tournamentMode: "team",
      status: "joined",
      assignedTeam: null,
      team: null,
      legacyRoomTeamLocked: true,
      canEdit: false,
      canLeave: false,
    });
    await expect(
      member.mutation(api.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: "ignored",
        roomId,
      }),
    ).rejects.toThrow("Team lu sudah dibentuk");
    await expect(
      member.mutation(api.tournamentParticipation.leaveTournament, {
        clerkUserId: "ignored",
        roomId,
      }),
    ).rejects.toThrow("Team lu sudah dibentuk");
  });

  it("rejects party registration even when the linked room toggle is ON", async () => {
    const t = createTest();
    const roomId = await seedRoom(t);
    await seedTournament(t, roomId);
    const teammateId = await seedProfile(t, "individual-teammate");
    await seedProfile(t, "individual-party-member");
    const member = t.withIdentity({
      subject: "individual-party-member",
      issuer: "https://clerk.test",
    });

    await expect(
      member.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "ignored-client-identity",
        roomId,
        selectedMemberIds: [teammateId],
      }),
    ).rejects.toThrow("Bareng Teman hanya tersedia untuk turnamen mode team.");
    await expect(t.run(async (ctx) => await ctx.db.query("players").collect())).resolves.toEqual(
      [],
    );
  });

  it.each(["draft", "registration_closed", "ready", "ongoing", "completed"] as const)(
    "rejects solo registration when tournament status is %s, even if the room is open",
    async (status) => {
      const t = createTest();
      const roomId = await seedRoom(t);
      await seedTournament(t, roomId, { participantMode: "team", status });
      await seedProfile(t, `closed-${status}`);
      const member = t.withIdentity({
        subject: `closed-${status}`,
        issuer: "https://clerk.test",
      });
      await expect(
        member.query(api.tournamentParticipation.getMyTournamentParticipation, { roomId }),
      ).resolves.toMatchObject({ canEdit: false, teamJoinEnabled: false });

      await expect(
        member.mutation(api.tournamentParticipation.joinTournamentSolo, {
          clerkUserId: "ignored-client-identity",
          roomId,
        }),
      ).rejects.toMatchObject({ data: { code: "REGISTRATION_CLOSED" } });
      await expect(t.run((ctx) => ctx.db.query("players").collect())).resolves.toEqual([]);
    },
  );

  it("rejects party registration after tournament registration closes", async () => {
    const t = createTest();
    const roomId = await seedRoom(t);
    await seedTournament(t, roomId, { participantMode: "team", status: "registration_closed" });
    const teammateId = await seedProfile(t, "closed-party-teammate");
    await seedProfile(t, "closed-party-member");
    const member = t.withIdentity({
      subject: "closed-party-member",
      issuer: "https://clerk.test",
    });

    await expect(
      member.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "ignored-client-identity",
        roomId,
        selectedMemberIds: [teammateId],
      }),
    ).rejects.toMatchObject({ data: { code: "REGISTRATION_CLOSED" } });
    await expect(t.run((ctx) => ctx.db.query("players").collect())).resolves.toEqual([]);
  });
});
