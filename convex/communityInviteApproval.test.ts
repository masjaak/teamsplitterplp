import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { createTestSuperadmin } from "./test_admin_helpers";
import { convexModules } from "./test.setup";

const ADMIN_TOKEN = "stage4-admin-token";

function createTest() {
  return convexTest(schema, convexModules);
}

const asUser = (t: ReturnType<typeof createTest>, clerkUserId = "stage4-member") =>
  t.withIdentity({ subject: clerkUserId, issuer: "https://clerk.test" });

async function seedInvite(t: ReturnType<typeof createTest>, clerkUserId = "stage4-member") {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const profileId = await ctx.db.insert("profiles", {
      clerkUserId,
      displayName: "Pak Stage 4",
      whatsappName: "Pak Stage 4",
      ingameNickname: "stage4",
      mobileLegendId: "123456789",
      mainRole: "Mid",
      currentRank: "Mythic",
      province: "DKI Jakarta",
      cityOrRegency: "Jakarta Selatan",
      reasonToJoin: "Mabar",
      cultureConsent: true,
      memberStatus: "needs_review",
      maritalStatus: "married",
      eligibilityAttestedAt: now,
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
      title: "Stage 4 campaign",
      notificationTitle: "Undangan komunitas",
      body: "Buka Inbox untuk undangan grup resmi.",
      status: "completed",
      recipientMode: "selected",
      selectedProfileIds: [profileId],
      inviteUrl: "https://chat.whatsapp.com/AbCdEf123456",
      createdBy: "Stage 4 QA",
      createdAt: now,
      updatedAt: now,
      idempotencyKey: `stage4-campaign:${clerkUserId}`,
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
    await ctx.db.insert("communityInviteSettings", {
      key: "community_invite",
      mode: "controlled_test",
      controlledProfileIds: [profileId],
      maxRecipients: 1,
      updatedBy: "Stage 4 QA Admin",
      updatedAt: now,
    });
    await createTestSuperadmin(ctx, ADMIN_TOKEN, { label: "Stage 4 QA Admin", now });
    return { profileId, campaignId, notificationId, recipientId, clerkUserId };
  });
}

async function submitClaim(t: ReturnType<typeof createTest>, invite: Awaited<ReturnType<typeof seedInvite>>) {
  await asUser(t, invite.clerkUserId).mutation(anyApi.communityInviteJoinClaims.submitMyJoinClaim, {
    notificationId: invite.notificationId,
  });
  return await t.run((ctx) => ctx.db.query("communityInviteJoinClaims").unique());
}

async function confirmClaim(t: ReturnType<typeof createTest>, invite: Awaited<ReturnType<typeof seedInvite>>) {
  const claim = await submitClaim(t, invite);
  await t.mutation(anyApi.communityInviteJoinClaims.confirmJoinClaim, {
    adminToken: ADMIN_TOKEN,
    claimId: claim!._id,
  });
  await t.run((ctx) =>
    ctx.db.patch(invite.profileId, {
      whatsappReconciliationState: "VERIFIED",
      whatsappMembershipProofAt: Date.now(),
      whatsappMembershipProofSource: "hermes_group_presence",
      whatsappMembershipProofGroupId: "120363404273588697@g.us",
    }),
  );
  return claim!._id;
}

describe("Inbox Stage 4 approval handoff", () => {
  it("does not approve a confirmed claim without actual WhatsApp evidence", async () => {
    const t = createTest();
    const invite = await seedInvite(t);
    const claimId = await confirmClaim(t, invite);
    await t.run((ctx) =>
      ctx.db.patch(invite.profileId, {
        whatsappReconciliationState: "WAITING_WHATSAPP_RECONCILIATION",
        whatsappMembershipProofAt: undefined,
        whatsappMembershipProofSource: undefined,
      }),
    );

    await expect(t.query(anyApi.communityInviteJoinClaims.getJoinClaimForAdmin, {
      adminToken: ADMIN_TOKEN, claimId,
    })).resolves.toMatchObject({ approvalHandoff: {
      status: "blocked", reason: "Keanggotaan WhatsApp belum dibuktikan Hermes.",
    } });
    await expect(t.query(anyApi.communityInviteJoinClaims.listJoinClaims, {
      adminToken: ADMIN_TOKEN,
    })).resolves.toMatchObject({ page: [expect.objectContaining({ approvalHandoff: {
      status: "blocked", reason: "Keanggotaan WhatsApp belum dibuktikan Hermes.",
    } })] });

    await expect(
      t.mutation(anyApi.communityInviteJoinClaims.approveMemberFromJoinClaim, {
        adminToken: ADMIN_TOKEN,
        claimId,
      }),
    ).rejects.toThrow("Keanggotaan WhatsApp belum dibuktikan Hermes.");
    expect((await t.run((ctx) => ctx.db.get(invite.profileId)))?.memberStatus).toBe("needs_review");
  });

  it("requires explicit admin approval after confirmation and projects canonical user approval", async () => {
    const t = createTest();
    const invite = await seedInvite(t);
    const claimId = await confirmClaim(t, invite);
    expect((await t.run((ctx) => ctx.db.get(invite.profileId)))?.memberStatus).toBe("needs_review");

    await expect(
      t.mutation(anyApi.communityInviteJoinClaims.approveMemberFromJoinClaim, {
        adminToken: ADMIN_TOKEN,
        claimId,
      }),
    ).resolves.toMatchObject({ status: "approved", onboardingNotificationCreated: true });
    await expect(
      asUser(t, invite.clerkUserId).query(anyApi.communityInviteJoinClaims.getMyJoinClaim, {
        notificationId: invite.notificationId,
      }),
    ).resolves.toMatchObject({ status: "confirmed", memberStatus: "verified_member", approvedAt: expect.any(Number) });
  });

  it("rejects signed-out/non-admin calls and missing claims", async () => {
    const t = createTest();
    const invite = await seedInvite(t);
    const claimId = await confirmClaim(t, invite);
    await expect(
      t.mutation(anyApi.communityInviteJoinClaims.approveMemberFromJoinClaim, {
        adminToken: "invalid",
        claimId,
      }),
    ).rejects.toThrow("Akses admin ditolak.");
    await t.run((ctx) => ctx.db.delete(claimId));
    await expect(
      t.mutation(anyApi.communityInviteJoinClaims.approveMemberFromJoinClaim, {
        adminToken: ADMIN_TOKEN,
        claimId,
      }),
    ).rejects.toThrow("Klaim tidak tersedia.");
  });

  it.each(["pending", "rejected"] as const)("blocks a %s claim", async (status) => {
    const t = createTest();
    const invite = await seedInvite(t);
    const claim = await submitClaim(t, invite);
    if (status === "rejected") {
      await t.mutation(anyApi.communityInviteJoinClaims.rejectJoinClaim, {
        adminToken: ADMIN_TOKEN,
        claimId: claim!._id,
        reviewNote: "Keanggotaan belum dapat dikonfirmasi.",
      });
    }
    await expect(
      t.mutation(anyApi.communityInviteJoinClaims.approveMemberFromJoinClaim, {
        adminToken: ADMIN_TOKEN,
        claimId: claim!._id,
      }),
    ).rejects.toThrow("Join claim harus dikonfirmasi sebelum approval member.");
  });

  it("atomically records canonical status, source audit, notification, and retention", async () => {
    const t = createTest();
    const invite = await seedInvite(t);
    const claimId = await confirmClaim(t, invite);
    const result = await t.mutation(anyApi.communityInviteJoinClaims.approveMemberFromJoinClaim, {
      adminToken: ADMIN_TOKEN,
      claimId,
    });
    const state = await t.run(async (ctx) => ({
      profile: await ctx.db.get(invite.profileId),
      claim: await ctx.db.get(claimId),
      campaign: await ctx.db.get(invite.campaignId),
      audit: await ctx.db
        .query("profileVerificationAuditLogs")
        .withIndex("by_approvalSource", (q) =>
          q.eq("approvalSourceType", "community_invite_join_claim").eq("approvalSourceId", String(claimId)),
        )
        .unique(),
      notifications: await ctx.db
        .query("userNotifications")
        .withIndex("by_recipient_createdAt", (q) => q.eq("recipientClerkUserId", invite.clerkUserId))
        .collect(),
      scheduled: await ctx.db.system.query("_scheduled_functions").collect(),
    }));
    const adminDetail = await t.query(anyApi.communityInviteJoinClaims.getJoinClaimForAdmin, {
      adminToken: ADMIN_TOKEN,
      claimId,
    });
    const onboarding = state.notifications.find((row) => row.sourceType === "member_approval")!;
    const needsReview = await t.query(anyApi.profiles.listMemberVerificationProfiles, {
      adminToken: ADMIN_TOKEN,
      section: "needs",
    });

    expect(result).toMatchObject({ status: "approved", approvedAt: expect.any(Number) });
    expect(state.profile).toMatchObject({ memberStatus: "verified_member", approvedBy: "Stage 4 QA Admin" });
    expect(state.claim).toMatchObject({ status: "confirmed", memberApprovedAt: expect.any(Number) });
    expect(state.campaign).not.toBeNull();
    expect(state.audit).toMatchObject({
      beforeStatus: "needs_review",
      afterStatus: "verified_member",
      campaignRecipientId: invite.recipientId,
      idempotencyKey: `member-approval:${claimId}`,
      onboardingNotificationCreated: true,
    });
    expect(onboarding).toMatchObject({
      type: "verification",
      actionType: "open_profile",
      title: "Selamat, Akunmu Sudah Disetujui",
      dedupeKey: `member-approval:${invite.profileId}:${claimId}`,
      pushDeliveryStatus: "queued",
    });
    expect(onboarding.expiresAt! - onboarding.createdAt).toBe(48 * 60 * 60 * 1000);
    expect(state.scheduled).toHaveLength(2);
    expect(needsReview.rows).toHaveLength(0);
    expect(JSON.stringify({ result, adminDetail, onboarding })).not.toContain("chat.whatsapp.com");
  });

  it("deduplicates sequential and concurrent retries", async () => {
    const t = createTest();
    const invite = await seedInvite(t);
    const claimId = await confirmClaim(t, invite);
    await Promise.all([
      t.mutation(anyApi.communityInviteJoinClaims.approveMemberFromJoinClaim, { adminToken: ADMIN_TOKEN, claimId }),
      t.mutation(anyApi.communityInviteJoinClaims.approveMemberFromJoinClaim, { adminToken: ADMIN_TOKEN, claimId }),
    ]);
    await t.run(async (ctx) => {
      const settings = await ctx.db.query("communityInviteSettings").unique();
      await ctx.db.patch(settings!._id, { controlledProfileIds: [] });
    });
    await t.mutation(anyApi.communityInviteJoinClaims.approveMemberFromJoinClaim, { adminToken: ADMIN_TOKEN, claimId });
    const counts = await t.run(async (ctx) => ({
      audits: (await ctx.db.query("profileVerificationAuditLogs").collect()).filter(
        (row) => row.approvalSourceId === String(claimId),
      ).length,
      onboarding: (await ctx.db.query("userNotifications").collect()).filter(
        (row) => row.sourceType === "member_approval",
      ).length,
    }));
    expect(counts).toEqual({ audits: 1, onboarding: 1 });
  });

  it("preserves an existing manual approval and its source", async () => {
    const t = createTest();
    const invite = await seedInvite(t);
    const claimId = await confirmClaim(t, invite);
    await t.mutation(anyApi.profiles.approveMemberVerificationProfile, {
      adminToken: ADMIN_TOKEN,
      profileId: invite.profileId,
    });
    await expect(
      t.mutation(anyApi.communityInviteJoinClaims.approveMemberFromJoinClaim, {
        adminToken: ADMIN_TOKEN,
        claimId,
      }),
    ).resolves.toMatchObject({ status: "already_approved", onboardingNotificationCreated: false });
    const state = await t.run(async (ctx) => ({
      audits: await ctx.db.query("profileVerificationAuditLogs").collect(),
      onboarding: (await ctx.db.query("userNotifications").collect()).filter(
        (row) => row.sourceType === "member_approval",
      ),
    }));
    expect(state.audits).toHaveLength(1);
    expect(state.audits[0].approvalSourceType).toBeUndefined();
    expect(state.onboarding).toHaveLength(0);
  });

  it("does not treat a currently blocked approved profile as safely already approved", async () => {
    const t = createTest();
    const invite = await seedInvite(t);
    const claimId = await confirmClaim(t, invite);
    await t.mutation(anyApi.profiles.approveMemberVerificationProfile, {
      adminToken: ADMIN_TOKEN,
      profileId: invite.profileId,
    });
    await t.run((ctx) => ctx.db.patch(invite.profileId, { moderationStatus: "blocked" }));
    await expect(
      t.mutation(anyApi.communityInviteJoinClaims.approveMemberFromJoinClaim, {
        adminToken: ADMIN_TOKEN,
        claimId,
      }),
    ).rejects.toThrow("Status akun saat ini mencegah approval member.");
  });

  it.each([
    ["banned", { memberStatus: "banned" }],
    ["suspended", { participationStatus: "paused" }],
    ["security_review", { moderationStatus: "security_review" }],
    ["rejected", { memberStatus: "rejected" }],
  ] as const)("blocks current %s state", async (_label, patch) => {
    const t = createTest();
    const invite = await seedInvite(t);
    const claimId = await confirmClaim(t, invite);
    await t.run((ctx) => ctx.db.patch(invite.profileId, patch));
    await expect(
      t.mutation(anyApi.communityInviteJoinClaims.approveMemberFromJoinClaim, {
        adminToken: ADMIN_TOKEN,
        claimId,
      }),
    ).rejects.toThrow("Status akun saat ini mencegah approval member.");
  });

  it("enforces exact identity and the current controlled allowlist", async () => {
    const t = createTest();
    const invite = await seedInvite(t);
    const claimId = await confirmClaim(t, invite);
    await t.run(async (ctx) => {
      const settings = await ctx.db.query("communityInviteSettings").unique();
      await ctx.db.patch(settings!._id, { controlledProfileIds: [] });
    });
    await expect(
      t.mutation(anyApi.communityInviteJoinClaims.approveMemberFromJoinClaim, { adminToken: ADMIN_TOKEN, claimId }),
    ).rejects.toThrow("Approval claim diblokir oleh controlled test gate.");
    await t.run(async (ctx) => {
      const settings = await ctx.db.query("communityInviteSettings").unique();
      await ctx.db.patch(settings!._id, { controlledProfileIds: [invite.profileId] });
      await ctx.db.patch(invite.recipientId, { recipientClerkUserId: "identity-mismatch" });
    });
    await expect(
      t.mutation(anyApi.communityInviteJoinClaims.approveMemberFromJoinClaim, { adminToken: ADMIN_TOKEN, claimId }),
    ).rejects.toThrow("Klaim tidak tersedia.");
  });

  it("survives campaign expiry and source notification purge", async () => {
    const t = createTest();
    const invite = await seedInvite(t);
    const claimId = await confirmClaim(t, invite);
    await t.run(async (ctx) => {
      await ctx.db.patch(invite.campaignId, { status: "expired", expiresAt: Date.now() - 1 });
      await ctx.db.patch(invite.notificationId, { expiresAt: Date.now() - 1 });
    });
    await t.mutation(anyApi.notifications._internalPurgeExpired, {});
    await expect(
      t.mutation(anyApi.communityInviteJoinClaims.approveMemberFromJoinClaim, { adminToken: ADMIN_TOKEN, claimId }),
    ).resolves.toMatchObject({ status: "approved" });
    expect(await t.run((ctx) => ctx.db.get(invite.notificationId))).toBeNull();
    expect((await t.run((ctx) => ctx.db.get(invite.profileId)))?.memberStatus).toBe("verified_member");
  });

  it("keeps the client input minimal and provides no auto or bulk approval", () => {
    const source = readFileSync("convex/communityInviteJoinClaims.ts", "utf8");
    expect(source).toContain("approveMemberFromJoinClaim");
    expect(source).not.toContain("bulkApproveMemberFromJoinClaim");
    expect(source).not.toMatch(/approveMemberFromJoinClaim[\s\S]{0,400}approvedAt:\s*v\./);
    expect(source).not.toMatch(/confirmJoinClaim[\s\S]{0,1200}memberStatus:\s*"verified_member"/);
  });
});
