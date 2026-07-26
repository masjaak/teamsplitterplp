import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { describe, expect, it } from "vitest";

const ADMIN_TOKEN = "review-notification-stage42";

describe("Stage 4.2 review notifications", () => {
  it("lets an admin send one canonical Inbox notification to a Needs Review profile without approval", async () => {
    const t = convexTest(schema, convexModules);
    const profileId = await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("adminSessions", {
        token: ADMIN_TOKEN,
        label: "Stage 4.2 QA",
        expiresAt: now + 60_000,
        createdAt: now,
      });
      return await ctx.db.insert("profiles", {
        clerkUserId: "needs-review-stage42",
        displayName: "Needs Review",
        whatsappName: "Needs Review",
        ingameNickname: "needsreview",
        mobileLegendId: "123",
        mainRole: "Mid",
        currentRank: "Mythic",
        province: "DKI Jakarta",
        cityOrRegency: "Jakarta",
        reasonToJoin: "Review",
        cultureConsent: true,
        memberStatus: "needs_review",
        submittedAt: now,
        participationStatus: "active",
        allowNotifications: true,
        calendarConnected: false,
        registrationMode: "solo",
        createdAt: now,
        updatedAt: now,
      });
    });

    await expect(
      t.mutation(anyApi.communityInviteCampaigns.sendReviewNotification, { adminToken: ADMIN_TOKEN, profileId }),
    ).resolves.toMatchObject({ created: true });
    const state = await t.run(async (ctx) => ({
      profile: await ctx.db.get(profileId),
      notifications: await ctx.db.query("userNotifications").collect(),
    }));
    expect(state.profile?.memberStatus).toBe("needs_review");
    expect(state.notifications).toMatchObject([
      { type: "verification", actionType: "open_inbox", recipientClerkUserId: "needs-review-stage42" },
    ]);
  });
});
