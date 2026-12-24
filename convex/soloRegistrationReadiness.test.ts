// Solo registration readiness (registrationPolicy = "solo_v2"):
//   no secondary role            → blocked, told before pressing the button
//   mythic rank without stars    → blocked, told before pressing the button
//   complete profile             → no blocker, join succeeds
// Regression 2026-12-23: the profile form calls the secondary role optional and the room page
// offered "Daftar solo" anyway; every press ended in a toast that vanished after a few seconds.
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";

async function setup(profile: Record<string, unknown>) {
  const t = convexTest(schema, convexModules);
  const roomId = await t.run(async (ctx) => {
    const now = Date.now();
    await ctx.db.insert("profiles", {
      clerkUserId: "u1",
      displayName: "Pak Satu",
      whatsappName: "081234567890",
      ingameNickname: "senjatarahasia",
      ingameNicknameDisplay: "SenjataRahasia",
      mobileLegendId: "123",
      mainRole: "Mid",
      currentRank: "Legend",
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
      ...profile,
    } as never);
    const roomId = await ctx.db.insert("rooms", {
      roomCode: "siap",
      title: "Siap",
      status: "Open",
      matchTime: "21.00",
      registrationDeadline: "20.50",
      registrationDeadlineAt: new Date(now + 3_600_000).toISOString(),
      matchAt: new Date(now + 7_200_000).toISOString(),
      timezoneLabel: "WIB",
      maxPlayers: 10,
      closedMessage: "Closed",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("tournaments", {
      roomId,
      name: "Siap",
      status: "registration_open",
      participantMode: "team",
      registrationPolicy: "solo_v2",
      teamSize: 5,
      formatPreset: "single_elimination",
      revision: 1,
      createdBy: "admin",
      updatedBy: "admin",
      createdAt: now,
      updatedAt: now,
    } as never);
    return roomId;
  });
  const member = t.withIdentity({ subject: "u1" });
  const args = { clerkUserId: "u1", roomId };
  return {
    view: () => member.query(api.tournamentParticipation.getMyTournamentParticipation, args),
    join: () => member.mutation(api.tournamentParticipation.joinTournamentSolo, args),
  };
}

describe("solo registration readiness", () => {
  it.each([
    ["missing secondary role", {}, /secondary role/i],
    [
      "mythic without stars",
      { secondaryRole: "EXP", currentRank: "Mythic", currentRankStars: undefined },
      /rank star/i,
    ],
  ])("announces the blocker the mutation enforces: %s", async (_name, profile, message) => {
    const { view, join } = await setup(profile);
    expect((await view()).registrationBlocker).toMatch(message);
    await expect(join()).rejects.toThrow(message);
  });

  it("has no blocker for a complete profile, and joining works", async () => {
    const { view, join } = await setup({ secondaryRole: "EXP" });
    expect((await view()).registrationBlocker).toBeNull();
    await join();
    expect((await view()).status).toBe("joined");
  });

  it("shows the nickname with the casing the member typed", async () => {
    const { view } = await setup({});
    expect((await view()).memberProfile?.ingameNickname).toBe("SenjataRahasia");
  });
});
