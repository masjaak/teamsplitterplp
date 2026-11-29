import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin, createTestSuperadmin } from "./test_admin_helpers";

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
      ...overrides,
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

  it("keeps solo V2 registration closed before its scheduled opening time", async () => {
    const t = createTest();
    const roomId = await seedRoom(t);
    await t.run(async (ctx) => {
      await ctx.db.insert("tournaments", {
        roomId,
        name: "Scheduled V2 Opening",
        participantMode: "individual",
        teamSize: 1,
        formatPreset: "single_elimination",
        status: "registration_open",
        registrationPolicy: "solo_v2",
        revision: 1,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        createdBy: "Fixture",
        updatedBy: "Fixture",
      });
      await ctx.db.patch(roomId, {
        registrationState: "open",
        registrationStartsAt: new Date(Date.now() + 60_000).toISOString(),
      });
    });
    await seedProfile(t, "before-v2-open", { currentRankStars: 5 });
    const member = t.withIdentity({ subject: "before-v2-open", issuer: "https://clerk.test" });

    await expect(
      member.query(api.tournamentParticipation.getMyTournamentParticipation, { roomId }),
    ).resolves.toMatchObject({ canEdit: false, status: "not_joined" });
    await expect(
      member.mutation(api.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: "ignored-client-identity",
        roomId,
      }),
    ).rejects.toMatchObject({ data: { code: "REGISTRATION_CLOSED" } });
    await expect(t.run((ctx) => ctx.db.query("players").collect())).resolves.toEqual([]);
  });

  it("fills the exact individual quota, places the next solo member on waitlist, and does not auto-promote", async () => {
    const t = createTest();
    const roomId = await seedRoom(t);
    const tournamentId = await seedTournament(t, roomId, { participantMode: "individual" });
    await t.run(async (ctx) => {
      await ctx.db.patch(roomId, { maxPlayers: 4, teamJoinEnabled: false });
      await ctx.db.patch(tournamentId, { registrationPolicy: "solo_v2" });
    });
    for (let index = 1; index <= 5; index++) {
      await seedProfile(t, `quota-member-${index}`, { currentRankStars: 5 });
    }

    const mainAdmissions = [];
    for (let index = 1; index <= 4; index++) {
      const member = t.withIdentity({
        subject: `quota-member-${index}`,
        issuer: "https://clerk.test",
      });
      mainAdmissions.push(
        await member.mutation(api.tournamentParticipation.joinTournamentSolo, {
          clerkUserId: "ignored-client-identity",
          roomId,
        }),
      );
    }
    const waitlistedMember = t.withIdentity({
      subject: "quota-member-5",
      issuer: "https://clerk.test",
    });
    const waitlistAdmission = await waitlistedMember.mutation(
      api.tournamentParticipation.joinTournamentSolo,
      { clerkUserId: "ignored-client-identity", roomId },
    );
    const waitlistView = await waitlistedMember.query(
      api.tournamentParticipation.getMyTournamentParticipation,
      { roomId },
    );
    const beforeLeave = await t.run(async (ctx) => ({
      tournament: await ctx.db.get(tournamentId),
      main: await ctx.db
        .query("players")
        .withIndex("by_tournamentId_registrationState", (q) =>
          q.eq("tournamentId", tournamentId).eq("tournamentRegistrationState", "main"),
        )
        .collect(),
      waitlist: await ctx.db
        .query("players")
        .withIndex("by_tournamentId_registrationState", (q) =>
          q.eq("tournamentId", tournamentId).eq("tournamentRegistrationState", "waitlist"),
        )
        .collect(),
      entrants: await ctx.db
        .query("tournamentParticipants")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournamentId))
        .collect(),
    }));

    expect(mainAdmissions).toHaveLength(4);
    expect(waitlistAdmission).toMatchObject({ registrationState: "waitlist", queueOrder: 1 });
    expect(waitlistView).toMatchObject({ status: "waitlisted", registrationState: "waitlist" });
    expect(beforeLeave.main).toHaveLength(4);
    expect(beforeLeave.tournament?.revision).toBe(6);
    expect(beforeLeave.waitlist).toHaveLength(1);
    expect(beforeLeave.entrants).toHaveLength(4);
    expect(
      beforeLeave.entrants.every(
        (entry) => entry.sourceType === "player" && entry.status === "selected",
      ),
    ).toBe(true);

    const mainMember = t.withIdentity({ subject: "quota-member-1", issuer: "https://clerk.test" });
    await mainMember.mutation(api.tournamentParticipation.leaveTournament, {
      clerkUserId: "ignored-client-identity",
      roomId,
    });
    await expect(t.run((ctx) => ctx.db.get(tournamentId))).resolves.toMatchObject({ revision: 7 });
    await expect(
      waitlistedMember.query(api.tournamentParticipation.getMyTournamentParticipation, { roomId }),
    ).resolves.toMatchObject({
      status: "waitlisted",
      registrationState: "waitlist",
    });
    await expect(
      t.run(async (ctx) => ({
        main: await ctx.db
          .query("players")
          .withIndex("by_tournamentId_registrationState", (q) =>
            q.eq("tournamentId", tournamentId).eq("tournamentRegistrationState", "main"),
          )
          .collect(),
        waitlist: await ctx.db
          .query("players")
          .withIndex("by_tournamentId_registrationState", (q) =>
            q.eq("tournamentId", tournamentId).eq("tournamentRegistrationState", "waitlist"),
          )
          .collect(),
      })),
    ).resolves.toMatchObject({ main: expect.any(Array), waitlist: expect.any(Array) });
  });

  it("requires an audited reason to bypass the waitlist order and promotes only the selected member", async () => {
    const t = createTest();
    const roomId = await seedRoom(t);
    const tournamentId = await seedTournament(t, roomId, { participantMode: "individual" });
    await t.run(async (ctx) => {
      await ctx.db.patch(roomId, { maxPlayers: 2, teamJoinEnabled: false });
      await ctx.db.patch(tournamentId, { registrationPolicy: "solo_v2" });
      await createTestSuperadmin(ctx, "waitlist-promotion-admin", { label: "Waitlist Admin" });
    });
    for (let index = 1; index <= 4; index++) {
      await seedProfile(t, `promote-member-${index}`, { currentRankStars: 5 });
    }
    const admissions = [];
    for (let index = 1; index <= 4; index++) {
      const member = t.withIdentity({
        subject: `promote-member-${index}`,
        issuer: "https://clerk.test",
      });
      admissions.push(
        await member.mutation(api.tournamentParticipation.joinTournamentSolo, {
          clerkUserId: "ignored-client-identity",
          roomId,
        }),
      );
    }
    const firstWaiter = admissions[2];
    const secondWaiter = admissions[3];
    const fullTournament = await t.run((ctx) => ctx.db.get(tournamentId));
    await expect(
      t.mutation(api.tournaments.promoteWaitlistEntry, {
        adminToken: "waitlist-promotion-admin",
        tournamentId,
        playerId: firstWaiter.id,
        expectedRevision: fullTournament!.revision,
      }),
    ).rejects.toThrow("Belum ada slot kosong pada kuota utama.");
    await t
      .withIdentity({ subject: "promote-member-1", issuer: "https://clerk.test" })
      .mutation(api.tournamentParticipation.leaveTournament, {
        clerkUserId: "ignored-client-identity",
        roomId,
      });
    const tournament = await t.run((ctx) => ctx.db.get(tournamentId));
    const promotionArgs = {
      adminToken: "waitlist-promotion-admin",
      tournamentId,
      playerId: secondWaiter.id,
      expectedRevision: tournament!.revision,
    };

    await expect(t.mutation(api.tournaments.promoteWaitlistEntry, promotionArgs)).rejects.toThrow(
      "Alasan diperlukan untuk melewati urutan waitlist.",
    );
    await t.mutation(api.tournaments.promoteWaitlistEntry, {
      ...promotionArgs,
      reason: "Mengisi vacancy untuk jadwal hari ini",
    });
    const state = await t.run(async (ctx) => ({
      tournament: await ctx.db.get(tournamentId),
      firstWaiter: await ctx.db.get(firstWaiter.id),
      secondWaiter: await ctx.db.get(secondWaiter.id),
      participants: await ctx.db
        .query("tournamentParticipants")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournamentId))
        .collect(),
      audit: await ctx.db
        .query("auditLogs")
        .withIndex("by_roomId_createdAt", (q) => q.eq("roomId", roomId))
        .order("desc")
        .first(),
    }));

    expect(state.tournament?.revision).toBe(tournament!.revision + 1);
    expect(state.firstWaiter).toMatchObject({
      isValid: true,
      tournamentRegistrationState: "waitlist",
    });
    expect(state.secondWaiter).toMatchObject({
      isValid: true,
      tournamentRegistrationState: "main",
    });
    const selectedParticipants = state.participants.filter(
      (participant) => participant.status === "selected",
    );
    expect(selectedParticipants).toHaveLength(2);
    expect(
      selectedParticipants.some(
        (participant) => String(participant.sourcePlayerId) === String(secondWaiter.id),
      ),
    ).toBe(true);
    expect(JSON.parse(state.audit?.after ?? "{}")).toMatchObject({
      queueBypass: true,
      reason: "Mengisi vacancy untuk jadwal hari ini",
    });
  });

  it("locks an exact 1vs1 main quota and blocks member cancellation afterward", async () => {
    const t = createTest();
    const roomId = await seedRoom(t);
    const tournamentId = await seedTournament(t, roomId, {
      participantMode: "individual",
      status: "registration_open",
    });
    await t.run(async (ctx) => {
      await ctx.db.patch(roomId, { maxPlayers: 2, teamJoinEnabled: false });
      await ctx.db.patch(tournamentId, { registrationPolicy: "solo_v2", rosterStatus: "pending" });
      await createTestSuperadmin(ctx, "individual-roster-lock-admin");
    });
    for (let index = 1; index <= 3; index++) {
      await seedProfile(t, `individual-lock-${index}`, { currentRankStars: 5 });
    }
    for (let index = 1; index <= 3; index++) {
      await t
        .withIdentity({
          subject: `individual-lock-${index}`,
          issuer: "https://clerk.test",
        })
        .mutation(api.tournamentParticipation.joinTournamentSolo, {
          clerkUserId: "ignored-client-identity",
          roomId,
        });
    }
    await t.run(async (ctx) => {
      await ctx.db.patch(roomId, {
        status: "Closed",
        registrationState: "closed",
        registrationClosedAt: Date.now(),
        registrationClosedReason: "manual",
      });
      await ctx.db.patch(tournamentId, { status: "registration_closed" });
    });
    const beforeLock = await t.run(async (ctx) => ({
      tournament: await ctx.db.get(tournamentId),
      participants: await ctx.db
        .query("tournamentParticipants")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournamentId))
        .collect(),
    }));

    await expect(
      t.mutation(api.tournaments.lockRoster, {
        adminToken: "individual-roster-lock-admin",
        tournamentId,
        expectedRevision: beforeLock.tournament!.revision,
      }),
    ).resolves.toMatchObject({ rosterStatus: "locked" });
    expect(
      beforeLock.participants.filter((participant) => participant.status === "selected"),
    ).toHaveLength(2);
    // Roster lock (pending → locked) tells each selected main player once; waitlist gets nothing;
    // the idempotent second lock adds no rows.
    await t.mutation(api.tournaments.lockRoster, {
      adminToken: "individual-roster-lock-admin",
      tournamentId,
      expectedRevision: beforeLock.tournament!.revision,
    });
    const notes = await t.run((ctx) => ctx.db.query("userNotifications").collect());
    const room = await t.run((ctx) => ctx.db.get(roomId));
    expect(notes.map((row) => row.recipientClerkUserId).sort()).toEqual([
      "individual-lock-1",
      "individual-lock-2",
    ]);
    expect(notes[0]).toMatchObject({
      title: "Kamu terpilih sebagai peserta",
      actionType: "open_room",
      actionReference: room!.roomCode,
    });
    expect(beforeLock.participants).toHaveLength(2);
    await expect(
      t
        .withIdentity({ subject: "individual-lock-1", issuer: "https://clerk.test" })
        .query(api.tournamentParticipation.getMyTournamentParticipation, { roomId }),
    ).resolves.toMatchObject({ rosterStatus: "locked", canEdit: false, canLeave: false });
    await expect(
      t
        .withIdentity({ subject: "individual-lock-1", issuer: "https://clerk.test" })
        .mutation(api.tournamentParticipation.leaveTournament, {
          clerkUserId: "ignored-client-identity",
          roomId,
        }),
    ).rejects.toThrow("Roster tournament sudah dikunci. Hubungi admin untuk substitusi.");
  });

  it("requires tournament management capability for waitlist promotion", async () => {
    const t = createTest();
    const roomId = await seedRoom(t);
    const tournamentId = await seedTournament(t, roomId, { participantMode: "individual" });
    await t.run(async (ctx) => {
      await ctx.db.patch(roomId, { maxPlayers: 2, teamJoinEnabled: false });
      await ctx.db.patch(tournamentId, { registrationPolicy: "solo_v2" });
      await createTestAdmin(ctx, "bracket-only-waitlist-admin", ["bracket_match"]);
    });
    for (let index = 1; index <= 3; index++) {
      await seedProfile(t, `bracket-only-member-${index}`, { currentRankStars: 5 });
    }
    let waitlistPlayerId: Id<"players"> | undefined;
    for (let index = 1; index <= 3; index++) {
      const member = t.withIdentity({
        subject: `bracket-only-member-${index}`,
        issuer: "https://clerk.test",
      });
      const result = await member.mutation(api.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: "ignored-client-identity",
        roomId,
      });
      if (result.registrationState === "waitlist") waitlistPlayerId = result.id;
    }
    await t
      .withIdentity({ subject: "bracket-only-member-1", issuer: "https://clerk.test" })
      .mutation(api.tournamentParticipation.leaveTournament, {
        clerkUserId: "ignored-client-identity",
        roomId,
      });
    const tournament = await t.run((ctx) => ctx.db.get(tournamentId));

    await expect(
      t.mutation(api.tournaments.promoteWaitlistEntry, {
        adminToken: "bracket-only-waitlist-admin",
        tournamentId,
        playerId: waitlistPlayerId!,
        expectedRevision: tournament!.revision,
      }),
    ).rejects.toThrow("Tidak memiliki izin 'tournament_management'.");
    await expect(t.run((ctx) => ctx.db.get(waitlistPlayerId!))).resolves.toMatchObject({
      tournamentRegistrationState: "waitlist",
    });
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
