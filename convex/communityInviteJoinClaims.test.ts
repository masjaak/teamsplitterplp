import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import {
  JOIN_CLAIM_RESUBMISSION_COOLDOWN_MS,
  joinClaimCanTransition,
} from "./communityInviteJoinClaims";
import schema from "./schema";
import { createTestSuperadmin } from "./test_admin_helpers";
import { convexModules } from "./test.setup";

const ADMIN_TOKEN = "join-claim-admin-token";

function createTest() {
  return convexTest(schema, convexModules);
}

const asUser = (t: ReturnType<typeof createTest>, clerkUserId: string) =>
  t.withIdentity({ subject: clerkUserId, issuer: "https://clerk.test" });

async function seedClaimableInvite(t: ReturnType<typeof createTest>, clerkUserId = "join-claim-owner") {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const profileId = await ctx.db.insert("profiles", {
      clerkUserId,
      displayName: "Pak Claim",
      whatsappName: "Pak Claim",
      ingameNickname: `claim-${clerkUserId}`,
      mobileLegendId: "123456789",
      mainRole: "Mid",
      currentRank: "Mythic",
      province: "DKI Jakarta",
      cityOrRegency: "Jakarta Selatan",
      reasonToJoin: "Mabar",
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
    const campaignId = await ctx.db.insert("notificationCampaigns", {
      type: "community_invite",
      title: "Join claim test",
      notificationTitle: "Undangan komunitas",
      body: "Buka Inbox untuk undangan grup resmi.",
      status: "completed",
      recipientMode: "selected",
      selectedProfileIds: [profileId],
      inviteUrl: "https://chat.whatsapp.com/AbCdEf123456",
      createdBy: "Join Claim QA",
      createdAt: now,
      updatedAt: now,
      idempotencyKey: `join-claim-campaign:${clerkUserId}`,
    });
    const notificationId = await ctx.db.insert("userNotifications", {
      recipientClerkUserId: clerkUserId,
      type: "community_invite",
      title: "Undangan komunitas",
      body: "Buka Inbox untuk undangan grup resmi.",
      priority: "high",
      actionType: "community_invite",
      sourceType: "community_invite",
      sourceReference: String(campaignId),
      createdAt: now,
      expiresAt: now + 48 * 60 * 60 * 1000,
    });
    const recipientId = await ctx.db.insert("notificationCampaignRecipients", {
      campaignId,
      profileId,
      recipientClerkUserId: clerkUserId,
      eligibilitySnapshot: "eligible",
      processingState: "inbox_created",
      notificationId,
      inboxCreatedAt: now,
      ctaClickedAt: now,
      createdAt: now,
    });
    await createTestSuperadmin(ctx, ADMIN_TOKEN, { label: "Join Claim QA Admin", now });
    return { profileId, campaignId, recipientId, notificationId };
  });
}

describe("Inbox Stage 3 join claim contract", () => {
  // Lifecycle: none -> pending -> confirmed, and confirmed never changes
  // member verification. Rejected -> pending is covered after the first
  // implementation exists; this Red test pins the missing public contract.
  it("creates an idempotent pending claim for the exact clicked invite owner", async () => {
    const t = createTest();
    const invite = await seedClaimableInvite(t);
    await t.run(async (ctx) => {
      await ctx.db.insert("hermesFeatureFlags", {
        agentId: "plp-hermes",
        featureKey: "admin_bridge",
        enabled: true,
        updatedAt: Date.now(),
      });
    });

    const first = await asUser(t, "join-claim-owner").mutation(
      anyApi.communityInviteJoinClaims.submitMyJoinClaim,
      { notificationId: invite.notificationId },
    );
    const repeated = await asUser(t, "join-claim-owner").mutation(
      anyApi.communityInviteJoinClaims.submitMyJoinClaim,
      { notificationId: invite.notificationId },
    );

    expect(first).toMatchObject({ status: "pending", attemptCount: 1 });
    expect(repeated).toEqual(first);
    expect(await t.run((ctx) => ctx.db.get(invite.profileId))).toMatchObject({
      memberStatus: "needs_review",
      whatsappReconciliationState: "WAITING_WHATSAPP_RECONCILIATION",
    });
    const outbox = await t.run((ctx) => ctx.db.query("hermesOutboundEvents").collect());
    expect(outbox).toHaveLength(1);
    expect(outbox[0]).toMatchObject({ eventType: "join_claim_pending", status: "pending" });
  });

  it("documents the only valid lifecycle transitions", () => {
    expect(joinClaimCanTransition("pending", "confirmed")).toBe(true);
    expect(joinClaimCanTransition("pending", "rejected")).toBe(true);
    expect(joinClaimCanTransition("rejected", "pending")).toBe(true);
    expect(joinClaimCanTransition("confirmed", "pending")).toBe(false);
    expect(joinClaimCanTransition("confirmed", "rejected")).toBe(false);
    expect(joinClaimCanTransition("rejected", "confirmed")).toBe(false);
  });

  it("rejects cross-user and not-clicked claim attempts without disclosing ownership", async () => {
    const t = createTest();
    const invite = await seedClaimableInvite(t);

    await expect(
      asUser(t, "join-claim-other").mutation(anyApi.communityInviteJoinClaims.submitMyJoinClaim, {
        notificationId: invite.notificationId,
      }),
    ).rejects.toThrow("Klaim tidak tersedia untuk undangan ini.");
    await t.run(async (ctx) => {
      await ctx.db.patch(invite.recipientId, { ctaClickedAt: undefined });
    });
    await expect(
      asUser(t, "join-claim-owner").mutation(anyApi.communityInviteJoinClaims.submitMyJoinClaim, {
        notificationId: invite.notificationId,
      }),
    ).rejects.toThrow("Klaim tidak tersedia untuk undangan ini.");
  });

  it("lets only an admin confirm a pending claim, writes one Inbox result, and never approves the member", async () => {
    const t = createTest();
    const invite = await seedClaimableInvite(t);
    await asUser(t, "join-claim-owner").mutation(anyApi.communityInviteJoinClaims.submitMyJoinClaim, {
      notificationId: invite.notificationId,
    });
    const claims = await t.query(anyApi.communityInviteJoinClaims.listJoinClaims, {
      adminToken: ADMIN_TOKEN,
      status: "pending",
      paginationOpts: { numItems: 20, cursor: null },
    });

    await expect(
      asUser(t, "join-claim-owner").mutation(anyApi.communityInviteJoinClaims.confirmJoinClaim, {
        adminToken: "not-an-admin-token",
        claimId: claims.page[0].claimId,
      }),
    ).rejects.toThrow("Akses admin ditolak.");
    await expect(
      t.mutation(anyApi.communityInviteJoinClaims.confirmJoinClaim, {
        adminToken: ADMIN_TOKEN,
        claimId: claims.page[0].claimId,
      }),
    ).resolves.toMatchObject({ status: "confirmed" });

    const state = await t.run(async (ctx) => ({
      profile: await ctx.db.get(invite.profileId),
      notifications: await ctx.db.query("userNotifications").collect(),
    }));
    expect(state.profile?.memberStatus).toBe("needs_review");
    expect(state.profile?.alreadyJoinedCommunityGroup).toBe("yes");
    expect(state.notifications).toHaveLength(3);
    expect(
      state.notifications.find((row) => row.sourceType === "join_claim"),
    ).toMatchObject({ resolvedAt: expect.any(Number), recipientAdminId: expect.any(String) });
    expect(
      state.notifications.find((row) => row.sourceType === "join_claim" && !row.recipientAdminId),
    ).toMatchObject({ type: "verification", actionType: "open_inbox" });
  });

  it("keeps the claim confirmed on repeated confirmation without changing profile verification", async () => {
    const t = createTest();
    const invite = await seedClaimableInvite(t);
    await asUser(t, "join-claim-owner").mutation(anyApi.communityInviteJoinClaims.submitMyJoinClaim, {
      notificationId: invite.notificationId,
    });
    const pending = await t.query(anyApi.communityInviteJoinClaims.listJoinClaims, {
      adminToken: ADMIN_TOKEN,
      status: "pending",
      paginationOpts: { numItems: 20, cursor: null },
    });

    await t.mutation(anyApi.communityInviteJoinClaims.confirmJoinClaim, {
      adminToken: ADMIN_TOKEN,
      claimId: pending.page[0].claimId,
    });
    await t.mutation(anyApi.communityInviteJoinClaims.confirmJoinClaim, {
      adminToken: ADMIN_TOKEN,
      claimId: pending.page[0].claimId,
    });

    const state = await t.run(async (ctx) => ({
      profile: await ctx.db.get(invite.profileId),
      claimAudit: await ctx.db.query("communityInviteJoinClaimAuditLogs").collect(),
      notifications: await ctx.db.query("userNotifications").collect(),
    }));
    expect(state.profile).toMatchObject({
      memberStatus: "needs_review",
      whatsappReconciliationState: "WAITING_WHATSAPP_RECONCILIATION",
    });
    expect(state.claimAudit.map((row) => row.action)).toEqual(["submitted", "confirmed"]);
    expect(state.notifications).toHaveLength(3);
    await expect(
      asUser(t, "join-claim-owner").query(anyApi.communityInviteCampaigns.getInviteState, {
        notificationId: invite.notificationId,
      }),
    ).resolves.toEqual({ state: "unavailable" });
    await expect(
      asUser(t, "join-claim-owner").mutation(anyApi.communityInviteJoinClaims.submitMyJoinClaim, {
        notificationId: invite.notificationId,
      }),
    ).rejects.toThrow("Undangan sudah tidak aktif.");
  });

  it("does not turn a confirmed claim into membership proof", async () => {
    const t = createTest();
    const invite = await seedClaimableInvite(t);
    await asUser(t, "join-claim-owner").mutation(anyApi.communityInviteJoinClaims.submitMyJoinClaim, {
      notificationId: invite.notificationId,
    });
    const pending = await t.query(anyApi.communityInviteJoinClaims.listJoinClaims, {
      adminToken: ADMIN_TOKEN,
      status: "pending",
      paginationOpts: { numItems: 20, cursor: null },
    });
    await t.mutation(anyApi.communityInviteJoinClaims.confirmJoinClaim, {
      adminToken: ADMIN_TOKEN,
      claimId: pending.page[0].claimId,
    });

    await asUser(t, "join-claim-owner").mutation(anyApi.profiles.updateProfile, {
      clerkUserId: "join-claim-owner",
      patch: { alreadyJoinedCommunityGroup: "no" },
    });
    expect(await t.run((ctx) => ctx.db.get(invite.profileId))).toMatchObject({
      memberStatus: "pending_review",
      alreadyJoinedCommunityGroup: "no",
      whatsappReconciliationState: "WAITING_WHATSAPP_RECONCILIATION",
    });
  });

  it("requires a safe rejection note and retains the claim after its source notification is purged", async () => {
    const t = createTest();
    const invite = await seedClaimableInvite(t);
    await asUser(t, "join-claim-owner").mutation(anyApi.communityInviteJoinClaims.submitMyJoinClaim, {
      notificationId: invite.notificationId,
    });
    const claims = await t.query(anyApi.communityInviteJoinClaims.listJoinClaims, {
      adminToken: ADMIN_TOKEN,
      status: "pending",
      paginationOpts: { numItems: 20, cursor: null },
    });
    await expect(
      t.mutation(anyApi.communityInviteJoinClaims.rejectJoinClaim, {
        adminToken: ADMIN_TOKEN,
        claimId: claims.page[0].claimId,
        reviewNote: "<script>alert(1)</script>",
      }),
    ).rejects.toThrow("Catatan review tidak valid.");
    await t.mutation(anyApi.communityInviteJoinClaims.rejectJoinClaim, {
      adminToken: ADMIN_TOKEN,
      claimId: claims.page[0].claimId,
      reviewNote: "Admin belum dapat mengonfirmasi keanggotaanmu.",
    });
    await t.run(async (ctx) => {
      await ctx.db.patch(invite.notificationId, { expiresAt: Date.now() - 1 });
    });
    await t.mutation(anyApi.notifications._internalPurgeExpired, {});
    const afterPurge = await t.query(anyApi.communityInviteJoinClaims.getJoinClaimForAdmin, {
      adminToken: ADMIN_TOKEN,
      claimId: claims.page[0].claimId,
    });
    expect(afterPurge).toMatchObject({ status: "rejected", reviewNote: expect.any(String) });
  });

  it("allows exactly one cooldown-governed retry and one result notification per decision attempt", async () => {
    const t = createTest();
    const invite = await seedClaimableInvite(t);
    await asUser(t, "join-claim-owner").mutation(anyApi.communityInviteJoinClaims.submitMyJoinClaim, {
      notificationId: invite.notificationId,
    });
    const pending = await t.query(anyApi.communityInviteJoinClaims.listJoinClaims, {
      adminToken: ADMIN_TOKEN,
      status: "pending",
      paginationOpts: { numItems: 20, cursor: null },
    });
    await t.mutation(anyApi.communityInviteJoinClaims.rejectJoinClaim, {
      adminToken: ADMIN_TOKEN,
      claimId: pending.page[0].claimId,
      reviewNote: "Admin belum dapat mengonfirmasi keanggotaanmu.",
    });
    await expect(
      asUser(t, "join-claim-owner").mutation(anyApi.communityInviteJoinClaims.submitMyJoinClaim, {
        notificationId: invite.notificationId,
      }),
    ).rejects.toThrow("Tunggu beberapa menit sebelum mengirim ulang.");
    await t.run(async (ctx) => {
      const claim = (await ctx.db.query("communityInviteJoinClaims").unique())!;
      await ctx.db.patch(claim._id, {
        lastClaimedAt: Date.now() - JOIN_CLAIM_RESUBMISSION_COOLDOWN_MS,
      });
    });
    expect(
      await asUser(t, "join-claim-owner").mutation(anyApi.communityInviteJoinClaims.submitMyJoinClaim, {
        notificationId: invite.notificationId,
      }),
    ).toMatchObject({ status: "pending", attemptCount: 2 });
    const retried = await t.query(anyApi.communityInviteJoinClaims.listJoinClaims, {
      adminToken: ADMIN_TOKEN,
      status: "pending",
      paginationOpts: { numItems: 20, cursor: null },
    });
    await t.mutation(anyApi.communityInviteJoinClaims.confirmJoinClaim, {
      adminToken: ADMIN_TOKEN,
      claimId: retried.page[0].claimId,
    });
    const state = await t.run(async (ctx) => ({
      claim: await ctx.db.query("communityInviteJoinClaims").unique(),
      audit: await ctx.db.query("communityInviteJoinClaimAuditLogs").collect(),
      notifications: await ctx.db.query("userNotifications").collect(),
    }));
    expect(state.claim).toMatchObject({ status: "confirmed", attemptCount: 2 });
    expect(state.audit.map((row) => row.action).sort()).toEqual([
      "confirmed",
      "rejected",
      "resubmitted",
      "submitted",
    ]);
    expect(state.notifications).toHaveLength(5);
    expect(JSON.stringify(state.notifications)).not.toContain("chat.whatsapp.com");
  });

  it("blocks confirmation after the member becomes ineligible while preserving a pending claim for rejection", async () => {
    const t = createTest();
    const invite = await seedClaimableInvite(t);
    await asUser(t, "join-claim-owner").mutation(anyApi.communityInviteJoinClaims.submitMyJoinClaim, {
      notificationId: invite.notificationId,
    });
    const claims = await t.query(anyApi.communityInviteJoinClaims.listJoinClaims, {
      adminToken: ADMIN_TOKEN,
      status: "pending",
      paginationOpts: { numItems: 20, cursor: null },
    });
    await t.run((ctx) => ctx.db.patch(invite.profileId, { memberStatus: "banned" }));
    await expect(
      t.mutation(anyApi.communityInviteJoinClaims.confirmJoinClaim, {
        adminToken: ADMIN_TOKEN,
        claimId: claims.page[0].claimId,
      }),
    ).rejects.toThrow("Member tidak lagi memenuhi syarat untuk dikonfirmasi.");
    await expect(
      t.mutation(anyApi.communityInviteJoinClaims.rejectJoinClaim, {
        adminToken: ADMIN_TOKEN,
        claimId: claims.page[0].claimId,
        reviewNote: "Akun tidak dapat dikonfirmasi saat ini.",
      }),
    ).resolves.toMatchObject({ status: "rejected" });
  });

  it("keeps admin projections bounded and excludes raw Clerk identity", async () => {
    const t = createTest();
    const invite = await seedClaimableInvite(t, "join-claim-private");
    await asUser(t, "join-claim-private").mutation(anyApi.communityInviteJoinClaims.submitMyJoinClaim, {
      notificationId: invite.notificationId,
    });
    const queue = await t.query(anyApi.communityInviteJoinClaims.listJoinClaims, {
      adminToken: ADMIN_TOKEN,
      status: "pending",
      paginationOpts: { numItems: 999, cursor: null },
    });
    expect(queue.page).toHaveLength(1);
    expect(JSON.stringify(queue)).not.toContain("join-claim-private");
    const summary = await t.query(anyApi.communityInviteJoinClaims.getJoinClaimSummary, {
      adminToken: ADMIN_TOKEN,
    });
    expect(summary.pending).toEqual({ count: 1, capped: false });
  });

  it("projects a separate join claim status for the bounded Needs Review rows", async () => {
    const t = createTest();
    const invite = await seedClaimableInvite(t);
    await asUser(t, "join-claim-owner").mutation(anyApi.communityInviteJoinClaims.submitMyJoinClaim, {
      notificationId: invite.notificationId,
    });
    expect(
      await t.query(anyApi.communityInviteJoinClaims.getNeedsReviewJoinClaimStatuses, {
        adminToken: ADMIN_TOKEN,
        profileIds: [invite.profileId],
      }),
    ).toEqual({ [invite.profileId]: "pending" });
  });
});
