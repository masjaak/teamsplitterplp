import { describe, expect, it } from "vitest";
import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin } from "./test_admin_helpers";
import { isEligibleMemberProfile } from "./authz";

describe("member deactivation", () => {
  it("requires member-review capability and a reason, preserves history, and can be reversed", async () => {
    const t = convexTest(schema, convexModules);
    const { profileId, tournamentId, originalUpdatedAt } = await t.run(async (ctx) => {
      const now = Date.now();
      await createTestAdmin(ctx, "member-admin-session-token", ["member_review"], { label: "Review Admin" });
      await createTestAdmin(ctx, "wrong-admin-session-token", ["dashboard"], { label: "Wrong Admin" });
      const profileId = await ctx.db.insert("profiles", {
        clerkUserId: "deactivation-test", displayName: "Synthetic", whatsappName: "08123456789", ingameNickname: "Synthetic",
        mobileLegendId: "123456789", mainRole: "Mid", currentRank: "Mythic", province: "DKI Jakarta", cityOrRegency: "Jakarta",
        reasonToJoin: "Mabar", cultureConsent: true, memberStatus: "verified_member", participationStatus: "active",
        allowNotifications: true, calendarConnected: false, registrationMode: "solo", submittedAt: now, createdAt: now, updatedAt: now,
      });
      const roomId = await ctx.db.insert("rooms", { roomCode: "deactivation-test", title: "Synthetic", status: "Closed", matchTime: "20:00", registrationDeadline: "19:00", maxPlayers: 10, closedMessage: "Closed", createdAt: now, updatedAt: now });
      const tournamentId = await ctx.db.insert("tournaments", { roomId, name: "Synthetic", participantMode: "team", teamSize: 5, formatPreset: "single_elimination", status: "registration_closed", revision: 1, createdAt: now, updatedAt: now, createdBy: "test", updatedBy: "test" });
      return { profileId, tournamentId, originalUpdatedAt: now };
    });
    const args = { profileId, expectedUpdatedAt: originalUpdatedAt, deactivated: true, reason: "Requested by admin" };
    await expect(t.mutation(anyApi.profiles.setMemberDeactivation, { ...args, adminToken: "wrong-admin-session-token" })).rejects.toThrow();
    await expect(t.mutation(anyApi.profiles.setMemberDeactivation, { ...args, reason: " ", adminToken: "member-admin-session-token" })).rejects.toThrow();
    const result = await t.mutation(anyApi.profiles.setMemberDeactivation, { ...args, adminToken: "member-admin-session-token" });
    const profile = await t.run((ctx) => ctx.db.get(profileId));
    expect(profile?.membershipDeactivatedAt).toEqual(expect.any(Number));
    expect(isEligibleMemberProfile(profile)).toBe(false);
    await expect(t.withIdentity({ subject: "deactivation-test", issuer: "https://clerk.test" }).mutation(anyApi.players.submitPlayerToRoom, {
      roomCode: "missing", name: "Synthetic", nickname: "Synthetic", mainRole: "Mid", secondaryRole: "Flex", rank: "Mythic", status: "Ready",
    })).rejects.toThrow("Akses member belum tersedia.");
    const review = await t.query(anyApi.profiles.listMemberVerificationProfiles, { adminToken: "member-admin-session-token", section: "verified" });
    expect(review.rows[0]).toMatchObject({ membershipDeactivatedAt: profile?.membershipDeactivatedAt });
    expect(await t.run((ctx) => ctx.db.get(tournamentId))).not.toBeNull();
    await expect(t.mutation(anyApi.profiles.setMemberDeactivation, { ...args, adminToken: "member-admin-session-token" })).rejects.toThrow();
    const audits = await t.run((ctx) => ctx.db.query("profileVerificationAuditLogs").collect());
    expect(audits).toMatchObject([{ action: "membership_deactivated", actorLabel: "Review Admin", reason: "Requested by admin" }]);
    await t.mutation(anyApi.profiles.setMemberDeactivation, { adminToken: "member-admin-session-token", profileId, expectedUpdatedAt: result.updatedAt, deactivated: false, reason: "Approved restore" });
    expect(isEligibleMemberProfile(await t.run((ctx) => ctx.db.get(profileId)))).toBe(true);
  });
});
