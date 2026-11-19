import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { createTestAdmin, createTestSuperadmin } from "./test_admin_helpers";
import { convexModules } from "./test.setup";

const SUPERADMIN_TOKEN = "member-delete-superadmin-token";
const REVIEW_TOKEN = "member-delete-review-token";
const DELETE_TOKEN = "member-delete-privileged-token";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedMember(t: ReturnType<typeof createTest>) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const profileId = await ctx.db.insert("profiles", {
      clerkUserId: "delete-member-owner",
      displayName: "Delete Me",
      plpUsername: "deleteme",
      discordUsername: "DeleteMe#1234",
      whatsappName: "081234567890",
      ingameNickname: "delete-me",
      ingameNicknameDisplay: "Delete Me",
      mobileLegendId: "123456789",
      mlbbId: "123456789",
      mlbbServerId: "8310",
      mainRole: "Mid",
      currentRank: "Mythic",
      province: "DKI Jakarta",
      cityOrRegency: "Jakarta",
      reasonToJoin: "Mabar",
      cultureConsent: true,
      maritalStatus: "married",
      eligibilityAttestedAt: now,
      memberStatus: "verified_member",
      participationStatus: "active",
      allowNotifications: true,
      calendarConnected: false,
      registrationMode: "solo",
      createdAt: now,
      updatedAt: now,
    });
    const subscriptionId = await ctx.db.insert("pushSubscriptions", {
      clerkUserId: "delete-member-owner",
      endpoint: "https://push.example/subscription",
      p256dh: "synthetic-public-key",
      auth: "synthetic-auth-secret",
      subscribedAt: now,
      lastSeenAt: now,
    });
    const notificationId = await ctx.db.insert("userNotifications", {
      recipientClerkUserId: "delete-member-owner",
      type: "system",
      title: "Synthetic notification",
      body: "Synthetic notification body",
      priority: "normal",
      actionType: "none",
      createdAt: now,
    });
    await ctx.db.insert("notificationDeliveries", {
      notificationId,
      subscriptionId,
      channel: "push",
      status: "queued",
      attemptCount: 0,
      createdAt: now,
    });
    await ctx.db.insert("signedUsers", {
      clerkUserId: "delete-member-owner",
      displayName: "Delete Me",
      email: "delete-me@example.test",
      profileId,
      createdAt: now,
      updatedAt: now,
      lastSeenAt: now,
      appLastOpenedAt: now,
    });
    await ctx.db.insert("profileUpdateRequests", {
      profileId,
      currentSnapshot: { displayName: "Delete Me" },
      proposedChanges: { displayName: "Private Name" },
      changedFields: ["displayName"],
      status: "pending",
      submittedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    const campaignId = await ctx.db.insert("notificationCampaigns", {
      type: "community_invite",
      title: "Synthetic campaign",
      notificationTitle: "Synthetic invite",
      body: "Synthetic body",
      status: "completed",
      recipientMode: "selected",
      selectedProfileIds: [profileId],
      inviteUrl: "https://chat.whatsapp.com/Synthetic123",
      createdBy: "test",
      createdAt: now,
      updatedAt: now,
      idempotencyKey: "member-delete-campaign",
    });
    const campaignRecipientId = await ctx.db.insert("notificationCampaignRecipients", {
      campaignId,
      profileId,
      recipientClerkUserId: "delete-member-owner",
      eligibilitySnapshot: "eligible",
      processingState: "inbox_created",
      createdAt: now,
      notificationId,
      inboxCreatedAt: now,
    });
    await ctx.db.insert("communityInviteJoinClaims", {
      campaignId,
      campaignRecipientId,
      recipientClerkUserId: "delete-member-owner",
      profileId,
      status: "pending",
      attemptCount: 1,
      claimedAt: now,
      lastClaimedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("hermesInvitationOutbox", {
      profileId,
      campaignId,
      groupId: "120363404273588697@g.us",
      status: "pending",
      attemptCount: 0,
      createdAt: now,
      updatedAt: now,
      availableAt: now,
    });
    await ctx.db.insert("hermesMembershipHygieneCases", {
      groupId: "120363404273588697@g.us",
      normalizedPhone: "6281234567890",
      record: { normalizedPhone: "6281234567890", state: "KEEP", updatedAt: now },
    });
    await ctx.db.insert("playerTournamentHistory", {
      profileId,
      clerkUserId: "delete-member-owner",
      tournamentId: "synthetic-tournament",
      roomCode: "DEL123",
      tournamentName: "Synthetic Tournament",
      seasonLabel: "Season 1",
      teamName: "Synthetic Team",
      rosterSnapshot: ["Delete Me"],
      playerNameSnapshot: "Delete Me",
      mlbbNicknameSnapshot: "delete-me",
      achievementLabels: [],
      createdAt: now,
      updatedAt: now,
      source: "test",
      deterministicKey: "member-delete-history",
    });
    await ctx.db.insert("profileVerificationAuditLogs", {
      profileId,
      action: "member_status_changed",
      actorLabel: "Test Admin",
      beforeStatus: "pending_review",
      afterStatus: "verified_member",
      createdAt: now - 10,
    });
    return { profileId, campaignId, notificationId, subscriptionId };
  });
}

describe("Member deletion lifecycle", () => {
  it("requires the member_delete capability and does not mutate from preview", async () => {
    const t = createTest();
    await t.run(async (ctx) => {
      await createTestAdmin(ctx, REVIEW_TOKEN, ["member_review"]);
      await createTestAdmin(ctx, DELETE_TOKEN, ["member_delete"]);
    });
    const { profileId } = await seedMember(t);
    await expect(t.query(anyApi.profiles.previewMemberDeletion, {
      adminToken: REVIEW_TOKEN,
      profileId,
    })).rejects.toThrow("Tidak memiliki izin 'member_delete'.");
    const preview = await t.query(anyApi.profiles.previewMemberDeletion, {
      adminToken: DELETE_TOKEN,
      profileId,
    });
    expect(preview).toMatchObject({
      canDelete: true,
      counts: {
        erase: { profileUpdateRequests: 1 },
        anonymize: { inboxNotifications: 1, pushSubscriptionHistory: 1, invitationOutboxRows: 1 },
        retain: { tournamentHistoryRows: 1, profileAuditRows: 1 },
      },
    });
    expect(await t.run((ctx) => ctx.db.get(profileId))).toMatchObject({
      clerkUserId: "delete-member-owner",
      displayName: "Delete Me",
    });
  });

  it("anonymizes profile data, cancels pending sends, and preserves linked tournament/audit history", async () => {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, SUPERADMIN_TOKEN));
    const ids = await seedMember(t);
    const preview = await t.query(anyApi.profiles.previewMemberDeletion, {
      adminToken: SUPERADMIN_TOKEN,
      profileId: ids.profileId,
    });
    const result = await t.mutation(anyApi.profiles.deleteMember, {
      adminToken: SUPERADMIN_TOKEN,
      profileId: ids.profileId,
      expectedUpdatedAt: preview.expectedUpdatedAt,
      previewToken: preview.previewToken,
      reason: "Member requested removal.",
      confirmationPhrase: "HAPUS MEMBER",
    });

    expect(result).toMatchObject({ ok: true, profileId: ids.profileId, counts: preview.counts });
    const state = await t.run(async (ctx) => ({
      profile: await ctx.db.get(ids.profileId),
      notifications: await ctx.db.query("userNotifications").collect(),
      deliveries: await ctx.db.query("notificationDeliveries").collect(),
      signedUsers: await ctx.db.query("signedUsers").collect(),
      profileUpdates: await ctx.db.query("profileUpdateRequests").collect(),
      subscriptions: await ctx.db.query("pushSubscriptions").collect(),
      outbox: await ctx.db.query("hermesInvitationOutbox").collect(),
      claims: await ctx.db.query("communityInviteJoinClaims").collect(),
      recipients: await ctx.db.query("notificationCampaignRecipients").collect(),
      history: await ctx.db.query("playerTournamentHistory").collect(),
      audits: await ctx.db.query("profileVerificationAuditLogs").collect(),
      hygiene: await ctx.db.query("hermesMembershipHygieneCases").collect(),
    }));
    expect(state.profile).toMatchObject({
      membershipDeletedAt: expect.any(Number),
      membershipDeactivatedAt: expect.any(Number),
      participationStatus: "paused",
      allowNotifications: false,
      whatsappName: "",
      displayName: "Deleted member",
    });
    expect(state.profile?.clerkUserId).toMatch(/^deleted:/);
    expect(state.profile?.memberStatus).toBeUndefined();
    expect(state.notifications).toHaveLength(1);
    expect(state.notifications[0]).toMatchObject({
      recipientClerkUserId: state.profile?.clerkUserId,
      title: "Deleted member notification",
      body: "",
      actionType: "none",
    });
    expect(state.deliveries).toHaveLength(1);
    expect(state.signedUsers).toHaveLength(0);
    expect(state.profileUpdates).toHaveLength(0);
    expect(state.subscriptions[0]).toMatchObject({ isActive: false, p256dh: "", auth: "", inactiveReason: "member_deleted" });
    expect(state.subscriptions[0].endpoint).toMatch(/^deleted:/);
    expect(state.outbox[0]).toMatchObject({ status: "skipped", lastErrorCode: "member_deleted" });
    expect(state.claims[0]).toMatchObject({ status: "rejected", profileId: ids.profileId, recipientClerkUserId: state.profile?.clerkUserId });
    expect(state.recipients[0]).toMatchObject({ profileId: ids.profileId, processingState: "inbox_created" });
    expect(state.recipients[0].recipientClerkUserId).toBeUndefined();
    expect(state.recipients[0].notificationId).toBe(ids.notificationId);
    expect(state.history[0]).toMatchObject({ profileId: ids.profileId, clerkUserId: "delete-member-owner", tournamentName: "Synthetic Tournament", playerNameSnapshot: "Delete Me" });
    expect(state.audits).toEqual(expect.arrayContaining([
      expect.objectContaining({ action: "member_status_changed", profileId: ids.profileId }),
      expect.objectContaining({ action: "member_deleted", profileId: ids.profileId, reason: "Member requested removal." }),
    ]));
    expect(state.hygiene).toHaveLength(0);
    const verifiedRows = await t.query(anyApi.profiles.listMemberVerificationProfiles, {
      adminToken: SUPERADMIN_TOKEN,
      section: "verified",
    });
    expect(verifiedRows.rows).toHaveLength(0);
    await expect(t.query(anyApi.profiles.previewMemberDeletion, {
      adminToken: SUPERADMIN_TOKEN,
      profileId: ids.profileId,
    })).rejects.toThrow("Member ini sudah dihapus.");
  });

  it("requires the exact confirmation phrase and fresh profile snapshot", async () => {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, SUPERADMIN_TOKEN));
    const { profileId } = await seedMember(t);
    const preview = await t.query(anyApi.profiles.previewMemberDeletion, { adminToken: SUPERADMIN_TOKEN, profileId });
    await expect(t.mutation(anyApi.profiles.deleteMember, {
      adminToken: SUPERADMIN_TOKEN, profileId, expectedUpdatedAt: preview.expectedUpdatedAt,
      previewToken: preview.previewToken, reason: "Requested", confirmationPhrase: "DELETE MEMBER",
    })).rejects.toThrow("Konfirmasi Hapus Member tidak cocok.");
    await expect(t.mutation(anyApi.profiles.deleteMember, {
      adminToken: SUPERADMIN_TOKEN, profileId, expectedUpdatedAt: preview.expectedUpdatedAt - 1,
      previewToken: preview.previewToken, reason: "Requested", confirmationPhrase: "HAPUS MEMBER",
    })).rejects.toThrow("Data member atau record terkait telah berubah. Muat ulang dampak Hapus Member.");
    expect((await t.run((ctx) => ctx.db.get(profileId)))?.displayName).toBe("Delete Me");
  });

  it("blocks deletion if an invitation starts processing after the preview", async () => {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, SUPERADMIN_TOKEN));
    const { profileId } = await seedMember(t);
    const preview = await t.query(anyApi.profiles.previewMemberDeletion, { adminToken: SUPERADMIN_TOKEN, profileId });
    await t.run(async (ctx) => {
      const outbox = await ctx.db.query("hermesInvitationOutbox").first();
      await ctx.db.patch(outbox!._id, { status: "processing" });
    });
    await expect(t.mutation(anyApi.profiles.deleteMember, {
      adminToken: SUPERADMIN_TOKEN, profileId, expectedUpdatedAt: preview.expectedUpdatedAt,
      previewToken: preview.previewToken, reason: "Requested", confirmationPhrase: "HAPUS MEMBER",
    })).rejects.toThrow("Undangan member sedang diproses. Tunggu sampai statusnya selesai.");
    expect((await t.run((ctx) => ctx.db.get(profileId)))?.displayName).toBe("Delete Me");
  });
});
