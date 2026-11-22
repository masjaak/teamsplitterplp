import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { toPublicPlayerRow } from "./dataStrip";
import { createTestSuperadmin } from "./test_admin_helpers";
import { convexModules } from "./test.setup";

function createTest() {
  return convexTest(schema, convexModules);
}

function player(overrides: Record<string, unknown> = {}) {
  return {
    _id: "player_1",
    name: "Legacy Name",
    nickname: "SafeNick",
    mainRole: "Midlaner",
    secondaryRole: "",
    rank: "Mythic",
    status: "Ready",
    isValid: true,
    createdAt: 1,
    updatedAt: 1,
    ...overrides,
  };
}

async function seedRoom(t: ReturnType<typeof createTest>, suffix: string) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const roomCode = `privacy-${suffix}`;
    const id = await ctx.db.insert("rooms", {
      roomCode,
      title: `Privacy ${suffix}`,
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

async function seedProfile(t: ReturnType<typeof createTest>, clerkUserId: string) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("profiles", {
      clerkUserId,
      displayName: "Approved Display",
      plpUsername: "approved_user",
      whatsappName: "081234567890",
      ingameNickname: "safe-nick",
      ingameNicknameDisplay: "Safe Nick",
      mobileLegendId: "mlbb-private",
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

describe("public player display privacy", () => {
  it("redacts phone/email-like values and keeps safe nickname priority", () => {
    for (const unsafe of [
      "081234567890",
      "6281234567890",
      "+62 812-3456-7890",
      "(0812) 3456 7890",
      "0812 3456 7890",
      "private@example.com",
    ]) {
      const shaped = toPublicPlayerRow(player({ name: unsafe }));
      expect(shaped.name).toBe("SafeNick");
      expect(shaped.nickname).toBe("SafeNick");
      expect(JSON.stringify(shaped)).not.toContain(unsafe);
    }

    expect(toPublicPlayerRow(player()).name).toBe("SafeNick");
    expect(
      toPublicPlayerRow(player({ name: "081234567890", nickname: "+62 812 3456 7890" })),
    ).toMatchObject({ name: "Member PLP", nickname: "Member PLP" });
    expect(
      toPublicPlayerRow(
        player({ name: "user_2abcdefghijklmnop", nickname: "profile_2abcdefghijklmnop" }),
      ),
    ).toMatchObject({ name: "Member PLP", nickname: "Member PLP" });
  });

  it("keeps WhatsApp private when an approved member joins", async () => {
    const t = createTest();
    const room = await seedRoom(t, "member");
    const profileId = await seedProfile(t, "member");
    const caller = t.withIdentity({ subject: "member", issuer: "https://clerk.test" });

    await caller.mutation(api.tournamentParticipation.joinTournamentSolo, {
      clerkUserId: "spoofed-client-id",
      roomId: room.id,
    });

    const stored = await t.run(async (ctx) => await ctx.db.query("players").collect());
    const profile = await t.run(async (ctx) => await ctx.db.get(profileId));
    const publicRows = await t.query(api.players.listPlayersByRoom, { roomCode: room.roomCode });

    expect(profile?.whatsappName).toBe("081234567890");
    expect(stored[0]).toMatchObject({ name: "Safe Nick", nickname: "safe-nick" });
    expect(JSON.stringify(stored[0])).not.toContain("081234567890");
    expect(publicRows[0]).toMatchObject({ name: "safe-nick", nickname: "safe-nick" });
    expect(JSON.stringify(publicRows)).not.toContain("081234567890");
  });

  it("sanitizes anonymous registration writes and legacy public reads", async () => {
    const t = createTest();
    const room = await seedRoom(t, "anonymous");

    await t.mutation(api.players.submitPlayerToRoom, {
      roomCode: room.roomCode,
      name: "+62 812-3456-7890",
      nickname: "GuestNick",
      mainRole: "Midlaner",
      secondaryRole: "",
      rank: "Mythic",
      status: "Ready",
    });
    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("players", {
        name: "private@example.com",
        nickname: "LegacyNick",
        mainRole: "Midlaner",
        secondaryRole: "",
        rank: "Mythic",
        status: "Ready",
        isValid: true,
        roomId: room.id,
        roomCode: room.roomCode,
        createdAt: now,
        updatedAt: now,
      });
    });

    const stored = await t.run(async (ctx) =>
      await ctx.db.query("players").withIndex("by_roomId", (q) => q.eq("roomId", room.id)).collect(),
    );
    const publicRows = await t.query(api.players.listPlayersByRoom, { roomCode: room.roomCode });

    expect(stored[0]).toMatchObject({ name: "GuestNick", nickname: "GuestNick" });
    expect(publicRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "GuestNick", nickname: "GuestNick" }),
        expect.objectContaining({ name: "LegacyNick", nickname: "LegacyNick" }),
      ]),
    );
    const publicText = publicRows
      .flatMap((row) =>
        Object.entries(row).flatMap(([key, value]) =>
          typeof value === "string" && key !== "_id" && key !== "roomId" ? [value] : [],
        ),
      )
      .join(" ");
    expect(publicText).not.toMatch(/(?:\+?62|0)[\d\s-]{8,}/);
    expect(publicText).not.toContain("private@example.com");
  });

  it("sanitizes admin profile-to-player creation without changing the private profile", async () => {
    const t = createTest();
    const room = await seedRoom(t, "admin");
    const profileId = await seedProfile(t, "admin-added-member");
    const adminToken = "public-player-admin-token";
    await t.run(async (ctx) => {
      const now = Date.now();
      await createTestSuperadmin(ctx, adminToken, { now });
    });

    const result = await t.mutation(api.players.addManualPlayerToRoom, {
      adminToken,
      roomId: room.id,
      source: "profile",
      profileId,
    });
    const stored = await t.run(async (ctx) => await ctx.db.get(result.playerId));
    const profile = await t.run(async (ctx) => await ctx.db.get(profileId));

    expect(profile?.whatsappName).toBe("081234567890");
    expect(stored).toMatchObject({ name: "Safe Nick", nickname: "Safe Nick" });
    expect(JSON.stringify(stored)).not.toContain("081234567890");
  });

  it("keeps admin player updates from persisting a private display value", async () => {
    const t = createTest();
    const room = await seedRoom(t, "admin-update");
    const adminToken = "public-player-update-admin-token";
    const playerId = await t.run(async (ctx) => {
      const now = Date.now();
      await createTestSuperadmin(ctx, adminToken, { now });
      return await ctx.db.insert("players", {
        name: "Safe Display",
        nickname: "SafeNick",
        mainRole: "Midlaner",
        secondaryRole: "",
        rank: "Mythic",
        status: "Ready",
        isValid: true,
        roomId: room.id,
        roomCode: room.roomCode,
        createdAt: now,
        updatedAt: now,
      });
    });

    await t.mutation(api.players.updatePlayer, {
      adminToken,
      id: playerId,
      patch: { name: "+62 812-3456-7890", nickname: "private@example.com" },
    });

    const stored = await t.run(async (ctx) => await ctx.db.get(playerId));
    expect(stored).toMatchObject({ name: "SafeNick", nickname: "SafeNick" });
    expect(JSON.stringify(stored)).not.toMatch(/812-3456|private@example\.com/);
  });
});
