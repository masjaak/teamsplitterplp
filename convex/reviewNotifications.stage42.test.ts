import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { describe, expect, it } from "vitest";

const ADMIN_TOKEN = "review-notification-stage42";

describe("Stage 4.2 review notifications", () => {
  it("creates exactly one visible Inbox row for each of seven canonical pending owners", async () => {
    const t = convexTest(schema, convexModules);
    const { profileIds, ownerIds, missingIdentityProfileId } = await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("adminSessions", {
        token: ADMIN_TOKEN,
        label: "Stage 4.2H QA",
        expiresAt: now + 60_000,
        createdAt: now,
      });
      const createProfile = (clerkUserId: string) =>
        ctx.db.insert("profiles", {
          clerkUserId,
          displayName: "Needs Review",
          whatsappName: "Needs Review",
          ingameNickname: clerkUserId || "missing-owner",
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
      const ownerIds = Array.from({ length: 7 }, (_, index) => `stage42h-owner-${index + 1}`);
      const profileIds = await Promise.all(ownerIds.map(createProfile));
      return {
        profileIds,
        ownerIds,
        missingIdentityProfileId: await createProfile(""),
      };
    });
    const operationId = "review-notification-stage42h-seven";
    const input = {
      adminToken: ADMIN_TOKEN,
      profileIds: [...profileIds, missingIdentityProfileId],
      title: "Pantau Inbox",
      message: "Pendaftaran masih ditinjau. Pantau Inbox untuk informasi berikutnya.",
      actionType: "open_inbox" as const,
      operationId,
    };

    await expect(
      t.query(anyApi.communityInviteCampaigns.previewReviewNotification, {
        adminToken: ADMIN_TOKEN,
        profileIds: input.profileIds,
      }),
    ).resolves.toMatchObject({
      selectedCount: 8,
      eligibleCount: 7,
      skippedCount: 1,
      skippedByReason: { missing_identity: 1 },
    });
    await expect(
      t.mutation(anyApi.communityInviteCampaigns.sendReviewNotification, input),
    ).resolves.toMatchObject({ eligibleCount: 7, inboxCreated: 7, duplicateCount: 0 });
    await expect(
      t.mutation(anyApi.communityInviteCampaigns.sendReviewNotification, input),
    ).resolves.toMatchObject({ eligibleCount: 7, inboxCreated: 0, duplicateCount: 7 });

    const notifications = await t.run((ctx) => ctx.db.query("userNotifications").collect());
    expect(notifications).toHaveLength(7);
    expect(new Set(notifications.map((row) => row.recipientClerkUserId))).toEqual(
      new Set(ownerIds),
    );
    for (const ownerId of ownerIds) {
      const owner = t.withIdentity({ subject: ownerId, issuer: "https://clerk.test" });
      const inbox = await owner.query(anyApi.notifications.listMine, {
        paginationOpts: { numItems: 20, cursor: null },
      });
      expect(inbox.page).toHaveLength(1);
      await expect(owner.query(anyApi.notifications.unreadSummary, {})).resolves.toEqual({
        count: 1,
        capped: false,
      });
    }

    const otherOwner = t.withIdentity({ subject: ownerIds[1], issuer: "https://clerk.test" });
    await expect(
      otherOwner.query(anyApi.notifications.getMine, {
        notificationId: notifications[0]._id,
      }),
    ).resolves.toBeNull();
    await expect(
      otherOwner.mutation(anyApi.notifications.markRead, {
        notificationId: notifications[0]._id,
      }),
    ).resolves.toBeNull();
    await expect(
      t.query(anyApi.notifications.listMine, {
        paginationOpts: { numItems: 20, cursor: null },
      }),
    ).rejects.toThrow("Unauthorized");
    expect(await t.run((ctx) => ctx.db.query("communityInviteJoinClaims").collect())).toHaveLength(
      0,
    );
    expect(
      await t.run(async (ctx) =>
        Promise.all(profileIds.map(async (profileId) => (await ctx.db.get(profileId))?.memberStatus)),
      ),
    ).toEqual(Array.from({ length: 7 }, () => "needs_review"));
  });

  it("previews selected recipients and sends Inbox-first with operation-scoped idempotency", async () => {
    const t = convexTest(schema, convexModules);
    const profileIds = await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("adminSessions", {
        token: ADMIN_TOKEN,
        label: "Stage 4.2 QA",
        expiresAt: now + 60_000,
        createdAt: now,
      });
      const createProfile = (clerkUserId: string, memberStatus: "needs_review" | "verified_member") =>
        ctx.db.insert("profiles", {
          clerkUserId,
          displayName: "Needs Review",
          whatsappName: "Needs Review",
          ingameNickname: clerkUserId,
          mobileLegendId: "123",
          mainRole: "Mid",
          currentRank: "Mythic",
          province: "DKI Jakarta",
          cityOrRegency: "Jakarta",
          reasonToJoin: "Review",
          cultureConsent: true,
          memberStatus,
          submittedAt: now,
          participationStatus: "active",
          allowNotifications: true,
          calendarConnected: false,
          registrationMode: "solo",
          createdAt: now,
          updatedAt: now,
        });
      return {
        noPush: await createProfile("needs-review-no-push", "needs_review"),
        withPush: await createProfile("needs-review-with-push", "needs_review"),
        skipped: await createProfile("already-verified", "verified_member"),
      };
    });

    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("pushSubscriptions", {
        clerkUserId: "needs-review-with-push",
        endpoint: "https://push.example.test/review",
        p256dh: "p256dh",
        auth: "auth",
        subscribedAt: now,
        lastSeenAt: now,
      });
    });
    const input = {
      adminToken: ADMIN_TOKEN,
      profileIds: [profileIds.noPush, profileIds.withPush, profileIds.skipped],
      title: "Lengkapi Data Pendaftaran",
      message: "Silakan buka Profile dan lengkapi data yang masih kurang.",
      actionType: "open_profile" as const,
      operationId: "review-notification-operation-1",
    };
    await expect(
      t.query(anyApi.communityInviteCampaigns.previewReviewNotification, {
        adminToken: ADMIN_TOKEN,
        profileIds: input.profileIds,
      }),
    ).resolves.toMatchObject({
      selectedCount: 3,
      eligibleCount: 2,
      skippedCount: 1,
      activePushRecipients: 1,
      withoutPushRecipients: 1,
      allowed: true,
    });
    await expect(
      t.mutation(anyApi.communityInviteCampaigns.sendReviewNotification, input),
    ).resolves.toMatchObject({
      selectedCount: 3,
      eligibleCount: 2,
      skippedCount: 1,
      inboxCreated: 2,
    });
    await expect(
      t.mutation(anyApi.communityInviteCampaigns.sendReviewNotification, input),
    ).resolves.toMatchObject({ inboxCreated: 0, duplicateCount: 2 });

    const state = await t.run(async (ctx) => ({
      noPush: await ctx.db.get(profileIds.noPush),
      withPush: await ctx.db.get(profileIds.withPush),
      skipped: await ctx.db.get(profileIds.skipped),
      notifications: await ctx.db.query("userNotifications").collect(),
      scheduled: await ctx.db.system.query("_scheduled_functions").collect(),
      claims: await ctx.db.query("communityInviteJoinClaims").collect(),
    }));
    expect(state.noPush?.memberStatus).toBe("needs_review");
    expect(state.withPush?.memberStatus).toBe("needs_review");
    expect(state.skipped?.memberStatus).toBe("verified_member");
    expect(state.notifications).toHaveLength(2);
    expect(state.notifications).toMatchObject([
      { type: "verification", actionType: "open_profile", title: input.title, body: input.message },
      { type: "verification", actionType: "open_profile", title: input.title, body: input.message },
    ]);
    expect(state.scheduled).toHaveLength(2);
    expect(state.claims).toHaveLength(0);

    await t.mutation(anyApi.communityInviteCampaigns.sendReviewNotification, {
      ...input,
      operationId: "review-notification-operation-2",
    });
    expect(await t.run((ctx) => ctx.db.query("userNotifications").collect())).toHaveLength(4);
  });

  it("rejects non-admin and unsafe review copy before writing Inbox", async () => {
    const t = convexTest(schema, convexModules);
    await expect(
      t.query(anyApi.communityInviteCampaigns.previewReviewNotification, {
        adminToken: "not-an-admin",
        profileIds: [],
      }),
    ).rejects.toThrow("Akses admin ditolak.");
    await expect(
      t.mutation(anyApi.communityInviteCampaigns.sendReviewNotification, {
        adminToken: "not-an-admin",
        profileIds: [],
        title: "<script>alert(1)</script>",
        message: "Buka https://evil.example",
        actionType: "open_inbox",
        operationId: "review-notification-operation-unsafe",
      }),
    ).rejects.toThrow("Akses admin ditolak.");
    expect(await t.run((ctx) => ctx.db.query("userNotifications").collect())).toHaveLength(0);
  });
});
