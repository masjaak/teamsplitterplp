import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { convexModules } from "../test.setup";

function createTest() {
  return convexTest(schema, convexModules);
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
        : overrides.registrationDeadlineAt ?? new Date(now + 60 * 60 * 1000).toISOString();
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
    return { id, roomCode };
  });
}

async function seedPlayer(
  t: ReturnType<typeof createTest>,
  room: { id: any; roomCode: string },
  nickname: string,
  options: Partial<{ isValid: boolean; clerkUserId: string; registeredTeamName: string }> = {},
) {
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("players", {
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
      registeredTeamName: options.registeredTeamName,
      createdAt: now,
      updatedAt: now,
    });
  });
}

async function seedProfile(t: ReturnType<typeof createTest>, clerkUserId: string, nickname: string) {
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
  return await t.run(async (ctx) =>
    await ctx.db.query("players").withIndex("by_roomId", (q) => q.eq("roomId", roomId)).collect(),
  );
}

async function countRoomAuditLogs(t: ReturnType<typeof createTest>, roomId: any) {
  return await t.run(async (ctx) =>
    (await ctx.db.query("auditLogs").collect()).filter((row) => row.roomId === roomId),
  );
}

describe("room registration invariants", () => {
  it("keeps the legacy endpoint as a no-write update-required compatibility shim", async () => {
    const t = createTest();

    await expectRegistrationError(
      t.mutation(api.players.submitPlayer, solo("", "legacy-client-without-room")),
      "CLIENT_UPDATE_REQUIRED",
    );

    const rows = await t.run(async (ctx) => await ctx.db.query("players").collect());
    expect(rows).toHaveLength(0);
  });

  it("allows a valid solo registration and writes only its player row", async () => {
    const t = createTest();
    const room = await seedRoom(t);

    await expect(t.mutation(api.players.submitPlayerToRoom, solo(room.roomCode))).resolves.toBeTruthy();

    const rows = await countRoomPlayers(t, room.id);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ nickname: "solo-player", roomId: room.id, isValid: true });
  });

  it("rejects missing, closed, expired, full, and every non-Open persisted status before writes", async () => {
    const t = createTest();
    await expectRegistrationError(
      t.mutation(api.players.submitPlayerToRoom, solo("missing-room")),
      "ROOM_NOT_FOUND",
    );

    for (const status of ["Closed", "Archived", "Finished", "Disabled", "Locked"]) {
      const room = await seedRoom(t, { status });
      await expectRegistrationError(
        t.mutation(api.players.submitPlayerToRoom, solo(room.roomCode, `solo-${status}`)),
        "REGISTRATION_CLOSED",
      );
      expect(await countRoomPlayers(t, room.id)).toHaveLength(0);
    }

    const expired = await seedRoom(t, { registrationDeadlineAt: new Date(Date.now() - 1).toISOString() });
    await expectRegistrationError(
      t.mutation(api.players.submitPlayerToRoom, solo(expired.roomCode, "expired")),
      "REGISTRATION_EXPIRED",
    );
    expect(await countRoomPlayers(t, expired.id)).toHaveLength(0);

    const full = await seedRoom(t, { maxPlayers: 5 });
    for (let i = 0; i < 5; i += 1) await seedPlayer(t, full, `full-${i}`);
    await expectRegistrationError(
      t.mutation(api.players.submitPlayerToRoom, solo(full.roomCode, "over-capacity")),
      "ROOM_FULL",
    );
    expect(await countRoomPlayers(t, full.id)).toHaveLength(5);
  });

  it("rejects duplicate retries without adding a second player", async () => {
    const t = createTest();
    const room = await seedRoom(t);
    await t.mutation(api.players.submitPlayerToRoom, solo(room.roomCode, "same-nick"));
    await expectRegistrationError(
      t.mutation(api.players.submitPlayerToRoom, solo(room.roomCode, "same-nick")),
      "DUPLICATE_REGISTRATION",
    );
    expect(await countRoomPlayers(t, room.id)).toHaveLength(1);
  });

  it("accepts a complete valid team but rejects overflow and duplicate members atomically", async () => {
    const t = createTest();
    const open = await seedRoom(t, { maxPlayers: 5 });
    await expect(t.mutation(api.players.submitTeamToRoom, team(open.roomCode, "open"))).resolves.toMatchObject({
      inserted: 5,
    });
    expect(await countRoomPlayers(t, open.id)).toHaveLength(5);

    const overflow = await seedRoom(t, { maxPlayers: 5 });
    await seedPlayer(t, overflow, "already-here");
    await expectRegistrationError(
      t.mutation(api.players.submitTeamToRoom, team(overflow.roomCode, "overflow")),
      "ROOM_FULL",
    );
    expect(await countRoomPlayers(t, overflow.id)).toHaveLength(1);
    expect(await countRoomAuditLogs(t, overflow.id)).toHaveLength(0);

    const duplicate = await seedRoom(t, { maxPlayers: 5 });
    const invalidTeam = team(duplicate.roomCode, "duplicate");
    invalidTeam.mains[4].nickname = invalidTeam.mains[0].nickname;
    await expectRegistrationError(
      t.mutation(api.players.submitTeamToRoom, invalidTeam),
      "DUPLICATE_REGISTRATION",
    );
    expect(await countRoomPlayers(t, duplicate.id)).toHaveLength(0);
    expect(await countRoomAuditLogs(t, duplicate.id)).toHaveLength(0);

    const invalidSize = await seedRoom(t, { maxPlayers: 5 });
    const shortTeam = team(invalidSize.roomCode, "short");
    shortTeam.mains.pop();
    await expect(t.mutation(api.players.submitTeamToRoom, shortTeam)).rejects.toThrow(
      "Tim harus tepat 5 pemain",
    );
    expect(await countRoomPlayers(t, invalidSize.id)).toHaveLength(0);
  });

  it("rejects a team member already registered solo instead of deleting or absorbing that row", async () => {
    const t = createTest();
    const room = await seedRoom(t, { maxPlayers: 10 });
    await seedPlayer(t, room, "already-solo");
    const conflicting = team(room.roomCode, "conflict");
    conflicting.mains[0].nickname = "already-solo";
    await expectRegistrationError(
      t.mutation(api.players.submitTeamToRoom, conflicting),
      "DUPLICATE_REGISTRATION",
    );
    expect(await countRoomPlayers(t, room.id)).toHaveLength(1);
    expect(await countRoomAuditLogs(t, room.id)).toHaveLength(0);
  });

  it("applies the canonical rules to the legacy endpoint, including final-slot sequencing", async () => {
    const t = createTest();
    const room = await seedRoom(t, { maxPlayers: 5 });
    for (let i = 0; i < 4; i += 1) await seedPlayer(t, room, `legacy-existing-${i}`);
    await expect(t.mutation(api.players.submitPlayer, solo(room.roomCode, "legacy-final"))).resolves.toBeTruthy();
    await expectRegistrationError(
      t.mutation(api.players.submitPlayer, solo(room.roomCode, "legacy-overflow")),
      "ROOM_FULL",
    );
    expect(await countRoomPlayers(t, room.id)).toHaveLength(5);

    const closed = await seedRoom(t, { status: "Closed" });
    await expectRegistrationError(
      t.mutation(api.players.submitPlayer, solo(closed.roomCode, "legacy-closed")),
      "REGISTRATION_CLOSED",
    );
    const expired = await seedRoom(t, { registrationDeadlineAt: new Date(Date.now() - 1).toISOString() });
    await expectRegistrationError(
      t.mutation(api.players.submitPlayer, solo(expired.roomCode, "legacy-expired")),
      "REGISTRATION_EXPIRED",
    );
  });

  it("treats the exact deadline as closed and rejects malformed room timing safely", async () => {
    const t = createTest();
    const atDeadline = await seedRoom(t, { registrationDeadlineAt: new Date(Date.now()).toISOString() });
    await expectRegistrationError(
      t.mutation(api.players.submitPlayerToRoom, solo(atDeadline.roomCode, "at-deadline")),
      "REGISTRATION_EXPIRED",
    );
    const malformed = await seedRoom(t, { registrationDeadlineAt: "not-a-timestamp" });
    await expectRegistrationError(
      t.mutation(api.players.submitPlayerToRoom, solo(malformed.roomCode, "malformed")),
      "INVALID_REGISTRATION_STATE",
    );
    const malformedLegacy = await seedRoom(t, {
      registrationDeadlineAt: null,
      registrationDeadline: "not-a-time",
    });
    await expectRegistrationError(
      t.mutation(api.players.submitPlayerToRoom, solo(malformedLegacy.roomCode, "bad-legacy-time")),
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
    await expectRegistrationError(
      member.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "untrusted-client-value",
        roomId: open.id,
        selectedMemberIds: [await seedProfile(t, "teammate-registration-test", "teammate-nick")],
      }),
      "DUPLICATE_REGISTRATION",
    );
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
});
