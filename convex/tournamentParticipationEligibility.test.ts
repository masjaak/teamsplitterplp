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
    const roomCode = `security-${suffix}`;
    const id = await ctx.db.insert("rooms", {
      roomCode,
      title: `Security ${suffix}`,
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

async function seedPlayer(
  t: ReturnType<typeof createTest>,
  room: { id: any; roomCode: string },
  clerkUserId: string,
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
      createdAt: now,
      updatedAt: now,
    });
  });
}

const INELIGIBLE = [
  ["pending", { memberStatus: "pending_review" }],
  ["rejected", { memberStatus: "rejected" }],
  ["banned", { memberStatus: "banned" }],
  ["incomplete", { province: undefined }],
  ["restricted", { moderationStatus: "security_review" }],
  ["blocked", { moderationStatus: "blocked" }],
  ["paused", { participationStatus: "paused" }],
] as const;

describe("Room participation member eligibility", () => {
  it("rejects signed-out, missing-profile, and every ineligible join before writes", async () => {
    for (const [label, overrides] of INELIGIBLE) {
      const t = createTest();
      const room = await seedRoom(t, label);
      await seedProfile(t, label, overrides);
      const caller = t.withIdentity({ subject: label, issuer: "https://clerk.test" });

      await expect(
        caller.mutation(api.tournamentParticipation.joinTournamentSolo, {
          clerkUserId: "spoofed-client-id",
          roomId: room.id,
        }),
      ).rejects.toThrow("Akses member belum tersedia");
      expect(await t.run(async (ctx) => await ctx.db.query("players").collect())).toHaveLength(0);
    }

    const t = createTest();
    const room = await seedRoom(t, "unauthenticated");
    await expect(
      t.mutation(api.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: "spoofed-client-id",
        roomId: room.id,
      }),
    ).rejects.toThrow("Unauthorized");
    await expect(
      t
        .withIdentity({ subject: "missing", issuer: "https://clerk.test" })
        .mutation(api.tournamentParticipation.joinTournamentSolo, {
          clerkUserId: "spoofed-client-id",
          roomId: room.id,
        }),
    ).rejects.toThrow("Akses member belum tersedia");
  });

  it("uses the same opaque guard for every participation query and mutation", async () => {
    const t = createTest();
    const ownRoom = await seedRoom(t, "own");
    const soloRoom = await seedRoom(t, "solo");
    const partyRoom = await seedRoom(t, "party");
    await seedProfile(t, "pending", { memberStatus: "pending_review" });
    const teammateId = await seedProfile(t, "teammate");
    await seedPlayer(t, ownRoom, "pending");
    const caller = t.withIdentity({ subject: "pending", issuer: "https://clerk.test" });

    const calls = [
      caller.query(api.tournamentParticipation.getMyTournamentParticipation, {
        roomId: ownRoom.id,
      }),
      caller.query(api.tournamentParticipation.listMemberPickerOptions, {
        clerkUserId: "spoofed-client-id",
        roomId: ownRoom.id,
      }),
      caller.mutation(api.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: "spoofed-client-id",
        roomId: soloRoom.id,
      }),
      caller.mutation(api.tournamentParticipation.joinTournamentWithParty, {
        clerkUserId: "spoofed-client-id",
        roomId: partyRoom.id,
        selectedMemberIds: [teammateId],
      }),
      caller.mutation(api.tournamentParticipation.leaveTournament, {
        clerkUserId: "spoofed-client-id",
        roomId: ownRoom.id,
      }),
    ];

    for (const call of calls) await expect(call).rejects.toThrow("Akses member belum tersedia");
    const rows = await t.run(async (ctx) => await ctx.db.query("players").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ isValid: true, status: "Ready" });
  });

  it("keeps the approved-member read, picker, join, and leave flow", async () => {
    const t = createTest();
    const room = await seedRoom(t, "approved");
    await seedProfile(t, "approved");
    await seedProfile(t, "teammate");
    const caller = t.withIdentity({ subject: "approved", issuer: "https://clerk.test" });

    await expect(
      caller.query(api.tournamentParticipation.getMyTournamentParticipation, { roomId: room.id }),
    ).resolves.toMatchObject({ status: "not_joined" });
    await expect(
      caller.query(api.tournamentParticipation.listMemberPickerOptions, {
        clerkUserId: "spoofed-client-id",
        roomId: room.id,
      }),
    ).resolves.toHaveLength(1);
    await expect(
      caller.mutation(api.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: "spoofed-client-id",
        roomId: room.id,
      }),
    ).resolves.toMatchObject({ action: "created" });
    await expect(
      caller.mutation(api.tournamentParticipation.leaveTournament, {
        clerkUserId: "spoofed-client-id",
        roomId: room.id,
      }),
    ).resolves.toMatchObject({ action: "cancelled" });
  });
});
