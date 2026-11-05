import { describe, expect, it } from "vitest";
import { convexTest } from "convex-test";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { readOpsAnalytics } from "./hermesOpsAnalytics";

describe("confirmed operational digest metrics", () => {
  it("counts delivered invitation attempts, approvals and group-specific hygiene cases from canonical ledgers", async () => {
    const t = convexTest(schema, convexModules);
    const old = { ...process.env };
    const now = Date.now();
    process.env.PLP_HERMES_NGOBROL_JID = "120363404273588697@g.us";
    delete process.env.PLP_HERMES_KOMUN_JID;
    try {
      await t.run(async (ctx) => {
        const profileId = await ctx.db.insert("profiles", {
          clerkUserId: "metrics-member", displayName: "Synthetic", whatsappName: "08123456789", ingameNickname: "Synthetic",
          mobileLegendId: "123456789", mainRole: "Mid", currentRank: "Mythic", province: "DKI Jakarta", cityOrRegency: "Jakarta",
          reasonToJoin: "Mabar", cultureConsent: true, memberStatus: "verified_member", participationStatus: "active",
          allowNotifications: true, calendarConnected: false, registrationMode: "solo", createdAt: now, updatedAt: now,
        });
        const campaignId = await ctx.db.insert("notificationCampaigns", { type: "community_invite", title: "t", notificationTitle: "t", body: "b", status: "completed", recipientMode: "selected", selectedProfileIds: [profileId], inviteUrl: "https://chat.whatsapp.com/Test123", createdBy: "test", createdAt: now, updatedAt: now, idempotencyKey: "metrics" });
        const invitationId = await ctx.db.insert("hermesInvitationOutbox", { profileId, campaignId, groupId: "120363404273588697@g.us", status: "delivered", attemptCount: 1, createdAt: now, updatedAt: now, availableAt: now, deliveredAt: now, messageId: "synthetic-message" });
        await ctx.db.insert("hermesInvitationAttempts", { invitationId, attempt: 1, status: "delivered", startedAt: now - 100, finishedAt: now, messageId: "synthetic-message" });
        const actorAdminId = await ctx.db.insert("admins", { username: "metrics", passwordHash: "x", salt: "x", iterations: 1, label: "Metrics", createdAt: now });
        await ctx.db.insert("profileVerificationAuditLogs", { profileId, action: "member_status_changed", actorLabel: "Admin Review", actorAdminId, beforeStatus: "pending_review", afterStatus: "verified_member", reason: "Synthetic", createdAt: now });
        await ctx.db.insert("profileVerificationAuditLogs", { profileId, action: "membership_deactivated", actorLabel: "Admin Review", actorAdminId, reason: "Synthetic deactivation", createdAt: now });
        await ctx.db.insert("hermesMembershipHygieneCases", { groupId: "120363404273588697@g.us", normalizedPhone: "628123456789", record: { normalizedPhone: "628123456789", state: "HELD", reasonCode: "website_identity_missing", updatedAt: now } });
        await ctx.db.insert("hermesAgents", {
          agentId: "plp-hermes", name: "Synthetic", environment: "test", whatsappConnected: true,
          opsHealth: {
            cleanup: { status: "completed", lastScanAt: now, groups: { ngobrol: {
              groupId: "120363404273588697@g.us", available: true, participants: 0, valid: 1,
              invalidCandidates: 0, memberActionRequired: 0, held: 1, errors: 1, failed: 1, removed: 0,
            } } },
            membershipHygiene: { lastFreshCheckAt: now, totalTracked: 2 },
            reconciliation: { lastScanAt: now, dryRun: true, participantsTotal: 99, held: 99, errors: 99, removed: 99 },
          },
          createdAt: now, updatedAt: now,
        });
        return true;
      });
      const report = await t.run(async (ctx) => {
        const analytics = await readOpsAnalytics(ctx, "plp-hermes", now);
        return analytics.reportWindow(now - 60_000, now + 1);
      });
      expect(report.operations.whatsappInvitations).toMatchObject({ available: true, sent: 1, delivered: 1, attempted: 1 });
      expect(report.operations.approvals).toMatchObject({ available: true, manual: 1, automatic: 0 });
      expect(report.operations.memberManagement).toMatchObject({ available: true, deactivated: 1, reactivated: 0 });
      expect(report.operations.reconciliation.ngobrol).toMatchObject({ available: true, pendingReview: 1, missingIdentityReview: 1, casesUpdated: 1 });
      expect(report.operations.reconciliation.ngobrol).toMatchObject({ scanAvailable: true, participants: 2, held: 1, errors: 1, failed: 1, removed: 0 });
      expect(report.operations.reconciliation.komun).toMatchObject({ available: false });
    } finally {
      for (const key of ["PLP_HERMES_NGOBROL_JID", "PLP_HERMES_KOMUN_JID"]) {
        if (old[key] === undefined) delete process.env[key]; else process.env[key] = old[key];
      }
    }
  });
});
