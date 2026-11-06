import { describe, expect, it } from "vitest";
import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import schema from "./schema";
import { convexModules } from "./test.setup";

const secret = "synthetic-invitation-secret";
const groupId = "120363404273588697@g.us";

async function setup() {
  const t = convexTest(schema, convexModules);
  const ids = await t.run(async (ctx) => {
    const now = Date.now();
    const profileId = await ctx.db.insert("profiles", {
      clerkUserId: "synthetic-invite-member", displayName: "Synthetic", whatsappName: "08123456789",
      ingameNickname: "Synthetic", mobileLegendId: "123456789", mainRole: "Mid", currentRank: "Mythic",
      province: "DKI Jakarta", cityOrRegency: "Jakarta", reasonToJoin: "Mabar", cultureConsent: true,
      memberStatus: "needs_review", participationStatus: "active", allowNotifications: true,
      calendarConnected: false, registrationMode: "solo", submittedAt: now, createdAt: now, updatedAt: now,
      maritalStatus: "married", eligibilityAttestedAt: now, alreadyJoinedCommunityGroup: "no",
    });
    const campaignId = await ctx.db.insert("notificationCampaigns", {
      type: "community_invite", title: "Synthetic", notificationTitle: "Synthetic", body: "Synthetic",
      status: "queued", recipientMode: "selected", selectedProfileIds: [profileId], inviteUrl: "https://chat.whatsapp.com/Test123",
      createdBy: "test", createdAt: now, updatedAt: now, idempotencyKey: "synthetic-campaign",
    });
    const invitationId = await ctx.db.insert("hermesInvitationOutbox", {
      profileId, campaignId, groupId, status: "pending", attemptCount: 0, createdAt: now, updatedAt: now, availableAt: now,
    });
    return { profileId, campaignId, invitationId };
  });
  return { t, ...ids };
}

async function addVerifiedProfile(t: ReturnType<typeof convexTest>, clerkUserId: string, whatsappName: string) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("profiles", {
      clerkUserId, displayName: "Synthetic", whatsappName,
      ingameNickname: `verified-${clerkUserId}`, mobileLegendId: "123456789",
      mainRole: "Mid", currentRank: "Mythic", province: "DKI Jakarta",
      cityOrRegency: "Jakarta", reasonToJoin: "Mabar", cultureConsent: true,
      memberStatus: "verified_member", participationStatus: "active", allowNotifications: true,
      calendarConnected: false, registrationMode: "solo", createdAt: now, updatedAt: now,
    });
  });
}

async function withConfig(run: () => Promise<void>) {
  const old = { ...process.env };
  process.env.HERMES_HEARTBEAT_SECRET = secret;
  process.env.PLP_WHATSAPP_INVITATIONS_ENABLED = "true";
  process.env.PLP_WHATSAPP_INVITATION_GROUP_JID = groupId;
  try { await run(); } finally {
    for (const key of ["HERMES_HEARTBEAT_SECRET", "PLP_WHATSAPP_INVITATIONS_ENABLED", "PLP_WHATSAPP_INVITATION_GROUP_JID"]) {
      if (old[key] === undefined) delete process.env[key]; else process.env[key] = old[key];
    }
  }
}

describe("WhatsApp invitation outbox", () => {
  it("requires authorization, revalidates eligibility, and holds unknown acknowledgments", async () => withConfig(async () => {
    const { t, invitationId } = await setup();
    await expect(t.action(anyApi.hermesInvitations.claim, { secret: "wrong", leaseToken: "test-lease" })).rejects.toThrow();
    const claim = await t.action(anyApi.hermesInvitations.claim, { secret, leaseToken: "test-lease" });
    expect(claim).toMatchObject({ invitationId, groupId });
    await expect(t.action(anyApi.hermesInvitations.validate, { secret, invitationId, leaseToken: "test-lease" })).resolves.toMatchObject({ eligible: true, phone: "628123456789" });
    await expect(t.action(anyApi.hermesInvitations.ack, { secret, invitationId, leaseToken: "test-lease", result: "unknown" })).resolves.toMatchObject({ status: "unknown" });
    expect(await t.action(anyApi.hermesInvitations.claim, { secret, leaseToken: "another-lease" })).toBeNull();
    const attempts = await t.run((ctx) => ctx.db.query("hermesInvitationAttempts").collect());
    expect(attempts).toMatchObject([{ attempt: 1, status: "unknown" }]);
  }));

  it("records sender acceptance as sent and records delivered only after a WhatsApp receipt", async () => withConfig(async () => {
    const { t, invitationId } = await setup();
    await t.action(anyApi.hermesInvitations.claim, { secret, leaseToken: "delivery-lease" });
    await expect(t.action(anyApi.hermesInvitations.ack, {
      secret, invitationId, leaseToken: "delivery-lease", result: "sent", messageId: "synthetic-sent-message",
    })).resolves.toMatchObject({ status: "sent" });
    const sent = await t.run((ctx) => ctx.db.get(invitationId));
    expect(sent).toMatchObject({ status: "sent", messageId: "synthetic-sent-message" });
    expect(sent?.deliveredAt).toBeUndefined();
    await expect(t.action(anyApi.hermesInvitations.recordDelivery, {
      secret: "wrong", messageId: "synthetic-sent-message",
    })).rejects.toThrow();
    await expect(t.action(anyApi.hermesInvitations.recordDelivery, {
      secret, messageId: "synthetic-sent-message",
    })).resolves.toMatchObject({ updated: true, status: "delivered" });
    const delivered = await t.run((ctx) => ctx.db.get(invitationId));
    expect(delivered).toMatchObject({ status: "delivered", messageId: "synthetic-sent-message" });
    expect(delivered?.deliveredAt).toEqual(expect.any(Number));
    await expect(t.action(anyApi.hermesInvitations.recordDelivery, {
      secret, messageId: "synthetic-sent-message",
    })).resolves.toMatchObject({ updated: false, status: "delivered" });
  }));

  it("requeues the same unresolved-LID outbox once without creating another Inbox notification", async () => withConfig(async () => {
    const { t, profileId, campaignId, invitationId } = await setup();
    const now = Date.now();
    await t.run(async (ctx) => {
      const notificationId = await ctx.db.insert("userNotifications", {
        recipientClerkUserId: "synthetic-invite-member",
        type: "community_invite",
        title: "Synthetic invite",
        body: "Synthetic invite",
        priority: "normal",
        actionType: "community_invite",
        createdAt: now,
      });
      await ctx.db.patch(campaignId, { status: "completed", expiresAt: now + 60_000 });
      await ctx.db.patch(invitationId, { status: "skipped", attemptCount: 1, lastErrorCode: "unresolved_group_identity", updatedAt: now });
      await ctx.db.insert("notificationCampaignRecipients", {
        campaignId,
        profileId,
        recipientClerkUserId: "synthetic-invite-member",
        eligibilitySnapshot: "eligible",
        processingState: "inbox_created",
        createdAt: now,
        notificationId,
        inboxCreatedAt: now,
      });
      await ctx.db.insert("hermesInvitationAttempts", {
        invitationId,
        attempt: 1,
        status: "skipped",
        startedAt: now - 1000,
        finishedAt: now,
        errorCode: "unresolved_group_identity",
      });
    });

    await expect(t.action(anyApi.hermesInvitations.requeueSkipped, {
      secret: "wrong",
      invitationId,
    })).rejects.toThrow();
    await expect(t.action(anyApi.hermesInvitations.requeueSkipped, { secret, invitationId }))
      .resolves.toMatchObject({ requeued: true, reason: "unresolved_group_identity" });
    await expect(t.action(anyApi.hermesInvitations.requeueSkipped, { secret, invitationId }))
      .resolves.toMatchObject({ requeued: false, reason: "not_skipped" });

    const state = await t.run(async (ctx) => ({
      outbox: await ctx.db.get(invitationId),
      outboxCount: (await ctx.db.query("hermesInvitationOutbox").collect()).length,
      inboxCount: (await ctx.db.query("userNotifications").collect()).filter((row) => row.type === "community_invite").length,
      attemptCount: (await ctx.db.query("hermesInvitationAttempts").collect()).length,
    }));
    expect(state.outbox).toMatchObject({ status: "pending", attemptCount: 1, requeueCount: 1 });
    expect(state.outboxCount).toBe(1);
    expect(state.inboxCount).toBe(1);
    expect(state.attemptCount).toBe(1);

    const claim = await t.action(anyApi.hermesInvitations.claim, { secret, leaseToken: "manual-requeue-lease" });
    expect(claim).toMatchObject({ invitationId, groupId });
    await expect(t.action(anyApi.hermesInvitations.validate, { secret, invitationId, leaseToken: "manual-requeue-lease" }))
      .resolves.toMatchObject({ eligible: true, phone: "628123456789", groupId });
  }));

  it("records invitation group-presence uncertainty on the outbox and attempt", async () => withConfig(async () => {
    const { t, invitationId } = await setup();
    await t.action(anyApi.hermesInvitations.claim, { secret, leaseToken: "uncertain-presence-lease" });
    await t.action(anyApi.hermesInvitations.ack, {
      secret,
      invitationId,
      leaseToken: "uncertain-presence-lease",
      result: "sent",
      messageId: "uncertain-presence-message",
      groupPresenceUncertain: true,
      unresolvedGroupLidCount: 14,
    });
    const state = await t.run(async (ctx) => ({
      outbox: await ctx.db.get(invitationId),
      attempts: await ctx.db.query("hermesInvitationAttempts").collect(),
    }));
    expect(state.outbox).toMatchObject({ status: "sent", groupPresenceUncertain: true, unresolvedGroupLidCount: 14 });
    expect(state.attempts[0]).toMatchObject({ status: "sent", groupPresenceUncertain: true, unresolvedGroupLidCount: 14 });
  }));

  it("treats the legacy sender delivered acknowledgment as sent until a real receipt arrives", async () => withConfig(async () => {
    const { t, invitationId } = await setup();
    await t.action(anyApi.hermesInvitations.claim, { secret, leaseToken: "legacy-lease" });
    await t.action(anyApi.hermesInvitations.ack, {
      secret, invitationId, leaseToken: "legacy-lease", result: "delivered", messageId: "legacy-send-message",
    });
    const row = await t.run((ctx) => ctx.db.get(invitationId));
    expect(row).toMatchObject({ status: "sent", messageId: "legacy-send-message" });
    expect(row?.deliveredAt).toBeUndefined();
  }));

  it("fails closed when a member is banned after the campaign was queued", async () => withConfig(async () => {
    const { t, profileId, invitationId } = await setup();
    await t.action(anyApi.hermesInvitations.claim, { secret, leaseToken: "race-lease" });
    await t.run((ctx) => ctx.db.patch(profileId, { memberStatus: "banned" }));
    await expect(t.action(anyApi.hermesInvitations.validate, { secret, invitationId, leaseToken: "race-lease" })).resolves.toMatchObject({ eligible: false });
  }));

  it("allows a unique valid recipient when an unrelated profile has malformed numeric identity data", async () => withConfig(async () => {
    const { t, invitationId } = await setup();
    await t.action(anyApi.hermesInvitations.claim, { secret, leaseToken: "unrelated-malformed-lease" });
    await addVerifiedProfile(t, "synthetic-malformed-unrelated", "legacy-user2026");
    await expect(t.action(anyApi.hermesInvitations.validate, {
      secret, invitationId, leaseToken: "unrelated-malformed-lease",
    })).resolves.toMatchObject({ eligible: true, phone: "628123456789", groupId });
  }));

  it("holds a recipient when an unresolved identity has the exact same normalized phone digits", async () => withConfig(async () => {
    const { t, invitationId } = await setup();
    await t.action(anyApi.hermesInvitations.claim, { secret, leaseToken: "exact-duplicate-lease" });
    await addVerifiedProfile(t, "synthetic-malformed-collision", "legacy 628123456789");
    await expect(t.action(anyApi.hermesInvitations.validate, {
      secret, invitationId, leaseToken: "exact-duplicate-lease",
    })).resolves.toMatchObject({ eligible: false });
  }));

  it("retries only confirmed pre-send failures and stops after three attempts", async () => withConfig(async () => {
    const { t, invitationId } = await setup();
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const leaseToken = `retry-${attempt}`;
      await t.action(anyApi.hermesInvitations.claim, { secret, leaseToken });
      const result = await t.action(anyApi.hermesInvitations.ack, { secret, invitationId, leaseToken, result: "retry", errorCode: "backend_unavailable" });
      expect(result.status).toBe(attempt === 3 ? "failed" : "retry");
      if (attempt < 3) await t.run((ctx) => ctx.db.patch(invitationId, { availableAt: Date.now() }));
    }
    expect(await t.action(anyApi.hermesInvitations.claim, { secret, leaseToken: "retry-4" })).toBeNull();
  }));

  it("holds an expired in-flight lease as unknown rather than sending again", async () => withConfig(async () => {
    const { t, invitationId } = await setup();
    await t.action(anyApi.hermesInvitations.claim, { secret, leaseToken: "expired" });
    await t.run((ctx) => ctx.db.patch(invitationId, { availableAt: Date.now() - 1, leaseExpiresAt: Date.now() - 1 }));
    expect(await t.action(anyApi.hermesInvitations.claim, { secret, leaseToken: "new" })).toBeNull();
    expect((await t.run((ctx) => ctx.db.get(invitationId)))?.status).toBe("unknown");
  }));
});
