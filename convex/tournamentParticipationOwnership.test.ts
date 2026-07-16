import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedRoom(t: ReturnType<typeof createTest>, suffix: string) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const roomCode = `ownership-${suffix}`;
    const id = await ctx.db.insert("rooms", {
      roomCode,
      title: `Ownership ${suffix}`,
      status: "Open",
      matchTime: "23.59",
      registrationDeadline: "23.58",
      registrationDeadlineAt: new Date(now + 60_000).toISOString(),
      matchAt: new Date(now + 120_000).toISOString(),
      timezoneLabel: "WIB",
      maxPlayers: 10,
      closedMessage: "Closed",
      createdAt: now,
      updatedAt: now,
    });
    return { id, roomCode };
  });
}

async function seedProfile(
  t: ReturnType<typeof createTest>,
  clerkUserId: string,
  nickname: string,
) {
  await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("profiles", {
      clerkUserId,
      displayName: `Member ${clerkUserId}`,
      whatsappName: "081234567890",
      ingameNickname: nickname,
      ingameNicknameDisplay: nickname,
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

async function seedPlayer(
  t: ReturnType<typeof createTest>,
  room: { id: any; roomCode: string },
  nickname: string,
  clerkUserId?: string,
) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("players", {
      name: "Legacy Member",
      nickname,
      mainRole: "Midlaner",
      secondaryRole: "",
      rank: "Mythic",
      status: "Ready",
      isValid: true,
      clerkUserId,
      roomId: room.id,
      roomCode: room.roomCode,
      createdAt: now,
      updatedAt: now,
    });
  });
}

async function readPlayer(t: ReturnType<typeof createTest>, playerId: any) {
  return await t.run(async (ctx) => await ctx.db.get(playerId));
}

describe("Room leave exact ownership", () => {
  it("allows the exact authenticated owner to leave", async () => {
    const t = createTest();
    const room = await seedRoom(t, "exact");
    await seedProfile(t, "owner", "owner-nick");
    const playerId = await seedPlayer(t, room, "owner-nick", "owner");
    const owner = t.withIdentity({ subject: "owner", issuer: "https://clerk.test" });

    await expect(
      owner.mutation(api.tournamentParticipation.leaveTournament, {
        clerkUserId: "spoofed-client-id",
        roomId: room.id,
      }),
    ).resolves.toMatchObject({ action: "cancelled", id: playerId });
    expect(await readPlayer(t, playerId)).toMatchObject({ isValid: false, status: "Batal" });
  });

  it("does not claim or mutate another authenticated owner with the same nickname", async () => {
    const t = createTest();
    const room = await seedRoom(t, "cross-user");
    await seedProfile(t, "attacker", "shared-nick");
    const playerId = await seedPlayer(t, room, "shared-nick", "real-owner");
    const attacker = t.withIdentity({ subject: "attacker", issuer: "https://clerk.test" });

    await expect(
      attacker.mutation(api.tournamentParticipation.leaveTournament, {
        clerkUserId: "real-owner",
        roomId: room.id,
      }),
    ).rejects.toThrow("Kepemilikan participant belum terverifikasi");
    expect(await readPlayer(t, playerId)).toMatchObject({
      clerkUserId: "real-owner",
      nickname: "shared-nick",
      isValid: true,
      status: "Ready",
    });
  });

  it("fails closed for same-nickname anonymous legacy rows without changing them", async () => {
    const t = createTest();
    const room = await seedRoom(t, "anonymous");
    await seedProfile(t, "member", "legacy-nick");
    const playerId = await seedPlayer(t, room, "legacy-nick");
    const member = t.withIdentity({ subject: "member", issuer: "https://clerk.test" });

    await expect(
      member.query(api.tournamentParticipation.getMyTournamentParticipation, { roomId: room.id }),
    ).resolves.toMatchObject({ status: "not_joined", participant: null, canLeave: false });
    await expect(
      member.mutation(api.tournamentParticipation.leaveTournament, {
        clerkUserId: "spoofed-client-id",
        roomId: room.id,
      }),
    ).rejects.toThrow("Kepemilikan participant belum terverifikasi");
    const stored = await readPlayer(t, playerId);
    expect(stored).not.toHaveProperty("clerkUserId");
    expect(stored).toMatchObject({
      nickname: "legacy-nick",
      isValid: true,
      status: "Ready",
    });

    const publicRows = await t.query(api.players.listPlayersByRoom, { roomCode: room.roomCode });
    expect(publicRows).toHaveLength(1);
    expect(publicRows[0]).toMatchObject({ nickname: "legacy-nick", isValid: true });
  });

  it("leaves unrelated rows unchanged when the caller owns no participant", async () => {
    const t = createTest();
    const room = await seedRoom(t, "unrelated");
    await seedProfile(t, "other", "different-nick");
    const playerId = await seedPlayer(t, room, "owner-nick", "owner");
    const other = t.withIdentity({ subject: "other", issuer: "https://clerk.test" });

    await expect(
      other.mutation(api.tournamentParticipation.leaveTournament, {
        clerkUserId: "owner",
        roomId: room.id,
      }),
    ).resolves.toEqual({ action: "noop" });
    expect(await readPlayer(t, playerId)).toMatchObject({ isValid: true, status: "Ready" });
  });
});
