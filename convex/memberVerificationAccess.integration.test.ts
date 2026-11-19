import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin, createTestSuperadmin } from "./test_admin_helpers";

function createTest() { return convexTest(schema, convexModules); }
type Test = ReturnType<typeof createTest>;

async function seedProfiles(t: Test) {
  return t.run(async (ctx) => {
    const base = {
      displayName: "Review Member", whatsappName: "081234567890", ingameNickname: "review member",
      mobileLegendId: "123456789", mainRole: "Mid", currentRank: "Mythic", province: "DKI Jakarta",
      cityOrRegency: "Jakarta Selatan", reasonToJoin: "Mabar", cultureConsent: true,
      maritalStatus: "married", eligibilityAttestedAt: 1_000,
      participationStatus: "active", allowNotifications: true, calendarConnected: false,
      registrationMode: "solo", createdAt: 1_000, updatedAt: 1_000,
    };
    const profileId = await ctx.db.insert("profiles", { ...base, clerkUserId: "review-owner", memberStatus: "needs_review", submittedAt: 1_000 });
    const secondId = await ctx.db.insert("profiles", { ...base, clerkUserId: "review-second", memberStatus: "needs_review", submittedAt: 1_000 });
    const verifiedId = await ctx.db.insert("profiles", { ...base, clerkUserId: "review-verified", memberStatus: "verified_member" });
    const legacyId = await ctx.db.insert("profiles", { ...base, clerkUserId: "review-legacy" });
    const requests = [];
    for (const displayName of ["Approved Proposal", "Rejected Proposal"]) {
      requests.push(await ctx.db.insert("profileUpdateRequests", {
        profileId: verifiedId, requestedByProfileId: verifiedId, status: "pending",
        currentSnapshot: { displayName: base.displayName }, proposedChanges: { displayName },
        changedFields: ["displayName"], submittedAt: 1_000, createdAt: 1_000, updatedAt: 1_000,
      }));
    }
    await ctx.db.insert("communityInviteSettings", {
      key: "community_invite", mode: "controlled_test", recipientPolicy: "controlled_allowlist",
      controlledProfileIds: [profileId, secondId], maxRecipients: 2, updatedBy: "Fixture", updatedAt: 1_000,
    });
    return { profileId, secondId, verifiedId, legacyId, requestId: requests[0], rejectedRequestId: requests[1] };
  });
}

const draft = {
  title: "Review campaign", notificationTitle: "Undangan komunitas", body: "Buka Inbox untuk undangan resmi.",
  inviteUrl: "https://chat.whatsapp.com/AbCdEf123456", recipientMode: "selected" as const,
  idempotencyKey: "review-access-campaign",
};

async function seedFixture(t: Test) {
  const profiles = await seedProfiles(t);
  return t.run(async (ctx) => {
    const campaignId = await ctx.db.insert("notificationCampaigns", {
      ...draft, type: "community_invite", status: "ready", selectedProfileIds: [profiles.profileId],
      createdBy: "Fixture", createdAt: 1_000, updatedAt: 1_000,
    });
    const recipientId = await ctx.db.insert("notificationCampaignRecipients", {
      campaignId, profileId: profiles.profileId, recipientClerkUserId: "review-owner",
      eligibilitySnapshot: "eligible", processingState: "pending", createdAt: 1_000,
    });
    const claimId = await ctx.db.insert("communityInviteJoinClaims", {
      campaignId, campaignRecipientId: recipientId, profileId: profiles.profileId, recipientClerkUserId: "review-owner",
      status: "pending", attemptCount: 1, claimedAt: 1_000, lastClaimedAt: 1_000, createdAt: 1_000, updatedAt: 1_000,
    });
    return { ...profiles, campaignId, claimId };
  });
}
type Fixture = Awaited<ReturnType<typeof seedFixture>>;
type Operation = { name: string; invoke: (t: Test, f: Fixture, adminToken: string) => Promise<unknown> };

// Proven active frontend callers: 6 profile + 10 campaign + 7 claim entrypoints.
// Uncalled compatibility operations are deliberately outside this capability change.
const operations: Operation[] = [
  { name: "profiles.listMemberVerificationProfiles", invoke: (t, _, adminToken) => t.query(api.profiles.listMemberVerificationProfiles, { adminToken, section: "needs" }) },
  { name: "profiles.getMemberVerificationCounts", invoke: (t, _, adminToken) => t.query(api.profiles.getMemberVerificationCounts, { adminToken }) },
  { name: "profiles.manualApproveMemberVerificationProfile", invoke: (t, f, adminToken) => t.mutation(api.profiles.manualApproveMemberVerificationProfile, { adminToken, profileId: f.profileId, expectedUpdatedAt: 1_000, reason: "Reviewed manually.", confirmed: true }) },
  { name: "profiles.approveProfileUpdateRequest", invoke: (t, f, adminToken) => t.mutation(api.profiles.approveProfileUpdateRequest, { adminToken, requestId: f.requestId }) },
  { name: "profiles.rejectProfileUpdateRequest", invoke: (t, f, adminToken) => t.mutation(api.profiles.rejectProfileUpdateRequest, { adminToken, requestId: f.requestId }) },
  { name: "profiles.bulkVerifyExistingProfiles", invoke: (t, _, adminToken) => t.mutation(api.profiles.bulkVerifyExistingProfiles, { adminToken, dryRun: false }) },
  { name: "communityInviteCampaigns.previewNeedsReviewSelection", invoke: (t, _, adminToken) => t.query(api.communityInviteCampaigns.previewNeedsReviewSelection, { adminToken }) },
  { name: "communityInviteCampaigns.previewReviewNotification", invoke: (t, f, adminToken) => t.query(api.communityInviteCampaigns.previewReviewNotification, { adminToken, profileIds: [f.profileId] }) },
  { name: "communityInviteCampaigns.sendReviewNotification", invoke: (t, f, adminToken) => t.mutation(api.communityInviteCampaigns.sendReviewNotification, { adminToken, profileIds: [f.profileId], title: "Review message", message: "Please review your profile.", actionType: "open_profile", operationId: "review-access-message" }) },
  { name: "communityInviteCampaigns.createCampaignDraft", invoke: (t, f, adminToken) => t.mutation(api.communityInviteCampaigns.createCampaignDraft, { adminToken, ...draft, idempotencyKey: "review-access-new-draft", selectedProfileIds: [f.profileId] }) },
  { name: "communityInviteCampaigns.prepareCampaign", invoke: (t, f, adminToken) => t.mutation(api.communityInviteCampaigns.prepareCampaign, { adminToken, campaignId: f.campaignId }) },
  { name: "communityInviteCampaigns.queueCampaign", invoke: (t, f, adminToken) => t.mutation(api.communityInviteCampaigns.queueCampaign, { adminToken, campaignId: f.campaignId }) },
  { name: "communityInviteCampaigns.cancelCampaign", invoke: (t, f, adminToken) => t.mutation(api.communityInviteCampaigns.cancelCampaign, { adminToken, campaignId: f.campaignId }) },
  { name: "communityInviteCampaigns.listCampaigns", invoke: (t, _, adminToken) => t.query(api.communityInviteCampaigns.listCampaigns, { adminToken }) },
  { name: "communityInviteCampaigns.getCampaignDetail", invoke: (t, f, adminToken) => t.query(api.communityInviteCampaigns.getCampaignDetail, { adminToken, campaignId: f.campaignId }) },
  { name: "communityInviteCampaigns.getNeedsReviewInviteStatuses", invoke: (t, f, adminToken) => t.query(api.communityInviteCampaigns.getNeedsReviewInviteStatuses, { adminToken, profileIds: [f.profileId] }) },
  { name: "communityInviteJoinClaims.listJoinClaims", invoke: (t, _, adminToken) => t.query(api.communityInviteJoinClaims.listJoinClaims, { adminToken }) },
  { name: "communityInviteJoinClaims.getJoinClaimSummary", invoke: (t, _, adminToken) => t.query(api.communityInviteJoinClaims.getJoinClaimSummary, { adminToken }) },
  { name: "communityInviteJoinClaims.getNeedsReviewJoinClaimStatuses", invoke: (t, f, adminToken) => t.query(api.communityInviteJoinClaims.getNeedsReviewJoinClaimStatuses, { adminToken, profileIds: [f.profileId] }) },
  { name: "communityInviteJoinClaims.getJoinClaimForAdmin", invoke: (t, f, adminToken) => t.query(api.communityInviteJoinClaims.getJoinClaimForAdmin, { adminToken, claimId: f.claimId }) },
  { name: "communityInviteJoinClaims.confirmJoinClaim", invoke: (t, f, adminToken) => t.mutation(api.communityInviteJoinClaims.confirmJoinClaim, { adminToken, claimId: f.claimId }) },
  { name: "communityInviteJoinClaims.rejectJoinClaim", invoke: (t, f, adminToken) => t.mutation(api.communityInviteJoinClaims.rejectJoinClaim, { adminToken, claimId: f.claimId, reviewNote: "Keanggotaan belum dikonfirmasi." }) },
  { name: "communityInviteJoinClaims.approveMemberFromJoinClaim", invoke: (t, f, adminToken) => t.mutation(api.communityInviteJoinClaims.approveMemberFromJoinClaim, { adminToken, claimId: f.claimId }) },
];

async function snapshot(t: Test) {
  return t.run(async (ctx) => ({
    tables: await Promise.all(([
      "profiles", "profileUpdateRequests", "profileVerificationAuditLogs", "signedUsers",
      "notificationCampaigns", "notificationCampaignRecipients", "communityInviteSettings",
      "communityInviteAuditLogs", "communityInviteJoinClaims", "communityInviteJoinClaimAuditLogs",
      "userNotifications", "adminNotifications", "hermesOutboundEvents", "hermesEventLog",
    ] as const).map(table => ctx.db.query(table).collect())),
    scheduled: await ctx.db.system.query("_scheduled_functions").collect(),
  }));
}

describe("Member Verification capability parity", () => {
  it.each(operations)("rejects $name without member_review before reads or writes", async ({ name, invoke }) => {
    const t = createTest();
    const adminToken = await t.run(ctx => createTestAdmin(ctx, `review-denied-${name}`, ["hermes_ops"]));
    const fixture = await seedFixture(t);
    const before = await snapshot(t);
    await expect(invoke(t, fixture, adminToken)).rejects.toThrow("Tidak memiliki izin 'member_review'.");
    expect(await snapshot(t)).toEqual(before);
  });

  // Access transitions: missing/expired/pending/disabled deny; granted active
  // admin or superadmin authorizes the same workflow, without bypassing domain guards.
  it.each(["missing", "expired", "pending", "disabled"] as const)("denies %s sessions at read and write boundaries", async state => {
    const t = createTest();
    const adminToken = "review-invalid-session";
    if (state !== "missing") await t.run(async ctx => {
      await createTestAdmin(ctx, adminToken, ["member_review"]);
      if (state === "expired") {
        const session = await ctx.db.query("adminSessions").withIndex("by_token", q => q.eq("token", adminToken)).unique();
        await ctx.db.patch(session!._id, { expiresAt: 0 });
      } else {
        const access = (await ctx.db.query("adminAccess").collect())[0];
        await ctx.db.patch(access._id, { status: state });
      }
    });
    const fixture = await seedFixture(t);
    const before = await snapshot(t);
    const code = state === "expired" ? "ADMIN_SESSION_EXPIRED" : "ADMIN_SESSION_INVALID";
    for (const name of ["profiles.getMemberVerificationCounts", "communityInviteCampaigns.createCampaignDraft", "communityInviteJoinClaims.confirmJoinClaim"]) {
      await expect(operations.find(operation => operation.name === name)!.invoke(t, fixture, adminToken)).rejects.toMatchObject({ data: { code } });
    }
    expect(await snapshot(t)).toEqual(before);
  });

  it.each(["admin", "superadmin"] as const)("preserves member/internal handoffs and persisted actor labels for a granted %s", async role => {
    const t = createTest();
    const label = `Review ${role}`;
    const adminToken = await t.run(ctx => role === "superadmin"
      ? createTestSuperadmin(ctx, `review-authorized-${role}`, { label })
      : createTestAdmin(ctx, `review-authorized-${role}`, ["member_review"], { label }));
    const f = await seedProfiles(t);
    const profileIds = [f.profileId, f.secondId];
    expect((await t.query(api.profiles.listMemberVerificationProfiles, { adminToken, section: "needs" })).rows).toHaveLength(2);
    await expect(t.query(api.profiles.getMemberVerificationCounts, { adminToken })).resolves.toMatchObject({ needsReview: 2, profileUpdates: 2 });
    await expect(t.query(api.communityInviteCampaigns.previewNeedsReviewSelection, { adminToken })).resolves.toMatchObject({ profileIds: expect.arrayContaining(profileIds) });
    await expect(t.query(api.communityInviteCampaigns.previewReviewNotification, { adminToken, profileIds })).resolves.toMatchObject({ eligibleCount: 2 });
    await t.mutation(api.communityInviteCampaigns.sendReviewNotification, { adminToken, profileIds, title: "Review message", message: "Please review your profile.", actionType: "open_profile", operationId: "review-access-message" });
    const { campaignId } = await t.mutation(api.communityInviteCampaigns.createCampaignDraft, { adminToken, ...draft, selectedProfileIds: profileIds });
    await expect(t.mutation(api.communityInviteCampaigns.prepareCampaign, { adminToken, campaignId })).resolves.toMatchObject({ eligibleRecipients: 2 });
    await expect(t.mutation(api.communityInviteCampaigns.queueCampaign, { adminToken, campaignId })).resolves.toMatchObject({ queued: true });
    await t.mutation(internal.communityInviteCampaigns.processCampaignBatch, { campaignId, batchToken: 1 });
    await expect(t.query(api.communityInviteCampaigns.listCampaigns, { adminToken })).resolves.toEqual([expect.objectContaining({ campaignId, status: "completed", createdBy: label })]);
    await expect(t.query(api.communityInviteCampaigns.getCampaignDetail, { adminToken, campaignId })).resolves.toMatchObject({ recipients: { page: expect.any(Array) }, summary: { inboxDelivered: 2 } });
    const claims = [];
    for (const [profileId, subject] of [[f.profileId, "review-owner"], [f.secondId, "review-second"]] as const) {
      const recipient = await t.run(ctx => ctx.db.query("notificationCampaignRecipients").withIndex("by_profile_createdAt", q => q.eq("profileId", profileId)).unique());
      const notificationId = recipient!.notificationId!;
      const member = t.withIdentity({ subject });
      await member.mutation(api.communityInviteCampaigns.recordInviteOpened, { notificationId });
      await expect(member.mutation(api.communityInviteCampaigns.resolveInvite, { notificationId })).resolves.toMatchObject({ inviteUrl: draft.inviteUrl });
      await member.mutation(api.communityInviteJoinClaims.submitMyJoinClaim, { notificationId });
      const claim = await t.run(ctx => ctx.db.query("communityInviteJoinClaims").withIndex("by_campaignRecipient", q => q.eq("campaignRecipientId", recipient!._id)).unique());
      claims.push(claim!._id);
      await expect(member.query(api.communityInviteJoinClaims.getMyJoinClaim, { notificationId })).resolves.toMatchObject({ status: "pending" });
    }
    await expect(t.query(api.communityInviteJoinClaims.listJoinClaims, { adminToken })).resolves.toMatchObject({ page: expect.any(Array) });
    await expect(t.query(api.communityInviteJoinClaims.getJoinClaimSummary, { adminToken })).resolves.toMatchObject({ pending: { count: 2 } });
    expect(await t.query(api.communityInviteJoinClaims.getNeedsReviewJoinClaimStatuses, { adminToken, profileIds })).toEqual({ [f.profileId]: "pending", [f.secondId]: "pending" });
    const statuses = await t.query(api.communityInviteCampaigns.getNeedsReviewInviteStatuses, { adminToken, profileIds });
    expect(statuses[f.profileId]).toMatchObject({ openedAt: expect.any(Number), ctaClickedAt: expect.any(Number) });
    await t.mutation(api.communityInviteJoinClaims.confirmJoinClaim, { adminToken, claimId: claims[0] });
    // Confirmation requests Hermes reconciliation; it cannot itself supply proof.
    await expect(t.run(ctx => ctx.db.get(f.profileId))).resolves.toMatchObject({ memberStatus: "needs_review" });
    await t.run(ctx => ctx.db.patch(f.profileId, { whatsappReconciliationState: "VERIFIED", whatsappMembershipProofAt: Date.now(), whatsappMembershipProofSource: "hermes_group_presence", whatsappMembershipProofGroupId: "120363404273588697@g.us" }));
    await t.mutation(api.communityInviteJoinClaims.approveMemberFromJoinClaim, { adminToken, claimId: claims[0] });
    await t.mutation(api.communityInviteJoinClaims.rejectJoinClaim, { adminToken, claimId: claims[1], reviewNote: "Keanggotaan belum dikonfirmasi." });
    await expect(t.query(api.communityInviteJoinClaims.getJoinClaimForAdmin, { adminToken, claimId: claims[0] })).resolves.toMatchObject({ status: "confirmed", audit: expect.arrayContaining([expect.objectContaining({ actorLabel: label, action: "confirmed" })]) });
    await expect(t.run(ctx => ctx.db.get(f.profileId))).resolves.toMatchObject({ memberStatus: "verified_member", approvedBy: label });
    await expect(t.run(ctx => ctx.db.get(claims[1]))).resolves.toMatchObject({ status: "rejected", reviewedBy: label });
    await t.mutation(api.profiles.approveProfileUpdateRequest, { adminToken, requestId: f.requestId });
    await t.mutation(api.profiles.rejectProfileUpdateRequest, { adminToken, requestId: f.rejectedRequestId, reason: "Keep the approved change." });
    await expect(t.run(ctx => ctx.db.get(f.verifiedId))).resolves.toMatchObject({ displayName: "Approved Proposal" });
    await expect(t.run(ctx => ctx.db.get(f.rejectedRequestId))).resolves.toMatchObject({ status: "rejected", reviewedBy: label });
    await expect(t.mutation(api.profiles.bulkVerifyExistingProfiles, { adminToken, dryRun: false })).resolves.toMatchObject({ verifiedCount: 1 });
    await expect(t.run(ctx => ctx.db.get(f.legacyId))).resolves.toMatchObject({ memberStatus: "verified_member", approvedBy: label });
    const audits = await t.run(ctx => ctx.db.query("profileVerificationAuditLogs").collect());
    expect(audits).toHaveLength(4);
    expect(audits.every(audit => audit.actorLabel === label)).toBe(true);
    const cancelled = await t.mutation(api.communityInviteCampaigns.createCampaignDraft, { adminToken, ...draft, selectedProfileIds: [f.secondId], idempotencyKey: "review-access-cancelled" });
    await t.mutation(api.communityInviteCampaigns.cancelCampaign, { adminToken, campaignId: cancelled.campaignId });
    await expect(t.run(ctx => ctx.db.get(cancelled.campaignId))).resolves.toMatchObject({ status: "cancelled", createdBy: label });
  });
});
