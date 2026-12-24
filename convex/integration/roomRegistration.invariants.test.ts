import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { convexModules } from "../test.setup";

function createTest() {
  return convexTest(schema, convexModules);
}

/** The room-form endpoints accept signed-in, active members only. */
async function createMemberTest() {
  const t = createTest();
  await seedProfile(t, "room-form-member", "room-form-member");
  const { mutation } = t.withIdentity({
    subject: "room-form-member",
    issuer: "https://clerk.test",
  });
  return Object.assign(t, { submit: mutation });
}

let sequence = 0;

async function seedRoom(
  t: ReturnType<typeof createTest>,
  overrides: Partial<{
    roomCode: string;
    status: string;
    maxPlayers: number;
    registrationDeadlineAt: string | null;
    registrationDeadline: string;
    matchAt: string;
  }> = {},
) {
  const n = ++sequence;
  return await t.run(async (ctx) => {
    const now = Date.now();
    const roomCode = overrides.roomCode ?? `room-${n}`;
    const registrationDeadlineAt =
      overrides.registrationDeadlineAt === null
        ? undefined
        : (overrides.registrationDeadlineAt ?? new Date(now + 60 * 60 * 1000).toISOString());
    const id = await ctx.db.insert("rooms", {
      roomCode,
      title: `Registration ${n}`,
      status: overrides.status ?? "Open",
      matchTime: "23.59",
      registrationDeadline: overrides.registrationDeadline ?? "23.58",
      maxPlayers: overrides.maxPlayers ?? 5,
      closedMessage: "Form ditutup admin.",
      registrationDeadlineAt,
      matchAt: overrides.matchAt ?? new Date(now + 2 * 60 * 60 * 1000).toISOString(),
      timezoneLabel: "WIB",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("tournaments", {
      roomId: id,
      name: `Team Registration ${n}`,
      participantMode: "team",
      teamSize: 5,
      formatPreset: "single_elimination",
      status: "registration_open",
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: "room registration invariant test",
      updatedBy: "room registration invariant test",
    });
    return { id, roomCode };
  });
}

async function seedPlayer(
  t: ReturnType<typeof createTest>,
  room: { id: any; roomCode: string },
  nickname: string,
  options: Partial<{
    isValid: boolean;
    clerkUserId: string;
    profileId: any;
    registeredTeamName: string;
  }> = {},
) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("players", {
      name: nickname,
      nickname,
      mainRole: "Midlaner",
      secondaryRole: "",
      rank: "Mythic",
      status: "Ready",
      isValid: options.isValid ?? true,
      roomId: room.id,
      roomCode: room.roomCode,
      clerkUserId: options.clerkUserId,
      profileId: options.profileId,
      registeredTeamName: options.registeredTeamName,
      createdAt: now,
      updatedAt: now,
    });
  });
}

async function seedProfile(
  t: ReturnType<typeof createTest>,
  clerkUserId: string,
  nickname: string,
  overrides: Record<string, unknown> = {},
) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("profiles", {
      clerkUserId,
      displayName: nickname,
      whatsappName: nickname,
      ingameNickname: nickname,
      ingameNicknameDisplay: nickname,
      mobileLegendId: `mlbb-${nickname}`,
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

function solo(roomCode: string, nickname = "solo-player") {
  return {
    roomCode,
    name: "Solo Player",
    nickname,
    mainRole: "Midlaner",
    secondaryRole: "",
    rank: "Mythic",
    rankStars: 12,
    status: "Ready",
  };
}

function team(roomCode: string, suffix = "team") {
  return {
    roomCode,
    teamName: `Squad ${suffix}`,
    mains: Array.from({ length: 5 }, (_, index) => ({
      name: `Member ${suffix} ${index + 1}`,
      nickname: `${suffix}-member-${index + 1}`,
      mainRole: "Midlaner",
      secondaryRole: "",
      rank: "Mythic",
      rankStars: 10,
      isCaptain: index === 0,
    })),
    reserves: [],
  };
}

async function expectRegistrationError(promise: Promise<unknown>, code: string) {
  try {
    await promise;
    throw new Error(`Expected ${code}`);
  } catch (error) {
    expect((error as { data?: unknown }).data).toMatchObject({ code });
  }
}

async function countRoomPlayers(t: ReturnType<typeof createTest>, roomId: any) {
  return await t.run(
    async (ctx) =>
      await ctx.db
        .query("players")
        .withIndex("by_roomId", (q) => q.eq("roomId", roomId))
        .collect(),
  );
}

async function countRoomAuditLogs(t: ReturnType<typeof createTest>, roomId: any) {
  return await t.run(async (ctx) =>
    (await ctx.db.query("auditLogs").collect()).filter((row) => row.roomId === roomId),
  );
}

describe("room registration invariants", () => {
  it("keeps the legacy endpoint as a no-write update-required compatibility shim", async () => {
    const t = await createMemberTest();

    await expectRegistrationError(
      t.submit(api.players.submitPlayer, solo("", "legacy-client-without-room")),
      "CLIENT_UPDATE_REQUIRED",
    );

    const rows = await t.run(async (ctx) => await ctx.db.query("players").collect());
    expect(rows).toHaveLength(0);
  });

  it("rejects every room-form write from a guest or an unapproved member", async () => {
    const t = createTest();
    const room = await seedRoom(t, { maxPlayers: 10 });
    await seedProfile(t, "pending", "pending", { memberStatus: "pending_review" });
    const pending = t.withIdentity({ subject: "pending", issuer: "https://clerk.test" });

    for (const [caller, message] of [
      [t, "Unauthorized"],
      [pending, "Akses member belum tersedia."],
    ] as const) {
      await expect(
        caller.mutation(api.players.submitPlayer, solo(room.roomCode)),
      ).rejects.toThrow(message);
      await expect(
        caller.mutation(api.players.submitPlayerToRoom, solo(room.roomCode)),
      ).rejects.toThrow(message);
      await expect(
        caller.mutation(api.players.submitTeamToRoom, team(room.roomCode)),
      ).rejects.toThrow(message);
    }
    expect(await countRoomPlayers(t, room.id)).toHaveLength(0);
  });

  it("allows a valid solo registration and writes only its player row", async () => {
    const t = await createMemberTest();
    const room = await seedRoom(t);

    await expect(
      t.submit(api.players.submitPlayerToRoom, solo(room.roomCode)),
    ).resolves.toBeTruthy();

    const rows = await countRoomPlayers(t, room.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ nickname: "solo-player", roomId: room.id, isValid: true });
  });

  it("rejects missing, closed, expired, full, and every non-Open persisted status before writes", async () => {
    const t = await createMemberTest();
    await expectRegistrationError(
      t.submit(api.players.submitPlayerToRoom, solo("missing-room")),
      "ROOM_NOT_FOUND",
    );

    for (const status of ["Closed", "Archived", "Finished", "Disabled", "Locked"]) {
      const room = await seedRoom(t, { status });
      await expectRegistrationError(
        t.submit(api.players.submitPlayerToRoom, solo(room.roomCode, `solo-${status}`)),
        "REGISTRATION_CLOSED",
      );
      expect(await countRoomPlayers(t, room.id)).toHaveLength(0);
    }

    const expired = await seedRoom(t, {
      registrationDeadlineAt: new Date(Date.now() - 1).toISOString(),
    });
    await expectRegistrationError(
      t.submit(api.players.submitPlayerToRoom, solo(expired.roomCode, "expired")),
      "REGISTRATION_EXPIRED",
    );
    expect(await countRoomPlayers(t, expired.id)).toHaveLength(0);

    const full = await seedRoom(t, { maxPlayers: 5 });
    for (let i = 0; i < 5; i += 1) await seedPlayer(t, full, `full-${i}`);
    await expectRegistrationError(
      t.submit(api.players.submitPlayerToRoom, solo(full.roomCode, "over-capacity")),
      "ROOM_FULL",
    );
    expect(await countRoomPlayers(t, full.id)).toHaveLength(5);
  });

  it("rejects duplicate retries without adding a second player", async () => {
    const t = await createMemberTest();
    const room = await seedRoom(t);
    await t.submit(api.players.submitPlayerToRoom, solo(room.roomCode, "same-nick"));
    await expectRegistrationError(
      t.submit(api.players.submitPlayerToRoom, solo(room.roomCode, "same-nick")),
      "DUPLICATE_REGISTRATION",
    );
    expect(await countRoomPlayers(t, room.id)).toHaveLength(1);
  });

  it("accepts a complete valid team but rejects overflow and duplicate members atomically", async () => {
    const t = await createMemberTest();
    const open = await seedRoom(t, { maxPlayers: 5 });
    await expect(
      t.submit(api.players.submitTeamToRoom, team(open.roomCode, "open")),
    ).resolves.toMatchObject({
      inserted: 5,
    });
    expect(await countRoomPlayers(t, open.id)).toHaveLength(5);

    const overflow = await seedRoom(t, { maxPlayers: 5 });
    await seedPlayer(t, overflow, "already-here");
    await expectRegistrationError(
      t.submit(api.players.submitTeamToRoom, team(overflow.roomCode, "overflow")),
      "ROOM_FULL",
    );
    expect(await countRoomPlayers(t, overflow.id)).toHaveLength(1);
    expect(await countRoomAuditLogs(t, overflow.id)).toHaveLength(0);

    const duplicate = await seedRoom(t, { maxPlayers: 5 });
    const invalidTeam = team(duplicate.roomCode, "duplicate");
    invalidTeam.mains[4].nickname = invalidTeam.mains[0].nickname;
    await expectRegistrationError(
      t.submit(api.players.submitTeamToRoom, invalidTeam),
      "DUPLICATE_REGISTRATION",
    );
    expect(await countRoomPlayers(t, duplicate.id)).toHaveLength(0);
    expect(await countRoomAuditLogs(t, duplicate.id)).toHaveLength(0);

    const invalidSize = await seedRoom(t, { maxPlayers: 5 });
    const shortTeam = team(invalidSize.roomCode, "short");
    shortTeam.mains.pop();
    await expect(t.submit(api.players.submitTeamToRoom, shortTeam)).rejects.toThrow(
      "Tim harus tepat 5 pemain",
    );
    expect(await countRoomPlayers(t, invalidSize.id)).toHaveLength(0);
  });

  it("rejects a team member already registered solo instead of deleting or absorbing that row", async () => {
    const t = await createMemberTest();
    const room = await seedRoom(t, { maxPlayers: 10 });
    await seedPlayer(t, room, "already-solo");
    const conflicting = team(room.roomCode, "conflict");
    conflicting.mains[0].nickname = "already-solo";
    await expectRegistrationError(
      t.submit(api.players.submitTeamToRoom, conflicting),
      "DUPLICATE_REGISTRATION",
    );
    expect(await countRoomPlayers(t, room.id)).toHaveLength(1);
    expect(await countRoomAuditLogs(t, room.id)).toHaveLength(0);
  });

  it("applies the canonical rules to the legacy endpoint, including final-slot sequencing", async () => {
    const t = await createMemberTest();
    const room = await seedRoom(t, { maxPlayers: 5 });
    for (let i = 0; i < 4; i += 1) await seedPlayer(t, room, `legacy-existing-${i}`);
    await expect(
      t.submit(api.players.submitPlayer, solo(room.roomCode, "legacy-final")),
    ).resolves.toBeTruthy();
    await expectRegistrationError(
      t.submit(api.players.submitPlayer, solo(room.roomCode, "legacy-overflow")),
      "ROOM_FULL",
    );
    expect(await countRoomPlayers(t, room.id)).toHaveLength(5);

    const closed = await seedRoom(t, { status: "Closed" });
    await expectRegistrationError(
      t.submit(api.players.submitPlayer, solo(closed.roomCode, "legacy-closed")),
      "REGISTRATION_CLOSED",
    );
    const expired = await seedRoom(t, {
      registrationDeadlineAt: new Date(Date.now() - 1).toISOString(),
    });
    await expectRegistrationError(
      t.submit(api.players.submitPlayer, solo(expired.roomCode, "legacy-expired")),
      "REGISTRATION_EXPIRED",
    );
  });

  it("treats the exact deadline as closed and rejects malformed room timing safely", async () => {
    const t = await createMemberTest();
    const atDeadline = await seedRoom(t, {
      registrationDeadlineAt: new Date(Date.now()).toISOString(),
    });
    await expectRegistrationError(
      t.submit(api.players.submitPlayerToRoom, solo(atDeadline.roomCode, "at-deadline")),
      "REGISTRATION_EXPIRED",
    );
    const malformed = await seedRoom(t, { registrationDeadlineAt: "not-a-timestamp" });
    await expectRegistrationError(
      t.submit(api.players.submitPlayerToRoom, solo(malformed.roomCode, "malformed")),
      "INVALID_REGISTRATION_STATE",
    );
    const malformedLegacy = await seedRoom(t, {
      registrationDeadlineAt: null,
      registrationDeadline: "not-a-time",
    });
    await expectRegistrationError(
      t.submit(api.players.submitPlayerToRoom, solo(malformedLegacy.roomCode, "bad-legacy-time")),
      "INVALID_REGISTRATION_STATE",
    );
  });

  it("applies capacity and duplicate invariants to authenticated solo and party joins", async () => {
    const t = createTest();
    const clerkUserId = "member-registration-test";
    const member = t.withIdentity({ subject: clerkUserId, issuer: "https://clerk.test" });
    await seedProfile(t, clerkUserId, "member-nick");

    const open = await seedRoom(t);
    await expect(
      member.mutation(api.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: "untrusted-client-value",
        roomId: open.id,
      }),
    ).resolves.toMatchObject({ action: "created" });
    await expect(
      member.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "untrusted-client-value",
        roomId: open.id,
        selectedMemberIds: [await seedProfile(t, "teammate-registration-test", "teammate-nick")],
      }),
    ).resolves.toMatchObject({ action: "updated" });
    expect(await countRoomPlayers(t, open.id)).toHaveLength(1);

    const closed = await seedRoom(t, { status: "Closed" });
    await expectRegistrationError(
      member.mutation(api.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: "untrusted-client-value",
        roomId: closed.id,
      }),
      "REGISTRATION_CLOSED",
    );
    expect(await countRoomPlayers(t, closed.id)).toHaveLength(0);
  });

  it("reactivates a cancelled exact-owner row without creating a duplicate", async () => {
    const t = createTest();
    const room = await seedRoom(t);
    await seedProfile(t, "rejoin-owner", "rejoin-nick");
    const owner = t.withIdentity({ subject: "rejoin-owner", issuer: "https://clerk.test" });

    const created = await owner.mutation(api.tournamentParticipation.joinTournamentSolo, {
      clerkUserId: "ignored",
      roomId: room.id,
    });
    await owner.mutation(api.tournamentParticipation.leaveTournament, {
      clerkUserId: "ignored",
      roomId: room.id,
    });
    expect(await countRoomPlayers(t, room.id)).toMatchObject([
      { _id: created.id, isValid: false, status: "Batal" },
    ]);

    await t.run(async (ctx) => await ctx.db.patch(room.id, { status: "Closed" }));
    await expectRegistrationError(
      owner.mutation(api.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: "ignored",
        roomId: room.id,
      }),
      "REGISTRATION_CLOSED",
    );
    expect(await countRoomPlayers(t, room.id)).toMatchObject([
      { _id: created.id, isValid: false, status: "Batal" },
    ]);
    await t.run(async (ctx) => await ctx.db.patch(room.id, { status: "Open" }));

    await expect(
      owner.mutation(api.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: "ignored",
        roomId: room.id,
      }),
    ).resolves.toMatchObject({ id: created.id, action: "reactivated" });
    expect(await countRoomPlayers(t, room.id)).toMatchObject([
      {
        _id: created.id,
        clerkUserId: "rejoin-owner",
        participationMode: "solo",
        isValid: true,
        status: "Ready",
      },
    ]);
  });

  it("reactivates a cancelled party on the same row with a fresh validated composition", async () => {
    const t = createTest();
    const room = await seedRoom(t);
    const teammateA = await seedProfile(t, "rejoin-party-a", "rejoin-party-a-nick");
    const teammateB = await seedProfile(t, "rejoin-party-b", "rejoin-party-b-nick");
    await seedProfile(t, "rejoin-party-owner", "rejoin-party-owner-nick");
    const owner = t.withIdentity({
      subject: "rejoin-party-owner",
      issuer: "https://clerk.test",
    });

    const created = await owner.mutation(api.tournamentParticipation.joinTournamentWithParty, {
      clerkUserId: "ignored",
      roomId: room.id,
      selectedMemberIds: [teammateA],
    });
    await owner.mutation(api.tournamentParticipation.leaveTournament, {
      clerkUserId: "ignored",
      roomId: room.id,
    });
    await expect(
      owner.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "ignored",
        roomId: room.id,
        selectedMemberIds: [teammateB],
      }),
    ).resolves.toMatchObject({ id: created.id, action: "reactivated" });
    expect(await countRoomPlayers(t, room.id)).toMatchObject([
      {
        _id: created.id,
        participationMode: "party",
        preferredTeammateProfileIds: [teammateB],
        isValid: true,
      },
    ]);
  });

  it("switches solo to party and party to solo on the same canonical row", async () => {
    const t = createTest();
    const room = await seedRoom(t);
    const teammate = await seedProfile(t, "switch-teammate", "switch-mate");
    await seedProfile(t, "switch-owner", "switch-owner-nick");
    const owner = t.withIdentity({ subject: "switch-owner", issuer: "https://clerk.test" });

    const created = await owner.mutation(api.tournamentParticipation.joinTournamentSolo, {
      clerkUserId: "ignored",
      roomId: room.id,
    });
    await expect(
      owner.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "ignored",
        roomId: room.id,
        selectedMemberIds: [teammate],
      }),
    ).resolves.toMatchObject({ id: created.id, action: "updated" });
    expect(await countRoomPlayers(t, room.id)).toMatchObject([
      {
        _id: created.id,
        participationMode: "party",
        preferredTeammateProfileIds: [teammate],
        isValid: true,
      },
    ]);

    await expect(
      owner.mutation(api.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: "ignored",
        roomId: room.id,
      }),
    ).resolves.toMatchObject({ id: created.id, action: "updated" });
    const rows = await countRoomPlayers(t, room.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      _id: created.id,
      participationMode: "solo",
      isValid: true,
    });
    expect(rows[0]).not.toHaveProperty("preferredTeammateProfileIds");
  });

  it("edits an owned party atomically and keeps rapid duplicate submits idempotent", async () => {
    const t = createTest();
    const room = await seedRoom(t);
    const teammateA = await seedProfile(t, "party-a", "party-a-nick");
    const teammateB = await seedProfile(t, "party-b", "party-b-nick");
    await seedProfile(t, "party-owner", "party-owner-nick");
    const owner = t.withIdentity({ subject: "party-owner", issuer: "https://clerk.test" });

    const created = await owner.mutation(api.tournamentParticipation.joinTournamentWithParty, {
      clerkUserId: "ignored",
      roomId: room.id,
      selectedMemberIds: [teammateA],
    });
    const results = await Promise.all([
      owner.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "ignored",
        roomId: room.id,
        selectedMemberIds: [teammateB],
      }),
      owner.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "ignored",
        roomId: room.id,
        selectedMemberIds: [teammateB],
      }),
    ]);
    expect(results).toEqual([
      { id: created.id, action: "updated" },
      { id: created.id, action: "updated" },
    ]);
    expect(await countRoomPlayers(t, room.id)).toMatchObject([
      {
        _id: created.id,
        participationMode: "party",
        preferredTeammateProfileIds: [teammateB],
        isValid: true,
      },
    ]);
  });

  it("validates party preferences without treating preference targets as registrations", async () => {
    const duplicateTest = createTest();
    const duplicateRoom = await seedRoom(duplicateTest);
    const duplicateMate = await seedProfile(duplicateTest, "duplicate-mate", "duplicate-mate-nick");
    await seedProfile(duplicateTest, "duplicate-owner", "duplicate-owner-nick");
    const duplicateOwner = duplicateTest.withIdentity({
      subject: "duplicate-owner",
      issuer: "https://clerk.test",
    });
    await expectRegistrationError(
      duplicateOwner.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "ignored",
        roomId: duplicateRoom.id,
        selectedMemberIds: [duplicateMate, duplicateMate],
      }),
      "DUPLICATE_REGISTRATION",
    );
    expect(await countRoomPlayers(duplicateTest, duplicateRoom.id)).toHaveLength(0);

    const ineligibleTest = createTest();
    const ineligibleRoom = await seedRoom(ineligibleTest);
    const ineligibleMate = await seedProfile(
      ineligibleTest,
      "ineligible-mate",
      "ineligible-mate-nick",
      { memberStatus: "pending_review" },
    );
    await seedProfile(ineligibleTest, "eligible-owner", "eligible-owner-nick");
    await expect(
      ineligibleTest
        .withIdentity({ subject: "eligible-owner", issuer: "https://clerk.test" })
        .mutation(api.tournamentParticipation.joinTournamentWithParty, {
          clerkUserId: "ignored",
          roomId: ineligibleRoom.id,
          selectedMemberIds: [ineligibleMate],
        }),
    ).rejects.toThrow("Akses member belum tersedia");
    expect(await countRoomPlayers(ineligibleTest, ineligibleRoom.id)).toHaveLength(0);

    const activeTest = createTest();
    const activeRoom = await seedRoom(activeTest);
    const activeMate = await seedProfile(activeTest, "active-mate", "active-mate-nick");
    await seedProfile(activeTest, "active-owner", "active-owner-nick");
    await activeTest
      .withIdentity({ subject: "active-mate", issuer: "https://clerk.test" })
      .mutation(api.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: "ignored",
        roomId: activeRoom.id,
      });
    await expect(
      activeTest
        .withIdentity({ subject: "active-owner", issuer: "https://clerk.test" })
        .mutation(api.tournamentParticipation.joinTournamentWithParty, {
          clerkUserId: "ignored",
          roomId: activeRoom.id,
          selectedMemberIds: [activeMate],
        }),
    ).resolves.toMatchObject({ action: "created" });
    expect(await countRoomPlayers(activeTest, activeRoom.id)).toHaveLength(2);

    const claimTest = createTest();
    const claimRoom = await seedRoom(claimTest, { maxPlayers: 10 });
    const claimedMate = await seedProfile(claimTest, "claimed-mate", "claimed-mate-nick");
    await seedProfile(claimTest, "claim-owner-a", "claim-owner-a-nick");
    await seedProfile(claimTest, "claim-owner-b", "claim-owner-b-nick");
    const claims = await Promise.allSettled([
      claimTest
        .withIdentity({ subject: "claim-owner-a", issuer: "https://clerk.test" })
        .mutation(api.tournamentParticipation.joinTournamentWithParty, {
          clerkUserId: "ignored",
          roomId: claimRoom.id,
          selectedMemberIds: [claimedMate],
        }),
      claimTest
        .withIdentity({ subject: "claim-owner-b", issuer: "https://clerk.test" })
        .mutation(api.tournamentParticipation.joinTournamentWithParty, {
          clerkUserId: "ignored",
          roomId: claimRoom.id,
          selectedMemberIds: [claimedMate],
        }),
    ]);
    expect(claims.filter((result) => result.status === "fulfilled")).toHaveLength(2);
    expect(claims.filter((result) => result.status === "rejected")).toHaveLength(0);
    expect(await countRoomPlayers(claimTest, claimRoom.id)).toHaveLength(2);
  });

  it("rejects duplicate owner registration but allows an active profile as a preference target", async () => {
    const ownerTest = createTest();
    const ownerRoom = await seedRoom(ownerTest);
    const ownerProfile = await seedProfile(ownerTest, "profile-linked-owner", "new-owner-nick");
    await seedPlayer(ownerTest, ownerRoom, "old-owner-nick", { profileId: ownerProfile });
    await expectRegistrationError(
      ownerTest
        .withIdentity({ subject: "profile-linked-owner", issuer: "https://clerk.test" })
        .mutation(api.tournamentParticipation.joinTournamentSolo, {
          clerkUserId: "ignored",
          roomId: ownerRoom.id,
        }),
      "DUPLICATE_REGISTRATION",
    );
    expect(await countRoomPlayers(ownerTest, ownerRoom.id)).toHaveLength(1);

    const partyTest = createTest();
    const partyRoom = await seedRoom(partyTest);
    const linkedMate = await seedProfile(partyTest, "profile-linked-mate", "new-mate-nick");
    await seedProfile(partyTest, "profile-linked-party-owner", "party-owner-nick");
    await seedPlayer(partyTest, partyRoom, "old-mate-nick", { profileId: linkedMate });
    await expect(
      partyTest
        .withIdentity({ subject: "profile-linked-party-owner", issuer: "https://clerk.test" })
        .mutation(api.tournamentParticipation.joinTournamentWithParty, {
          clerkUserId: "ignored",
          roomId: partyRoom.id,
          selectedMemberIds: [linkedMate],
        }),
    ).resolves.toMatchObject({ action: "created" });
    expect(await countRoomPlayers(partyTest, partyRoom.id)).toHaveLength(2);
  });

  it("allows a preferred teammate to register independently in the same room", async () => {
    const t = createTest();
    const room = await seedRoom(t);
    const teammate = await seedProfile(t, "party-target-joins", "party-target-nick");
    await seedProfile(t, "party-preference-owner", "party-owner-nick");
    const owner = t.withIdentity({
      subject: "party-preference-owner",
      issuer: "https://clerk.test",
    });
    const member = t.withIdentity({ subject: "party-target-joins", issuer: "https://clerk.test" });

    const ownerJoin = await owner.mutation(api.tournamentParticipation.joinTournamentWithParty, {
      clerkUserId: "ignored",
      roomId: room.id,
      selectedMemberIds: [teammate],
    });
    const teammateJoin = await member.mutation(api.tournamentParticipation.joinTournamentSolo, {
      clerkUserId: "ignored",
      roomId: room.id,
    });
    const rows = await countRoomPlayers(t, room.id);

    expect(rows).toHaveLength(2);
    expect(rows.find((row) => row._id === ownerJoin.id)?.preferredTeammateProfileIds).toEqual([
      teammate,
    ]);
    expect(rows.find((row) => row._id === teammateJoin.id)?.profileId).toBe(teammate);
  });

  it("keeps capacity transactional for full-room switch, cancelled rejoin, and final-slot races", async () => {
    const fullSwitchTest = createTest();
    const fullSwitchRoom = await seedRoom(fullSwitchTest, { maxPlayers: 5 });
    for (let i = 0; i < 4; i += 1) {
      await seedPlayer(fullSwitchTest, fullSwitchRoom, `switch-full-${i}`);
    }
    const switchMate = await seedProfile(
      fullSwitchTest,
      "full-switch-mate",
      "full-switch-mate-nick",
    );
    await seedProfile(fullSwitchTest, "full-switch-owner", "full-switch-owner-nick");
    const switchOwner = fullSwitchTest.withIdentity({
      subject: "full-switch-owner",
      issuer: "https://clerk.test",
    });
    const switchRow = await switchOwner.mutation(api.tournamentParticipation.joinTournamentSolo, {
      clerkUserId: "ignored",
      roomId: fullSwitchRoom.id,
    });
    await expect(
      switchOwner.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "ignored",
        roomId: fullSwitchRoom.id,
        selectedMemberIds: [switchMate],
      }),
    ).resolves.toMatchObject({ id: switchRow.id, action: "updated" });
    expect(
      (await countRoomPlayers(fullSwitchTest, fullSwitchRoom.id)).filter((p) => p.isValid),
    ).toHaveLength(5);

    const rejoinTest = createTest();
    const rejoinRoom = await seedRoom(rejoinTest, { maxPlayers: 5 });
    await seedProfile(rejoinTest, "full-rejoin-owner", "full-rejoin-owner-nick");
    const rejoinOwner = rejoinTest.withIdentity({
      subject: "full-rejoin-owner",
      issuer: "https://clerk.test",
    });
    const cancelledRow = await rejoinOwner.mutation(
      api.tournamentParticipation.joinTournamentSolo,
      {
        clerkUserId: "ignored",
        roomId: rejoinRoom.id,
      },
    );
    await rejoinOwner.mutation(api.tournamentParticipation.leaveTournament, {
      clerkUserId: "ignored",
      roomId: rejoinRoom.id,
    });
    for (let i = 0; i < 5; i += 1) await seedPlayer(rejoinTest, rejoinRoom, `rejoin-full-${i}`);
    await expectRegistrationError(
      rejoinOwner.mutation(api.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: "ignored",
        roomId: rejoinRoom.id,
      }),
      "ROOM_FULL",
    );
    expect(await countRoomPlayers(rejoinTest, rejoinRoom.id)).toMatchObject([
      { _id: cancelledRow.id, isValid: false, status: "Batal" },
      { isValid: true },
      { isValid: true },
      { isValid: true },
      { isValid: true },
      { isValid: true },
    ]);

    const raceTest = createTest();
    const raceRoom = await seedRoom(raceTest, { maxPlayers: 5 });
    for (let i = 0; i < 4; i += 1) await seedPlayer(raceTest, raceRoom, `race-${i}`);
    await seedProfile(raceTest, "race-a", "race-a-nick");
    await seedProfile(raceTest, "race-b", "race-b-nick");
    const race = await Promise.allSettled([
      raceTest
        .withIdentity({ subject: "race-a", issuer: "https://clerk.test" })
        .mutation(api.tournamentParticipation.joinTournamentSolo, {
          clerkUserId: "ignored",
          roomId: raceRoom.id,
        }),
      raceTest
        .withIdentity({ subject: "race-b", issuer: "https://clerk.test" })
        .mutation(api.tournamentParticipation.joinTournamentSolo, {
          clerkUserId: "ignored",
          roomId: raceRoom.id,
        }),
    ]);
    expect(race.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(race.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect((await countRoomPlayers(raceTest, raceRoom.id)).filter((p) => p.isValid)).toHaveLength(
      5,
    );
  });

  it("serializes rejoin-versus-join, simultaneous mode switches, and edit-versus-leave", async () => {
    const finalSlotTest = createTest();
    const finalSlotRoom = await seedRoom(finalSlotTest, { maxPlayers: 5 });
    for (let i = 0; i < 4; i += 1) await seedPlayer(finalSlotTest, finalSlotRoom, `taken-${i}`);
    await seedProfile(finalSlotTest, "cancelled-racer", "cancelled-racer-nick");
    await seedProfile(finalSlotTest, "new-racer", "new-racer-nick");
    const cancelledRacer = finalSlotTest.withIdentity({
      subject: "cancelled-racer",
      issuer: "https://clerk.test",
    });
    await cancelledRacer.mutation(api.tournamentParticipation.joinTournamentSolo, {
      clerkUserId: "ignored",
      roomId: finalSlotRoom.id,
    });
    await cancelledRacer.mutation(api.tournamentParticipation.leaveTournament, {
      clerkUserId: "ignored",
      roomId: finalSlotRoom.id,
    });
    const finalSlotRace = await Promise.allSettled([
      cancelledRacer.mutation(api.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: "ignored",
        roomId: finalSlotRoom.id,
      }),
      finalSlotTest
        .withIdentity({ subject: "new-racer", issuer: "https://clerk.test" })
        .mutation(api.tournamentParticipation.joinTournamentSolo, {
          clerkUserId: "ignored",
          roomId: finalSlotRoom.id,
        }),
    ]);
    expect(finalSlotRace.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(finalSlotRace.filter((result) => result.status === "rejected")).toHaveLength(1);
    expect(
      (await countRoomPlayers(finalSlotTest, finalSlotRoom.id)).filter((p) => p.isValid),
    ).toHaveLength(5);

    const modeTest = createTest();
    const modeRoom = await seedRoom(modeTest);
    const modeMate = await seedProfile(modeTest, "mode-mate", "mode-mate-nick");
    await seedProfile(modeTest, "mode-owner", "mode-owner-nick");
    const modeOwner = modeTest.withIdentity({
      subject: "mode-owner",
      issuer: "https://clerk.test",
    });
    const modeRow = await modeOwner.mutation(api.tournamentParticipation.joinTournamentSolo, {
      clerkUserId: "ignored",
      roomId: modeRoom.id,
    });
    await Promise.all([
      modeOwner.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "ignored",
        roomId: modeRoom.id,
        selectedMemberIds: [modeMate],
      }),
      modeOwner.mutation(api.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: "ignored",
        roomId: modeRoom.id,
      }),
    ]);
    const modeRows = await countRoomPlayers(modeTest, modeRoom.id);
    expect(modeRows).toHaveLength(1);
    expect(modeRows[0]._id).toBe(modeRow.id);
    expect(["solo", "party"]).toContain(modeRows[0].participationMode);

    const editTest = createTest();
    const editRoom = await seedRoom(editTest);
    const editMateA = await seedProfile(editTest, "edit-race-a", "edit-race-a-nick");
    const editMateB = await seedProfile(editTest, "edit-race-b", "edit-race-b-nick");
    await seedProfile(editTest, "edit-race-owner", "edit-race-owner-nick");
    const editOwner = editTest.withIdentity({
      subject: "edit-race-owner",
      issuer: "https://clerk.test",
    });
    const editRow = await editOwner.mutation(api.tournamentParticipation.joinTournamentWithParty, {
      clerkUserId: "ignored",
      roomId: editRoom.id,
      selectedMemberIds: [editMateA],
    });
    const editRace = await Promise.allSettled([
      editOwner.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "ignored",
        roomId: editRoom.id,
        selectedMemberIds: [editMateB],
        expectedActive: true,
      }),
      editOwner.mutation(api.tournamentParticipation.leaveTournament, {
        clerkUserId: "ignored",
        roomId: editRoom.id,
      }),
    ]);
    expect(editRace[1].status).toBe("fulfilled");
    if (editRace[0].status === "rejected") {
      expect((editRace[0].reason as { data?: unknown }).data).toMatchObject({
        code: "INVALID_REGISTRATION_STATE",
      });
    }
    const editRows = await countRoomPlayers(editTest, editRoom.id);
    expect(editRows).toHaveLength(1);
    expect(editRows[0]._id).toBe(editRow.id);
    expect(editRows[0]).toMatchObject({ isValid: false, status: "Batal" });
    expect(editRows[0]).not.toHaveProperty("preferredTeammateProfileIds");
    await expectRegistrationError(
      editOwner.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "ignored",
        roomId: editRoom.id,
        selectedMemberIds: [editMateB],
        expectedActive: true,
      }),
      "INVALID_REGISTRATION_STATE",
    );
  });

  it("does not reactivate cross-user or anonymous legacy rows with the same nickname", async () => {
    for (const legacyOwner of ["other-owner", undefined]) {
      const t = createTest();
      const room = await seedRoom(t);
      const playerId = await seedPlayer(t, room, "shared-stage2-nick", {
        isValid: false,
        clerkUserId: legacyOwner,
      });
      await seedProfile(t, "stage2-attacker", "shared-stage2-nick");
      const attacker = t.withIdentity({
        subject: "stage2-attacker",
        issuer: "https://clerk.test",
      });

      await expectRegistrationError(
        attacker.mutation(api.tournamentParticipation.joinTournamentSolo, {
          clerkUserId: legacyOwner ?? "spoofed",
          roomId: room.id,
        }),
        "DUPLICATE_REGISTRATION",
      );
      const rows = await countRoomPlayers(t, room.id);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({
        _id: playerId,
        nickname: "shared-stage2-nick",
        isValid: false,
      });
      expect(rows[0].clerkUserId).toBe(legacyOwner);
    }
  });
});
