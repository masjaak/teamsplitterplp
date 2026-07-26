import { convexTest } from "convex-test";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { describe, expect, it } from "vitest";

function createTest() {
  return convexTest(schema, convexModules);
}

describe("Stage 4.2 pending member backend access", () => {
  it("rejects RSVP, attendance, and History while retaining Inbox", async () => {
    const t = createTest();
    const { roomId, notificationId } = await t.run(async (ctx) => {
      const now = Date.now();
      const roomId = await ctx.db.insert("rooms", {
        roomCode: "pending-guard",
        title: "Pending guard",
        status: "Open",
        matchTime: "21.00",
        registrationDeadline: "20.50",
        maxPlayers: 10,
        closedMessage: "Closed",
        createdAt: now,
        updatedAt: now,
      });
      await ctx.db.insert("profiles", {
        clerkUserId: "pending-stage42",
        displayName: "Pending",
        whatsappName: "Pending",
        ingameNickname: "pending",
        mobileLegendId: "123",
        mainRole: "Mid",
        currentRank: "Mythic",
        province: "DKI Jakarta",
        cityOrRegency: "Jakarta",
        reasonToJoin: "Review",
        cultureConsent: true,
        memberStatus: "pending_review",
        submittedAt: now,
        participationStatus: "active",
        allowNotifications: true,
        calendarConnected: false,
        registrationMode: "solo",
        createdAt: now,
        updatedAt: now,
      });
      const notificationId = await ctx.db.insert("userNotifications", {
        recipientClerkUserId: "pending-stage42",
        type: "verification",
        title: "Review",
        body: "Pantau Inbox.",
        priority: "normal",
        actionType: "open_inbox",
        createdAt: now,
        expiresAt: now + 60_000,
        pushDeliveryStatus: "queued",
      });
      return { roomId, notificationId };
    });
    const pending = t.withIdentity({ subject: "pending-stage42", issuer: "https://clerk.test" });

    await expect(
      pending.mutation(api.tournamentResponses.setMyResponse, {
        clerkUserId: "spoofed",
        roomId,
        response: "yes",
      }),
    ).rejects.toThrow("Akses member belum tersedia");
    await expect(
      pending.mutation(api.attendance.selfCheckIn, { clerkUserId: "spoofed", roomId }),
    ).rejects.toThrow("Akses member belum tersedia");
    await expect(pending.query(api.playerHistory.getPlayerHistory, {})).rejects.toThrow(
      "Akses member belum tersedia",
    );
    await expect(pending.query(api.rooms.getRoomByCode, { roomCode: "pending-guard" })).rejects.toThrow(
      "Akses member belum tersedia",
    );
    await expect(pending.query(api.brackets.getBracketBoard, { roomCode: "pending-guard" })).rejects.toThrow(
      "Akses member belum tersedia",
    );
    await expect(pending.query(api.players.listPlayersByRoom, { roomCode: "pending-guard" })).rejects.toThrow(
      "Akses member belum tersedia",
    );
    await expect(
      pending.query(api.notifications.getMine, { notificationId }),
    ).resolves.toMatchObject({ notificationId });
  });
});
