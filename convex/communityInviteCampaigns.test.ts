import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { createTestSuperadmin } from "./test_admin_helpers";
import { convexModules } from "./test.setup";
import { resolveWebInvitationBatchLimit } from "./communityInviteCampaigns";

const ADMIN_TOKEN = "community-invite-admin-token";
const INVITE_URL = "https://chat.whatsapp.com/AbCdEf123456";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedAdmin(t: ReturnType<typeof createTest>) {
  await t.run(async (ctx) => {
    await createTestSuperadmin(ctx, ADMIN_TOKEN, { label: "Invite QA Admin" });
  });
}

async function seedNeedsReviewProfile(
  t: ReturnType<typeof createTest>,
  clerkUserId: string,
  memberStatus: "needs_review" | "verified_member" | "rejected" | "banned" = "needs_review",
) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("profiles", {
      clerkUserId,
      displayName: "Pak Invite",
      whatsappName: "Pak Invite",
      ingameNickname: `invite-${clerkUserId}`,
      mobileLegendId: "123456789",
      mainRole: "Mid",
      currentRank: "Mythic",
      province: "DKI Jakarta",
      cityOrRegency: "Jakarta Selatan",
      reasonToJoin: "Mabar",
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
  });
}

async function seedNeedsReviewProfiles(
  t: ReturnType<typeof createTest>,
  clerkUserIds: string[],
) {
  return await t.run(async (ctx) => {
    const ids = [];
    for (const clerkUserId of clerkUserIds) {
      const now = Date.now();
      ids.push(
        await ctx.db.insert("profiles", {
          clerkUserId,
          displayName: "Pak Invite",
          whatsappName: "Pak Invite",
          ingameNickname: `invite-${clerkUserId}`,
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
        }),
      );
    }
    return ids;
  });
}

const asOwner = (t: ReturnType<typeof createTest>, clerkUserId: string) =>
  t.withIdentity({ subject: clerkUserId, issuer: "https://clerk.test" });

async function createReadyCampaign(
  t: ReturnType<typeof createTest>,
  profileId: string,
  key = "community-invite-campaign-1",
) {
  const draft = await t.mutation(anyApi.communityInviteCampaigns.createCampaignDraft, {
    adminToken: ADMIN_TOKEN,
    title: "Invite Needs Review",
    notificationTitle: "Undangan Bergabung ke Grup Pak Login Pak",
    body: "Buka Inbox untuk undangan grup resmi.",
    inviteUrl: INVITE_URL,
    recipientMode: "selected",
    selectedProfileIds: [profileId],
    idempotencyKey: key,
  });
  const preview = await t.query(anyApi.communityInviteCampaigns.previewCampaign, {
    adminToken: ADMIN_TOKEN,
    campaignId: draft.campaignId,
  });
  await t.mutation(anyApi.communityInviteCampaigns.prepareCampaign, {
    adminToken: ADMIN_TOKEN,
    campaignId: draft.campaignId,
  });
  return { campaignId: draft.campaignId, preview };
}

describe("community invite campaigns", () => {
  it("keeps the web invitation batch bounded at ten", () => {
    expect(resolveWebInvitationBatchLimit()).toBe(10);
    expect(resolveWebInvitationBatchLimit("2")).toBe(2);
    expect(resolveWebInvitationBatchLimit("500")).toBe(10);
    expect(resolveWebInvitationBatchLimit("0")).toBe(10);
  });

  it("uses admin-selected and a maximum of 500 when settings are absent", async () => {
    const t = createTest();
    await seedAdmin(t);
    expect(
      await t.query(anyApi.communityInviteCampaigns.getCommunityInviteSettings, { adminToken: ADMIN_TOKEN }),
    ).toMatchObject({ mode: "controlled_test", recipientPolicy: "admin_selected", maxRecipients: 500 });

    await t.run(async (ctx) => {
      await ctx.db.insert("communityInviteSettings", {
        key: "community_invite",
        mode: "controlled_test",
        maxRecipients: 40,
        updatedBy: "Legacy settings",
        updatedAt: Date.now(),
      });
    });
    expect(
      await t.query(anyApi.communityInviteCampaigns.getCommunityInviteSettings, { adminToken: ADMIN_TOKEN }),
    ).toMatchObject({ mode: "controlled_test", recipientPolicy: "admin_selected", maxRecipients: 40 });
  });

  it("rejects attempts to activate production campaign mode", async () => {
    const t = createTest();
    await seedAdmin(t);

    await expect(
      t.mutation(anyApi.communityInviteCampaigns.setCommunityInviteSettings, {
        adminToken: ADMIN_TOKEN,
        mode: "production_enabled",
        recipientPolicy: "admin_selected",
        maxRecipients: 50,
      }),
    ).rejects.toThrow("Mode production tidak tersedia.");
  });

  it.each([0, 1.5, 501])("rejects invalid admin maximum %s without rounding", async (maxRecipients) => {
    const t = createTest();
    await seedAdmin(t);

    await expect(
      t.mutation(anyApi.communityInviteCampaigns.setCommunityInviteSettings, {
        adminToken: ADMIN_TOKEN,
        mode: "controlled_test",
        recipientPolicy: "admin_selected",
        maxRecipients,
      }),
    ).rejects.toThrow("Batas penerima tidak valid.");
  });

  it("preserves 201 and rejects a non-admin settings update", async () => {
    const t = createTest();
    await seedAdmin(t);
    await expect(
      t.mutation(anyApi.communityInviteCampaigns.setCommunityInviteSettings, {
        adminToken: "not-an-admin",
        mode: "controlled_test",
        recipientPolicy: "admin_selected",
        maxRecipients: 50,
      }),
    ).rejects.toThrow("Akses admin ditolak.");

    await expect(
      t.mutation(anyApi.communityInviteCampaigns.setCommunityInviteSettings, {
        adminToken: ADMIN_TOKEN,
        mode: "controlled_test",
        recipientPolicy: "admin_selected",
        maxRecipients: 201,
      }),
    ).resolves.toMatchObject({ maxRecipients: 201 });
  });

  it("runs the noon web invitation flow while WhatsApp is unavailable and is idempotent", async () => {
    const t = createTest();
    await seedAdmin(t);
    const eligibleIds = await seedNeedsReviewProfiles(t, [
      "noon-eligible-1",
      "noon-eligible-2",
      "noon-eligible-3",
    ]);
    const verifiedId = await seedNeedsReviewProfile(t, "noon-verified", "verified_member");
    const rejectedId = await seedNeedsReviewProfile(t, "noon-rejected", "rejected");
    const bannedId = await seedNeedsReviewProfile(t, "noon-banned", "banned");
    const duplicateIds = await seedNeedsReviewProfiles(t, ["noon-duplicate-1", "noon-duplicate-2"]);
    await t.run(async (ctx) => {
      await ctx.db.patch(verifiedId, { alreadyJoinedCommunityGroup: "no" });
      await ctx.db.patch(duplicateIds[0], { whatsappName: "08123456789" });
      await ctx.db.patch(duplicateIds[1], { whatsappName: "+628123456789" });
      await ctx.db.insert("hermesAgents", {
        agentId: "plp-hermes",
        name: "Paused worker",
        environment: "test",
        whatsappConnected: false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      });
    });
    await createReadyCampaign(t, String(eligibleIds[0]), "manual-invite-template");

    const previous = process.env.PLP_ONBOARDING_BATCH_LIMIT;
    process.env.PLP_ONBOARDING_BATCH_LIMIT = "2";
    try {
      const first = await t.mutation(anyApi.communityInviteCampaigns.runNoonInvitationJob, {});
      expect(first).toMatchObject({ created: true, queued: true, batchLimit: 2 });
      const repeated = await t.mutation(anyApi.communityInviteCampaigns.runNoonInvitationJob, {});
      expect(repeated).toMatchObject({ created: false, campaignId: first.campaignId });

      await t.mutation(anyApi.communityInviteCampaigns.processCampaignBatch, {
        campaignId: first.campaignId,
        batchToken: 1,
      });
      const state = await t.run(async (ctx) => ({
        campaign: await ctx.db.get(first.campaignId),
        recipients: await ctx.db
          .query("notificationCampaignRecipients")
          .withIndex("by_campaign", (q) => q.eq("campaignId", first.campaignId))
          .collect(),
        notifications: await ctx.db.query("userNotifications").collect(),
        profiles: await Promise.all([
          ...eligibleIds.map((id) => ctx.db.get(id)),
          ctx.db.get(verifiedId),
          ctx.db.get(rejectedId),
          ctx.db.get(bannedId),
          ...duplicateIds.map((id) => ctx.db.get(id)),
        ]),
        campaigns: await ctx.db.query("notificationCampaigns").collect(),
      }));
      expect(state.campaign).toMatchObject({ status: "completed", inboxCreatedCount: 2 });
      expect(state.recipients.filter((row) => row.processingState === "inbox_created")).toHaveLength(2);
      expect(state.notifications.filter((row) => row.type === "community_invite")).toHaveLength(2);
      expect(state.profiles.map((profile) => profile?.memberStatus)).toEqual([
        "needs_review",
        "needs_review",
        "needs_review",
        "verified_member",
        "rejected",
        "banned",
        "needs_review",
        "needs_review",
      ]);
      expect(state.campaigns.filter((campaign) => campaign.idempotencyKey.startsWith("web-community-invite:"))).toHaveLength(1);
    } finally {
      if (previous === undefined) delete process.env.PLP_ONBOARDING_BATCH_LIMIT;
      else process.env.PLP_ONBOARDING_BATCH_LIMIT = previous;
    }
  });

  it("hands eligible noon recipients to one WhatsApp outbox and recovers a missing handoff without repeating Inbox delivery", async () => {
    const t = createTest();
    await seedAdmin(t);
    const eligible = await seedNeedsReviewProfile(t, "wa-noon-eligible");
    const rejected = await seedNeedsReviewProfile(t, "wa-noon-rejected", "rejected");
    const malformedUnrelated = await seedNeedsReviewProfile(t, "wa-noon-malformed-unrelated", "verified_member");
    await t.run(async (ctx) => {
      await ctx.db.patch(eligible, { whatsappName: "08123456789", maritalStatus: "married", eligibilityAttestedAt: Date.now(), alreadyJoinedCommunityGroup: "no" });
      await ctx.db.patch(rejected, { whatsappName: "08123456788", maritalStatus: "married", eligibilityAttestedAt: Date.now(), alreadyJoinedCommunityGroup: "no" });
      await ctx.db.patch(malformedUnrelated, { whatsappName: "legacy-user2026" });
    });
    await createReadyCampaign(t, String(eligible), "wa-template");
    const beforeEnabled = process.env.PLP_WHATSAPP_INVITATIONS_ENABLED;
    const beforeTarget = process.env.PLP_WHATSAPP_INVITATION_GROUP_JID;
    process.env.PLP_WHATSAPP_INVITATIONS_ENABLED = "true";
    process.env.PLP_WHATSAPP_INVITATION_GROUP_JID = "120363404273588697@g.us";
    try {
      const first = await t.mutation(anyApi.communityInviteCampaigns.runNoonInvitationJob, {});
      expect(first).toMatchObject({ whatsappOutbox: { queued: 1, held: 0, deduplicated: 0 } });
      await t.mutation(anyApi.communityInviteCampaigns.runNoonInvitationJob, {});
      await t.mutation(anyApi.communityInviteCampaigns.processCampaignBatch, { campaignId: first.campaignId, batchToken: 1 });
      const state = await t.run(async (ctx) => ({
        campaign: await ctx.db.get(first.campaignId),
        outbox: await ctx.db.query("hermesInvitationOutbox" as never).collect(),
        inbox: await ctx.db.query("userNotifications").collect(),
      }));
      expect(state.outbox).toHaveLength(1);
      expect(state.outbox[0]).toMatchObject({ profileId: eligible, groupId: "120363404273588697@g.us", status: "pending" });
      expect(state.inbox.filter((row) => row.type === "community_invite")).toHaveLength(1);

      await t.run(async (ctx) => ctx.db.delete(state.outbox[0]._id));
      const recovered = await t.mutation(anyApi.communityInviteCampaigns.runNoonInvitationJob, {});
      expect(recovered).toMatchObject({ created: false, campaignId: first.campaignId, whatsappOutbox: { queued: 1 } });
      const recoveredState = await t.run(async (ctx) => ({
        campaign: await ctx.db.get(first.campaignId),
        outbox: await ctx.db.query("hermesInvitationOutbox" as never).collect(),
        inbox: await ctx.db.query("userNotifications").collect(),
        noonCampaigns: (await ctx.db.query("notificationCampaigns").collect()).filter((row) => row.idempotencyKey.startsWith("web-community-invite:")),
      }));
      expect(recoveredState.outbox).toHaveLength(1);
      expect(recoveredState.inbox.filter((row) => row.type === "community_invite")).toHaveLength(1);
      expect(recoveredState.noonCampaigns).toHaveLength(1);
      expect(recoveredState.campaign).toMatchObject({ whatsappOutboxQueuedCount: 1, whatsappOutboxHeldCount: 0 });
    } finally {
      if (beforeEnabled === undefined) delete process.env.PLP_WHATSAPP_INVITATIONS_ENABLED; else process.env.PLP_WHATSAPP_INVITATIONS_ENABLED = beforeEnabled;
      if (beforeTarget === undefined) delete process.env.PLP_WHATSAPP_INVITATION_GROUP_JID; else process.env.PLP_WHATSAPP_INVITATION_GROUP_JID = beforeTarget;
    }
  });

  it("holds a malformed identity whose exact digits collide with the eligible recipient", async () => {
    const t = createTest();
    await seedAdmin(t);
    const eligible = await seedNeedsReviewProfile(t, "wa-noon-exact-collision");
    const malformed = await seedNeedsReviewProfile(t, "wa-noon-malformed-collision", "verified_member");
    await t.run(async (ctx) => {
      await ctx.db.patch(eligible, { whatsappName: "08123456789", maritalStatus: "married", eligibilityAttestedAt: Date.now(), alreadyJoinedCommunityGroup: "no" });
      await ctx.db.patch(malformed, { whatsappName: "legacy 628123456789" });
    });
    await createReadyCampaign(t, String(eligible), "wa-exact-collision-template");
    const beforeEnabled = process.env.PLP_WHATSAPP_INVITATIONS_ENABLED;
    const beforeTarget = process.env.PLP_WHATSAPP_INVITATION_GROUP_JID;
    process.env.PLP_WHATSAPP_INVITATIONS_ENABLED = "true";
    process.env.PLP_WHATSAPP_INVITATION_GROUP_JID = "120363404273588697@g.us";
    try {
      const result = await t.mutation(anyApi.communityInviteCampaigns.runNoonInvitationJob, {});
      expect(result).toMatchObject({ whatsappOutbox: { queued: 0, held: 1 } });
      const state = await t.run(async (ctx) => ({
        outbox: await ctx.db.query("hermesInvitationOutbox" as never).collect(),
        inbox: await ctx.db.query("userNotifications").collect(),
      }));
      expect(state.outbox).toHaveLength(0);
      await t.mutation(anyApi.communityInviteCampaigns.processCampaignBatch, { campaignId: result.campaignId, batchToken: 1 });
      expect((await t.run((ctx) => ctx.db.query("userNotifications").collect())).filter((row) => row.type === "community_invite")).toHaveLength(1);
    } finally {
      if (beforeEnabled === undefined) delete process.env.PLP_WHATSAPP_INVITATIONS_ENABLED; else process.env.PLP_WHATSAPP_INVITATIONS_ENABLED = beforeEnabled;
      if (beforeTarget === undefined) delete process.env.PLP_WHATSAPP_INVITATION_GROUP_JID; else process.env.PLP_WHATSAPP_INVITATION_GROUP_JID = beforeTarget;
    }
  });

  it("hands manual and noon campaigns to the canonical Hermes outbox without duplicating Inbox notifications", async () => {
    const t = createTest();
    await seedAdmin(t);
    const manualProfileId = await seedNeedsReviewProfile(t, "parity-manual");
    const scheduledProfileId = await seedNeedsReviewProfile(t, "parity-scheduled");
    const beforeEnabled = process.env.PLP_WHATSAPP_INVITATIONS_ENABLED;
    const beforeTarget = process.env.PLP_WHATSAPP_INVITATION_GROUP_JID;
    process.env.PLP_WHATSAPP_INVITATIONS_ENABLED = "true";
    process.env.PLP_WHATSAPP_INVITATION_GROUP_JID = "120363404273588697@g.us";
    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.patch(manualProfileId, { whatsappName: "08123456780", maritalStatus: "married", eligibilityAttestedAt: now, alreadyJoinedCommunityGroup: "no" });
      await ctx.db.patch(scheduledProfileId, { whatsappName: "08123456781", maritalStatus: "married", eligibilityAttestedAt: now, alreadyJoinedCommunityGroup: "no" });
    });
    const manual = await createReadyCampaign(t, String(manualProfileId), "manual-parity");

    try {
      const manualQueue = await t.mutation(anyApi.communityInviteCampaigns.queueCampaign, {
        adminToken: ADMIN_TOKEN,
        campaignId: manual.campaignId,
      });
      expect(manualQueue).toMatchObject({ queued: true, whatsappOutbox: { queued: 1, held: 0, deduplicated: 0 } });
      await t.mutation(anyApi.communityInviteCampaigns.processCampaignBatch, {
        campaignId: manual.campaignId,
        batchToken: 1,
      });
      const scheduled = await t.mutation(anyApi.communityInviteCampaigns.runNoonInvitationJob, {});
      await t.mutation(anyApi.communityInviteCampaigns.processCampaignBatch, {
        campaignId: scheduled.campaignId,
        batchToken: 1,
      });
      await t.mutation(anyApi.communityInviteCampaigns.queueCampaign, {
        adminToken: ADMIN_TOKEN,
        campaignId: manual.campaignId,
      });

      const state = await t.run(async (ctx) => ({
        manual: await ctx.db.get(manual.campaignId),
        scheduled: scheduled.campaignId ? await ctx.db.get(scheduled.campaignId) : null,
        outbox: await ctx.db.query("hermesInvitationOutbox" as never).collect(),
        invites: (await ctx.db.query("userNotifications").collect()).filter((row) => row.type === "community_invite"),
      }));
      expect(state.manual).toMatchObject({ status: "completed", snapshotRecipientCount: 1, inboxCreatedCount: 1 });
      expect(state.scheduled).toMatchObject({ status: "completed", snapshotRecipientCount: 1, inboxCreatedCount: 1 });
      expect(state.outbox).toHaveLength(2);
      expect(state.outbox.map((row: { profileId: unknown; status: string }) => [row.profileId, row.status])).toEqual([
        [manualProfileId, "pending"],
        [scheduledProfileId, "pending"],
      ]);
      expect(state.invites).toHaveLength(2);
    } finally {
      if (beforeEnabled === undefined) delete process.env.PLP_WHATSAPP_INVITATIONS_ENABLED; else process.env.PLP_WHATSAPP_INVITATIONS_ENABLED = beforeEnabled;
      if (beforeTarget === undefined) delete process.env.PLP_WHATSAPP_INVITATION_GROUP_JID; else process.env.PLP_WHATSAPP_INVITATION_GROUP_JID = beforeTarget;
    }
  });

  it("normalizes a legacy zero maximum so an admin-selected Inbox campaign can proceed", async () => {
    const t = createTest();
    await seedAdmin(t);
    const profileId = await seedNeedsReviewProfile(t, "invite-legacy-zero");
    await t.run(async (ctx) => {
      await ctx.db.insert("communityInviteSettings", {
        key: "community_invite",
        mode: "controlled_test",
        recipientPolicy: "admin_selected",
        controlledProfileIds: [],
        maxRecipients: 0,
        updatedBy: "Legacy settings",
        updatedAt: Date.now(),
      });
    });

    const { preview } = await createReadyCampaign(t, String(profileId), "community-invite-legacy-zero");

    expect(preview).toMatchObject({
      selectedRows: 1,
      eligibleRecipients: 1,
      activePushRecipients: 0,
      withoutPushRecipients: 1,
      maximumRecipients: 500,
      recipientPolicy: "admin_selected",
      gate: { allowed: true },
    });
  });

  it("rejects a raw invite URL in member-facing copy before any campaign write", async () => {
    const t = createTest();
    await seedAdmin(t);
    const profileId = await seedNeedsReviewProfile(t, "invite-copy");
    await expect(
      t.mutation(anyApi.communityInviteCampaigns.createCampaignDraft, {
        adminToken: ADMIN_TOKEN,
        title: "Invite copy",
        notificationTitle: "Undangan",
        body: `Buka ${INVITE_URL}`,
        inviteUrl: INVITE_URL,
        recipientMode: "selected",
        selectedProfileIds: [profileId],
        idempotencyKey: "community-invite-campaign-copy",
      }),
    ).rejects.toThrow("Pesan Inbox tidak valid.");
    const campaigns = await t.run((ctx) => ctx.db.query("notificationCampaigns").collect());
    expect(campaigns).toHaveLength(0);
  });

  it("keeps preview write-free, then snapshots and creates Inbox before push", async () => {
    const t = createTest();
    await seedAdmin(t);
    const profileId = await seedNeedsReviewProfile(t, "invite-owner");
    await t.mutation(anyApi.communityInviteCampaigns.setCommunityInviteSettings, {
      adminToken: ADMIN_TOKEN,
      mode: "controlled_test",
      controlledProfileIds: [profileId],
      maxRecipients: 1,
    });

    const { campaignId, preview } = await createReadyCampaign(t, String(profileId));
    expect(preview).toMatchObject({
      selectedRows: 1,
      eligibleRecipients: 1,
      activePushRecipients: 0,
      withoutPushRecipients: 1,
      gate: { allowed: true },
    });
    let state = await t.run(async (ctx) => ({
      recipients: await ctx.db.query("notificationCampaignRecipients").collect(),
      notifications: await ctx.db.query("userNotifications").collect(),
    }));
    expect(state.recipients).toHaveLength(0);
    expect(state.notifications).toHaveLength(0);

    expect(
      await t.mutation(anyApi.communityInviteCampaigns.queueCampaign, {
        adminToken: ADMIN_TOKEN,
        campaignId,
      }),
    ).toEqual({ campaignId, queued: true });
    await t.mutation(anyApi.communityInviteCampaigns.processCampaignBatch, {
      campaignId,
      batchToken: 1,
    });
    state = await t.run(async (ctx) => ({
      campaign: await ctx.db.get(campaignId),
      recipients: await ctx.db.query("notificationCampaignRecipients").collect(),
      notifications: await ctx.db.query("userNotifications").collect(),
    }));
    expect(state.campaign).toMatchObject({ status: "completed", inboxCreatedCount: 1 });
    expect(state.recipients).toHaveLength(1);
    expect(state.notifications).toHaveLength(1);
    expect(state.notifications[0]).toMatchObject({
      type: "community_invite",
      actionType: "community_invite",
      dedupeKey: `community-invite:${campaignId}:invite-owner`,
    });
    expect(JSON.stringify(state.notifications)).not.toContain(INVITE_URL);
    expect(JSON.stringify(state.notifications)).not.toContain("chat.whatsapp.com");
    const inbox = await asOwner(t, "invite-owner").query(anyApi.notifications.listMine, {
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(inbox.page).toHaveLength(1);
    expect(JSON.stringify(inbox.page)).not.toContain(INVITE_URL);
  });

  it("reconciles new Inbox and same-campaign idempotent delivery separately", async () => {
    const t = createTest();
    await seedAdmin(t);
    const profileId = await seedNeedsReviewProfile(t, "invite-idempotent");
    await t.mutation(anyApi.communityInviteCampaigns.setCommunityInviteSettings, {
      adminToken: ADMIN_TOKEN,
      mode: "controlled_test",
      recipientPolicy: "admin_selected",
      maxRecipients: 1,
    });
    const { campaignId } = await createReadyCampaign(
      t,
      String(profileId),
      "community-invite-idempotent",
    );
    await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("userNotifications", {
        recipientClerkUserId: "invite-idempotent",
        type: "community_invite",
        title: "Existing Inbox",
        body: "Existing message",
        priority: "high",
        actionType: "community_invite",
        sourceType: "community_invite",
        sourceReference: String(campaignId),
        dedupeKey: `community-invite:${campaignId}:invite-idempotent`,
        createdAt: now,
        expiresAt: now + 60_000,
        pushDeliveryStatus: "queued",
      });
    });
    await t.mutation(anyApi.communityInviteCampaigns.queueCampaign, {
      adminToken: ADMIN_TOKEN,
      campaignId,
    });
    await t.mutation(anyApi.communityInviteCampaigns.processCampaignBatch, {
      campaignId,
      batchToken: 1,
    });

    const detail = await t.query(anyApi.communityInviteCampaigns.getCampaignDetail, {
      adminToken: ADMIN_TOKEN,
      campaignId,
      paginationOpts: { numItems: 50, cursor: null },
    });
    expect(detail?.campaign).toMatchObject({
      inboxCreatedCount: 0,
      inboxIdempotentCount: 1,
    });
    expect(detail?.summary).toMatchObject({
      selected: 1,
      eligible: 1,
      inboxCreated: 0,
      inboxIdempotent: 1,
      inboxDelivered: 1,
      countsReconciled: true,
    });
  });

  it("allows selected 16 with 15 eligible, then sends only the 15 eligible recipients", async () => {
    const t = createTest();
    await seedAdmin(t);
    const profileIds = await Promise.all(
      Array.from({ length: 16 }, (_, index) =>
        seedNeedsReviewProfile(
          t,
          `invite-bulk-${index}`,
          index === 15 ? "verified_member" : "needs_review",
        ),
      ),
    );
    await t.mutation(anyApi.communityInviteCampaigns.setCommunityInviteSettings, {
      adminToken: ADMIN_TOKEN,
      mode: "controlled_test",
      recipientPolicy: "admin_selected",
      maxRecipients: 15,
    });
    const draft = await t.mutation(anyApi.communityInviteCampaigns.createCampaignDraft, {
      adminToken: ADMIN_TOKEN,
      title: "Invite 15 eligible",
      notificationTitle: "Undangan Grup",
      body: "Buka Inbox untuk undangan resmi.",
      inviteUrl: INVITE_URL,
      recipientMode: "selected",
      selectedProfileIds: profileIds,
      idempotencyKey: "community-invite-16-selected-15-eligible",
    });

    const preview = await t.query(anyApi.communityInviteCampaigns.previewCampaign, {
      adminToken: ADMIN_TOKEN,
      campaignId: draft.campaignId,
    });
    expect(preview).toMatchObject({
      selectedRows: 16,
      eligibleRecipients: 15,
      skippedRecipients: 1,
      activePushRecipients: 0,
      withoutPushRecipients: 15,
      maximumRecipients: 500,
      gate: { allowed: true },
    });

    await t.mutation(anyApi.communityInviteCampaigns.prepareCampaign, {
      adminToken: ADMIN_TOKEN,
      campaignId: draft.campaignId,
    });
    await t.mutation(anyApi.communityInviteCampaigns.queueCampaign, {
      adminToken: ADMIN_TOKEN,
      campaignId: draft.campaignId,
    });
    await t.mutation(anyApi.communityInviteCampaigns.processCampaignBatch, {
      campaignId: draft.campaignId,
      batchToken: 1,
    });
    const state = await t.run(async (ctx) => ({
      recipients: await ctx.db.query("notificationCampaignRecipients").collect(),
      notifications: await ctx.db.query("userNotifications").collect(),
      claims: await ctx.db.query("communityInviteJoinClaims").collect(),
    }));
    expect(state.recipients).toHaveLength(16);
    expect(state.recipients.filter((row) => row.processingState === "inbox_created")).toHaveLength(15);
    expect(state.recipients.filter((row) => row.processingState === "skipped")).toHaveLength(1);
    expect(state.notifications).toHaveLength(15);
    expect(state.claims).toHaveLength(0);
  });

  it("delivers a production-shaped 112-recipient campaign across Inbox batches", async () => {
    const t = createTest();
    await seedAdmin(t);
    const profileIds = await Promise.all(
      Array.from({ length: 112 }, (_, index) => seedNeedsReviewProfile(t, `invite-112-${index}`)),
    );
    const memberVerificationPage = await t.query(anyApi.profiles.listMemberVerificationProfiles, {
      adminToken: ADMIN_TOKEN,
      section: "needs",
      pageSize: 2_000,
    });
    expect(memberVerificationPage).toMatchObject({ totalMatched: 112, hasMore: false });
    expect(memberVerificationPage.rows).toHaveLength(112);
    await t.mutation(anyApi.communityInviteCampaigns.setCommunityInviteSettings, {
      adminToken: ADMIN_TOKEN,
      mode: "controlled_test",
      recipientPolicy: "admin_selected",
      maxRecipients: 500,
    });
    const draft = await t.mutation(anyApi.communityInviteCampaigns.createCampaignDraft, {
      adminToken: ADMIN_TOKEN,
      title: "Invite 112",
      notificationTitle: "Undangan Grup",
      body: "Buka Inbox untuk undangan resmi.",
      inviteUrl: INVITE_URL,
      recipientMode: "selected",
      selectedProfileIds: profileIds,
      idempotencyKey: "community-invite-112-boundary",
    });
    const preview = await t.query(anyApi.communityInviteCampaigns.previewCampaign, {
      adminToken: ADMIN_TOKEN,
      campaignId: draft.campaignId,
    });
    expect(preview).toMatchObject({
      selectedRows: 112,
      eligibleRecipients: 112,
      skippedRecipients: 0,
      maximumRecipients: 500,
      gate: { allowed: true },
    });
    await t.mutation(anyApi.communityInviteCampaigns.prepareCampaign, {
      adminToken: ADMIN_TOKEN,
      campaignId: draft.campaignId,
    });
    await t.mutation(anyApi.communityInviteCampaigns.queueCampaign, {
      adminToken: ADMIN_TOKEN,
      campaignId: draft.campaignId,
    });
    await t.mutation(anyApi.communityInviteCampaigns.processCampaignBatch, {
      campaignId: draft.campaignId,
      batchToken: 1,
    });
    await t.mutation(anyApi.communityInviteCampaigns.processCampaignBatch, {
      campaignId: draft.campaignId,
      batchToken: 2,
    });
    await t.mutation(anyApi.communityInviteCampaigns.processCampaignBatch, {
      campaignId: draft.campaignId,
      batchToken: 3,
    });

    const state = await t.run(async (ctx) => ({
      campaign: await ctx.db.get(draft.campaignId),
      recipients: await ctx.db.query("notificationCampaignRecipients").collect(),
      notifications: await ctx.db.query("userNotifications").collect(),
    }));
    expect(state.campaign).toMatchObject({
      status: "completed",
      snapshotRecipientCount: 112,
      processedCount: 112,
      inboxCreatedCount: 112,
      inboxIdempotentCount: 0,
      skippedCount: 0,
    });
    expect(state.recipients).toHaveLength(112);
    expect(state.notifications).toHaveLength(112);

    const detail = await t.query(anyApi.communityInviteCampaigns.getCampaignDetail, {
      adminToken: ADMIN_TOKEN,
      campaignId: draft.campaignId,
      paginationOpts: { numItems: 50, cursor: null },
    });
    expect(detail?.summary).toMatchObject({
      selected: 112,
      eligible: 112,
      inboxCreated: 112,
      inboxIdempotent: 0,
      pushTargets: 112,
      countsReconciled: true,
    });

    await t.mutation(anyApi.communityInviteCampaigns.processCampaignBatch, {
      campaignId: draft.campaignId,
      batchToken: 3,
    });
    expect(await t.run((ctx) => ctx.db.query("userNotifications").collect())).toHaveLength(112);
  }, 15_000);

  it("resolves Select All from the server-filtered Needs Review set", async () => {
    const t = createTest();
    await seedAdmin(t);
    await Promise.all(
      Array.from({ length: 112 }, (_, index) => seedNeedsReviewProfile(t, `select-all-${index}`)),
    );

    const all = await t.query(anyApi.communityInviteCampaigns.previewNeedsReviewSelection, {
      adminToken: ADMIN_TOKEN,
      selectionFilter: { inviteStatus: "all", claimStatus: "all" },
    });
    expect(all).toMatchObject({ selectedCount: 112, overLimit: false, maximumRecipients: 500 });
    expect(all.profileIds).toHaveLength(112);

    const filtered = await t.query(anyApi.communityInviteCampaigns.previewNeedsReviewSelection, {
      adminToken: ADMIN_TOKEN,
      selectionFilter: { search: "select-all-111", inviteStatus: "all", claimStatus: "all" },
    });
    expect(filtered).toMatchObject({ selectedCount: 1, overLimit: false });
    expect(filtered.profileIds).toHaveLength(1);
  });

  it("does not turn a legacy 50 setting into an admin-selected campaign cap", async () => {
    const t = createTest();
    await seedAdmin(t);
    await Promise.all(
      Array.from({ length: 112 }, (_, index) =>
        seedNeedsReviewProfile(t, `select-all-legacy-${index}`),
      ),
    );
    await t.mutation(anyApi.communityInviteCampaigns.setCommunityInviteSettings, {
      adminToken: ADMIN_TOKEN,
      mode: "controlled_test",
      recipientPolicy: "admin_selected",
      maxRecipients: 50,
    });

    const selection = await t.query(anyApi.communityInviteCampaigns.previewNeedsReviewSelection, {
      adminToken: ADMIN_TOKEN,
      selectionFilter: { inviteStatus: "all", claimStatus: "all" },
    });

    expect(selection).toMatchObject({
      selectedCount: 112,
      overLimit: false,
      maximumRecipients: 500,
    });
    expect(selection.profileIds).toHaveLength(112);
  });

  it("resolves a filtered Select All match beyond the old 501-row scan", async () => {
    const t = createTest();
    await seedAdmin(t);
    await seedNeedsReviewProfiles(
      t,
      Array.from({ length: 501 }, (_, index) => `select-all-filler-${index}`),
    );
    const tailProfileId = (
      await seedNeedsReviewProfiles(t, ["select-all-tail-target"])
    )[0];

    const filtered = await t.query(anyApi.communityInviteCampaigns.previewNeedsReviewSelection, {
      adminToken: ADMIN_TOKEN,
      selectionFilter: { search: "tail-target", inviteStatus: "all", claimStatus: "all" },
    });
    expect(filtered).toMatchObject({ selectedCount: 1, overLimit: false });
    expect(filtered.profileIds).toEqual([tailProfileId]);
  });

  it("resolves an all-eligible campaign at send time instead of trusting loaded rows", async () => {
    const t = createTest();
    await seedAdmin(t);
    await Promise.all(
      Array.from({ length: 51 }, (_, index) => seedNeedsReviewProfile(t, `all-eligible-${index}`)),
    );
    const draft = await t.mutation(anyApi.communityInviteCampaigns.createCampaignDraft, {
      adminToken: ADMIN_TOKEN,
      title: "All Needs Review",
      notificationTitle: "Undangan Grup",
      body: "Buka Inbox untuk undangan resmi.",
      inviteUrl: INVITE_URL,
      recipientMode: "all_eligible",
      selectionFilter: { inviteStatus: "all", claimStatus: "all" },
      idempotencyKey: "community-invite-all-needs-review",
    });
    const preview = await t.query(anyApi.communityInviteCampaigns.previewCampaign, {
      adminToken: ADMIN_TOKEN,
      campaignId: draft.campaignId,
    });
    expect(preview).toMatchObject({
      selectedRows: 51,
      eligibleRecipients: 51,
      maximumRecipients: 500,
    });
  });

  it("accepts 500 server matches and rejects 501 without truncating the campaign", async () => {
    const t = createTest();
    await seedAdmin(t);
    await Promise.all(
      Array.from({ length: 500 }, (_, index) => seedNeedsReviewProfile(t, `limit-${index}`)),
    );

    const atCapacity = await t.query(anyApi.communityInviteCampaigns.previewNeedsReviewSelection, {
      adminToken: ADMIN_TOKEN,
      selectionFilter: { inviteStatus: "all", claimStatus: "all" },
    });
    expect(atCapacity).toMatchObject({ selectedCount: 500, overLimit: false, maximumRecipients: 500 });
    expect(atCapacity.profileIds).toHaveLength(500);

    await seedNeedsReviewProfile(t, "limit-500");
    const overCapacity = await t.query(anyApi.communityInviteCampaigns.previewNeedsReviewSelection, {
      adminToken: ADMIN_TOKEN,
      selectionFilter: { inviteStatus: "all", claimStatus: "all" },
    });
    expect(overCapacity).toMatchObject({ selectedCount: 501, overLimit: true, maximumRecipients: 500 });
    expect(overCapacity.profileIds).toHaveLength(500);

    const draft = await t.mutation(anyApi.communityInviteCampaigns.createCampaignDraft, {
      adminToken: ADMIN_TOKEN,
      title: "Over-limit Needs Review",
      notificationTitle: "Undangan Grup",
      body: "Buka Inbox untuk undangan resmi.",
      inviteUrl: INVITE_URL,
      recipientMode: "all_eligible",
      selectionFilter: { inviteStatus: "all", claimStatus: "all" },
      idempotencyKey: "community-invite-over-limit",
    });
    await expect(
      t.query(anyApi.communityInviteCampaigns.previewCampaign, {
        adminToken: ADMIN_TOKEN,
        campaignId: draft.campaignId,
      }),
    ).rejects.toThrow("melebihi batas campaign 500");
  });

  it("allows a new re-send to a previously invited member who has not joined", async () => {
    const t = createTest();
    await seedAdmin(t);
    const notJoined = await seedNeedsReviewProfile(t, "invite-resend-not-joined");
    const alreadyJoined = await seedNeedsReviewProfile(t, "invite-resend-joined");
    await t.run(async (ctx) => {
      await ctx.db.patch(alreadyJoined, { alreadyJoinedCommunityGroup: "yes" });
    });
    await t.mutation(anyApi.communityInviteCampaigns.setCommunityInviteSettings, {
      adminToken: ADMIN_TOKEN,
      mode: "controlled_test",
      recipientPolicy: "admin_selected",
      maxRecipients: 2,
    });

    const first = await createReadyCampaign(t, String(notJoined), "community-invite-resend-a");
    await t.mutation(anyApi.communityInviteCampaigns.queueCampaign, {
      adminToken: ADMIN_TOKEN,
      campaignId: first.campaignId,
    });
    await t.mutation(anyApi.communityInviteCampaigns.processCampaignBatch, {
      campaignId: first.campaignId,
      batchToken: 1,
    });

    const secondDraft = await t.mutation(anyApi.communityInviteCampaigns.createCampaignDraft, {
      adminToken: ADMIN_TOKEN,
      title: "Reminder",
      notificationTitle: "Reminder",
      body: "Buka Inbox untuk reminder.",
      inviteUrl: INVITE_URL,
      recipientMode: "selected",
      selectedProfileIds: [notJoined, alreadyJoined],
      idempotencyKey: "community-invite-resend-b",
      includePreviouslyInvited: true,
    });
    const secondPreview = await t.query(anyApi.communityInviteCampaigns.previewCampaign, {
      adminToken: ADMIN_TOKEN,
      campaignId: secondDraft.campaignId,
    });
    expect(secondPreview).toMatchObject({
      selectedRows: 2,
      eligibleRecipients: 1,
      skippedRecipients: 1,
      skippedByReason: { already_joined: 1 },
    });
    await t.mutation(anyApi.communityInviteCampaigns.prepareCampaign, {
      adminToken: ADMIN_TOKEN,
      campaignId: secondDraft.campaignId,
    });
    await t.mutation(anyApi.communityInviteCampaigns.queueCampaign, {
      adminToken: ADMIN_TOKEN,
      campaignId: secondDraft.campaignId,
    });
    await t.mutation(anyApi.communityInviteCampaigns.processCampaignBatch, {
      campaignId: secondDraft.campaignId,
      batchToken: 1,
    });
    expect(await t.run((ctx) => ctx.db.query("userNotifications").collect())).toHaveLength(2);
  });

  it("blocks disabled delivery and revalidates a recipient that became approved", async () => {
    const t = createTest();
    await seedAdmin(t);
    const profileId = await seedNeedsReviewProfile(t, "invite-approved");
    await t.mutation(anyApi.communityInviteCampaigns.setCommunityInviteSettings, {
      adminToken: ADMIN_TOKEN,
      mode: "disabled",
      maxRecipients: 50,
    });
    const { campaignId } = await createReadyCampaign(t, String(profileId));
    await expect(
      t.mutation(anyApi.communityInviteCampaigns.queueCampaign, { adminToken: ADMIN_TOKEN, campaignId }),
    ).rejects.toThrow("safety gate");

    await t.mutation(anyApi.communityInviteCampaigns.setCommunityInviteSettings, {
      adminToken: ADMIN_TOKEN,
      mode: "controlled_test",
      recipientPolicy: "admin_selected",
      maxRecipients: 50,
    });
    await t.run(async (ctx) => {
      await ctx.db.patch(profileId, { memberStatus: "verified_member", approvedAt: Date.now() });
    });
    await expect(
      t.mutation(anyApi.communityInviteCampaigns.queueCampaign, { adminToken: ADMIN_TOKEN, campaignId }),
    ).rejects.toThrow("safety gate");
    const state = await t.run(async (ctx) => ({
      campaign: await ctx.db.get(campaignId),
      recipients: await ctx.db.query("notificationCampaignRecipients").collect(),
      notifications: await ctx.db.query("userNotifications").collect(),
    }));
    expect(state.campaign).toMatchObject({ status: "ready" });
    expect(state.recipients).toHaveLength(0);
    expect(state.notifications).toHaveLength(0);
  });

  it("skips an ambiguous duplicate Clerk identity instead of guessing a recipient", async () => {
    const t = createTest();
    await seedAdmin(t);
    const profileId = await seedNeedsReviewProfile(t, "invite-duplicate");
    await seedNeedsReviewProfile(t, "invite-duplicate");
    await t.mutation(anyApi.communityInviteCampaigns.setCommunityInviteSettings, {
      adminToken: ADMIN_TOKEN,
      mode: "controlled_test",
      controlledProfileIds: [profileId],
      maxRecipients: 1,
    });
    const { campaignId, preview } = await createReadyCampaign(
      t,
      String(profileId),
      "community-invite-campaign-duplicate",
    );
    expect(preview).toMatchObject({
      eligibleRecipients: 0,
      skippedRecipients: 1,
      gate: { allowed: false, reason: "empty" },
    });
    await expect(
      t.mutation(anyApi.communityInviteCampaigns.queueCampaign, { adminToken: ADMIN_TOKEN, campaignId }),
    ).rejects.toThrow("safety gate");
    const rows = await t.run((ctx) => ctx.db.query("notificationCampaignRecipients").collect());
    expect(rows).toHaveLength(0);
    expect(await t.run((ctx) => ctx.db.query("userNotifications").collect())).toHaveLength(0);
  });

  it("authorizes owner-only secure resolution and keeps first open/click idempotent", async () => {
    const t = createTest();
    await seedAdmin(t);
    const profileId = await seedNeedsReviewProfile(t, "invite-owner");
    await seedNeedsReviewProfile(t, "invite-other");
    await t.mutation(anyApi.communityInviteCampaigns.setCommunityInviteSettings, {
      adminToken: ADMIN_TOKEN,
      mode: "controlled_test",
      controlledProfileIds: [profileId],
      maxRecipients: 1,
    });
    const { campaignId } = await createReadyCampaign(t, String(profileId), "community-invite-campaign-2");
    await t.mutation(anyApi.communityInviteCampaigns.queueCampaign, { adminToken: ADMIN_TOKEN, campaignId });
    await t.mutation(anyApi.communityInviteCampaigns.processCampaignBatch, { campaignId, batchToken: 1 });
    const notificationId = await t.run(async (ctx) => (await ctx.db.query("userNotifications").unique())!._id);

    await expect(
      asOwner(t, "invite-other").mutation(anyApi.communityInviteCampaigns.resolveInvite, {
        notificationId,
      }),
    ).rejects.toThrow("Undangan tidak tersedia.");
    const firstOpen = await asOwner(t, "invite-owner").mutation(
      anyApi.communityInviteCampaigns.recordInviteOpened,
      { notificationId },
    );
    const secondOpen = await asOwner(t, "invite-owner").mutation(
      anyApi.communityInviteCampaigns.recordInviteOpened,
      { notificationId },
    );
    expect(secondOpen).toEqual(firstOpen);
    const resolved = await asOwner(t, "invite-owner").mutation(
      anyApi.communityInviteCampaigns.resolveInvite,
      { notificationId },
    );
    expect(resolved.inviteUrl).toBe(INVITE_URL);
    const repeated = await asOwner(t, "invite-owner").mutation(
      anyApi.communityInviteCampaigns.resolveInvite,
      { notificationId },
    );
    expect(repeated.ctaClickedAt).toBe(resolved.ctaClickedAt);
    const state = await t.run((ctx) => ctx.db.get(profileId));
    expect(state?.memberStatus).toBe("needs_review");
  });

  it("stops queued work after cancellation and never resolves an expired invite", async () => {
    const t = createTest();
    await seedAdmin(t);
    const profileId = await seedNeedsReviewProfile(t, "invite-expired");
    await t.mutation(anyApi.communityInviteCampaigns.setCommunityInviteSettings, {
      adminToken: ADMIN_TOKEN,
      mode: "controlled_test",
      controlledProfileIds: [profileId],
      maxRecipients: 1,
    });
    const { campaignId } = await createReadyCampaign(t, String(profileId), "community-invite-campaign-3");
    await t.mutation(anyApi.communityInviteCampaigns.queueCampaign, { adminToken: ADMIN_TOKEN, campaignId });
    await t.mutation(anyApi.communityInviteCampaigns.cancelCampaign, { adminToken: ADMIN_TOKEN, campaignId });
    expect(
      await t.mutation(anyApi.communityInviteCampaigns.processCampaignBatch, { campaignId, batchToken: 1 }),
    ).toMatchObject({ status: "ignored" });
    expect(await t.run((ctx) => ctx.db.query("userNotifications").collect())).toHaveLength(0);

    const fresh = await createReadyCampaign(t, String(profileId), "community-invite-campaign-4");
    await t.mutation(anyApi.communityInviteCampaigns.queueCampaign, {
      adminToken: ADMIN_TOKEN,
      campaignId: fresh.campaignId,
    });
    await t.mutation(anyApi.communityInviteCampaigns.processCampaignBatch, {
      campaignId: fresh.campaignId,
      batchToken: 1,
    });
    const notificationId = await t.run(async (ctx) => {
      const rows = await ctx.db.query("userNotifications").collect();
      return rows.find((row) => row.sourceReference === String(fresh.campaignId))!._id;
    });
    await t.run(async (ctx) => {
      await ctx.db.patch(fresh.campaignId, { expiresAt: Date.now() - 1, status: "completed" });
    });
    expect(
      await asOwner(t, "invite-expired").query(anyApi.communityInviteCampaigns.getInviteState, {
        notificationId,
      }),
    ).toEqual({ state: "expired" });
    await expect(
      asOwner(t, "invite-expired").mutation(anyApi.communityInviteCampaigns.resolveInvite, {
        notificationId,
      }),
    ).rejects.toThrow("Undangan tidak tersedia.");
  });

  it("does not expose an active campaign invite after its Inbox notification expires", async () => {
    const t = createTest();
    await seedAdmin(t);
    const profileId = await seedNeedsReviewProfile(t, "invite-notification-expired");
    await t.mutation(anyApi.communityInviteCampaigns.setCommunityInviteSettings, {
      adminToken: ADMIN_TOKEN,
      mode: "controlled_test",
      controlledProfileIds: [profileId],
      maxRecipients: 1,
    });
    const { campaignId } = await createReadyCampaign(
      t,
      String(profileId),
      "community-invite-campaign-notification-expired",
    );
    await t.mutation(anyApi.communityInviteCampaigns.queueCampaign, { adminToken: ADMIN_TOKEN, campaignId });
    await t.mutation(anyApi.communityInviteCampaigns.processCampaignBatch, { campaignId, batchToken: 1 });
    const notificationId = await t.run(async (ctx) => {
      const row = (await ctx.db.query("userNotifications").unique())!;
      await ctx.db.patch(row._id, { expiresAt: Date.now() - 1 });
      return row._id;
    });

    expect(
      await asOwner(t, "invite-notification-expired").query(anyApi.notifications.getMine, { notificationId }),
    ).toBeNull();
    await expect(
      asOwner(t, "invite-notification-expired").mutation(
        anyApi.communityInviteCampaigns.resolveInvite,
        { notificationId },
      ),
    ).rejects.toThrow("Undangan tidak tersedia.");
  });
});
