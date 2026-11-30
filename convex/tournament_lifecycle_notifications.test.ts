import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { notifyEventCompleted } from "./tournament_lifecycle_notifications";

async function profile(ctx: any, id: string) {
  const now = Date.now();
  return await ctx.db.insert("profiles", {
    clerkUserId: id,
    displayName: id,
    whatsappName: "08",
    ingameNickname: id,
    ingameNicknameDisplay: id,
    mobileLegendId: id,
    mainRole: "Mid",
    secondaryRole: "Roam",
    currentRank: "Epic",
    province: "DKI Jakarta",
    cityOrRegency: "Jakarta",
    reasonToJoin: "x",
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
}

describe("event completion notification", () => {
  it("notifies every participant once, with a deep link to the event", async () => {
    const t = convexTest(schema, convexModules);
    const result = await t.run(async (ctx) => {
      const now = Date.now();
      const roomId = await ctx.db.insert("rooms", {
        roomCode: "done01",
        title: "Cup",
        status: "Closed",
        registrationState: "closed",
        matchTime: "21.00",
        registrationDeadline: "20.50",
        maxPlayers: 10,
        closedMessage: "x",
        createdAt: now,
        updatedAt: now,
      });
      const tournamentId = await ctx.db.insert("tournaments", {
        roomId,
        name: "Cup",
        participantMode: "team",
        teamSize: 5,
        formatPreset: "round_robin",
        status: "completed",
        revision: 1,
        createdAt: now,
        updatedAt: now,
        createdBy: "qa",
        updatedBy: "qa",
      });
      const [a, b, c] = [
        await profile(ctx, "pa"),
        await profile(ctx, "pb"),
        await profile(ctx, "pc"),
      ];
      const playerId = await ctx.db.insert("players", {
        roomId,
        roomCode: "done01",
        profileId: a,
        name: "A",
        nickname: "A",
        mainRole: "Mid",
        secondaryRole: "Roam",
        rank: "Epic",
        status: "Ready",
        isValid: true,
        createdAt: now,
        updatedAt: now,
      } as never);
      const teamId = await ctx.db.insert("tournamentParticipants", {
        tournamentId,
        sourceType: "team",
        displayName: "Alpha",
        status: "selected",
        rosterPlayerIds: [playerId],
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert("tournamentParticipants", {
        tournamentId,
        sourceType: "player",
        sourceProfileId: b,
        displayName: "B",
        status: "selected",
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert("tournamentParticipants", {
        tournamentId,
        sourceType: "player",
        sourceProfileId: c,
        displayName: "C",
        status: "rejected",
        createdAt: now,
        updatedAt: now,
      });
      const tournament = (await ctx.db.get(tournamentId))!;
      await notifyEventCompleted(ctx, tournament, teamId);
      await notifyEventCompleted(ctx, tournament, teamId); // retry must not duplicate
      return await ctx.db.query("userNotifications").collect();
    });
    expect(result.map((n: any) => n.recipientClerkUserId).sort()).toEqual(["pa", "pb"]);
    expect(result[0]).toMatchObject({ actionType: "open_room", actionReference: "done01" });
    expect(result.find((n: any) => n.recipientClerkUserId === "pa").body).toContain("Alpha");
  });
});
