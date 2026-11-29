import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestSuperadmin } from "./test_admin_helpers";

// Room participation decision (players.isValid): valid ⇄ excluded. Only a real change notifies the
// linked member, deep-linked to the room; a repeat of the same decision or a guest entry notifies nobody.
describe("room participation decision notification", () => {
  it("notifies the member once per real change", async () => {
    const t = convexTest(schema, convexModules);
    const { playerId, guestId } = await t.run(async (ctx) => {
      const now = Date.now();
      await createTestSuperadmin(ctx, "room-decision-admin");
      const roomId = await ctx.db.insert("rooms", {
        roomCode: "mabar-jumat", title: "Mabar Jumat", status: "Open", registrationState: "open",
        teamJoinEnabled: false, matchTime: "20.00", registrationDeadline: "19.00", timezoneLabel: "WIB",
        maxPlayers: 10, closedMessage: "Closed", createdAt: now, updatedAt: now,
      } as never);
      const profileId = await ctx.db.insert("profiles", {
        clerkUserId: "member-a", displayName: "A", whatsappName: "081234567890", ingameNickname: "a",
        ingameNicknameDisplay: "A", mobileLegendId: "1", mainRole: "Mid", secondaryRole: "Roam",
        currentRank: "Mythic", province: "DKI Jakarta", cityOrRegency: "Jakarta", reasonToJoin: "x",
        cultureConsent: true, memberStatus: "verified_member", submittedAt: now, participationStatus: "active",
        allowNotifications: true, calendarConnected: false, registrationMode: "solo", createdAt: now, updatedAt: now,
      } as never);
      const base = { mainRole: "Mid", secondaryRole: "Roam", rank: "Mythic", status: "Active", isValid: true, roomId, createdAt: now, updatedAt: now };
      return {
        playerId: await ctx.db.insert("players", { ...base, name: "A", nickname: "a", profileId } as never),
        guestId: await ctx.db.insert("players", { ...base, name: "Guest", nickname: "guest" } as never),
      };
    });
    const decide = (id: typeof playerId, isValid: boolean) =>
      t.mutation(api.players.markPlayerValid, { adminToken: "room-decision-admin", id, isValid });

    await decide(playerId, true); // no change
    await decide(playerId, false);
    await decide(playerId, false); // repeat
    await decide(playerId, true);
    await decide(guestId, false);

    const rows = await t.run((ctx) => ctx.db.query("userNotifications").collect());
    expect(rows.map((row) => row.title)).toEqual(["Kamu dikeluarkan dari room", "Kamu diterima di room"]);
    expect(rows.every((row) => row.recipientClerkUserId === "member-a")).toBe(true);
    expect(rows[0]).toMatchObject({ actionType: "open_room", actionReference: "mabar-jumat" });
    await expect(
      t.mutation(api.players.markPlayerValid, { adminToken: "not-a-real-admin-token", id: playerId, isValid: false }),
    ).rejects.toThrow();
  });
});
