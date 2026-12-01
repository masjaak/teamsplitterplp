import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";

const ADMIN_TOKEN = "admin-inbox-lifecycle-token-1";
const SECOND_ADMIN_TOKEN = "admin-inbox-lifecycle-token-2";

function createTest() {
  return convexTest(schema, convexModules);
}

function asMember(t: ReturnType<typeof createTest>, subject: string) {
  return t.withIdentity({ subject, issuer: "https://clerk.test" });
}

async function seedAdmin(t: ReturnType<typeof createTest>, token: string, username: string) {
  return t.run(async (ctx) => {
    const now = Date.now();
    const adminId = await ctx.db.insert("admins", {
      username,
      passwordHash: "test",
      salt: "test",
      iterations: 1,
      label: username,
      createdAt: now,
    });
    await ctx.db.insert("adminSessions", {
      token,
      adminId,
      label: username,
      expiresAt: now + 60_000,
      createdAt: now,
    });
    await ctx.db.insert("adminAccess", {
      clerkUserId: "",
      adminId,
      role: "admin",
      status: "active",
      permissions: ["member_review"],
      createdAt: now,
      updatedAt: now,
    });
    return adminId;
  });
}

function onboardingArgs(displayName: string, clerkUserId: string) {
  return {
    clerkUserId,
    displayName,
    whatsappName: "081234567890",
    ingameNickname: `${displayName}-nick`,
    mobileLegendId: "123456789",
    mlbbId: "123456789",
    mlbbServerId: "8310",
    mainRole: "Mid",
    secondaryRole: "Roam",
    currentRank: "Mythic",
    province: "DKI Jakarta",
    cityOrRegency: "Jakarta Selatan",
    alreadyJoinedCommunityGroup: "no",
    reasonToJoin: "Mau main bareng komunitas.",
    cultureConsent: true,
    notificationConsent: true,
    registrationMode: "solo",
    maritalStatus: "married",
    eligibilityAttested: true,
  };
}

async function submitMember(
  t: ReturnType<typeof createTest>,
  clerkUserId: string,
  displayName: string,
) {
  const result = await asMember(t, clerkUserId).mutation(
    anyApi.profiles.submitOnboarding,
    onboardingArgs(displayName, clerkUserId),
  );
  await t.run((ctx) =>
    ctx.db.patch(result.profileId, {
      whatsappReconciliationState: "VERIFIED",
      whatsappMembershipProofAt: Date.now(),
      whatsappMembershipProofSource: "hermes_group_presence",
      whatsappMembershipProofGroupId: "120363404273588697@g.us",
    }),
  );
  return result.profileId;
}

async function adminRows(
  t: ReturnType<typeof createTest>,
  filter?: string,
  adminToken = ADMIN_TOKEN,
) {
  return (await t.query(
    anyApi.notifications.listAdminMine as never,
    {
      adminToken,
      paginationOpts: { numItems: 50, cursor: null },
      ...(filter ? { filter } : {}),
    } as never,
  )) as {
    page: Array<{
      notificationId: string;
      readAt: number | null;
      resolvedAt: number | null;
      sourceType: string | null;
      sourceReference: string | null;
    }>;
  };
}

describe("Admin Inbox lifecycle", () => {
  it("queues profile completion without treating it as WhatsApp proof", async () => {
    const t = createTest();
    await seedAdmin(t, ADMIN_TOKEN, "review-admin");

    const { profileId } = await asMember(t, "offline-member").mutation(
      anyApi.profiles.submitOnboarding,
      onboardingArgs("Offline Member", "offline-member"),
    );

    expect(await t.run((ctx) => ctx.db.get(profileId))).toMatchObject({
      memberStatus: "pending_review",
      whatsappReconciliationState: "WAITING_WHATSAPP_RECONCILIATION",
    });
    expect(
      (await t.run((ctx) => ctx.db.get(profileId)))?.whatsappMembershipProofAt,
    ).toBeUndefined();
  });

  // State machine:
  //   unread + unresolved -> read + unresolved (admin opens it)
  //   unread + unresolved -> unread + resolved (workflow completes first)
  //   read + unresolved -> read + resolved (workflow completes later)
  //   either resolved state remains history-only and never returns to Bell.
  it("resolves Pending Review notifications when the workflow exits through Needs Review", async () => {
    const t = createTest();
    await seedAdmin(t, ADMIN_TOKEN, "review-admin");
    await seedAdmin(t, SECOND_ADMIN_TOKEN, "second-review-admin");
    const fa = await submitMember(t, "fa", "Fa");
    const fikri = await submitMember(t, "fikri", "fikri");

    expect((await adminRows(t, "unread")).page).toHaveLength(2);
    expect((await adminRows(t, "unread", SECOND_ADMIN_TOKEN)).page).toHaveLength(2);

    await t.mutation(anyApi.profiles.markMemberVerificationNeedsReview, {
      adminToken: ADMIN_TOKEN,
      profileId: fa,
    });

    for (const token of [ADMIN_TOKEN, SECOND_ADMIN_TOKEN]) {
      expect((await adminRows(t, "unread", token)).page).toHaveLength(1);
      expect((await adminRows(t, "unread", token)).page[0].sourceReference).toBe(String(fikri));
      expect(
        (await adminRows(t, "all", token)).page.find((row) => row.sourceReference === String(fa)),
      ).toMatchObject({ resolvedAt: expect.any(Number), readAt: null });
    }

    expect(
      await t.query(anyApi.notifications.adminUnreadSummary, { adminToken: ADMIN_TOKEN }),
    ).toMatchObject({ count: 1 });

    await t.mutation(anyApi.profiles.markMemberVerificationNeedsReview, {
      adminToken: ADMIN_TOKEN,
      profileId: fikri,
    });

    for (const token of [ADMIN_TOKEN, SECOND_ADMIN_TOKEN]) {
      expect((await adminRows(t, "unread", token)).page).toHaveLength(0);
      expect((await adminRows(t, "resolved", token)).page).toHaveLength(2);
    }
    expect(
      await t.query(anyApi.notifications.adminUnreadSummary, { adminToken: ADMIN_TOKEN }),
    ).toMatchObject({ count: 0 });
  });

  it("keeps read and resolved as independent Inbox dimensions", async () => {
    const t = createTest();
    const adminId = await seedAdmin(t, ADMIN_TOKEN, "matrix-admin");
    await t.run(async (ctx) => {
      const now = Date.now();
      const rows = [
        { readAt: undefined, resolvedAt: undefined },
        { readAt: now, resolvedAt: undefined },
        { readAt: undefined, resolvedAt: now },
        { readAt: now, resolvedAt: now },
      ];
      for (const [index, state] of rows.entries()) {
        await ctx.db.insert("userNotifications", {
          recipientClerkUserId: `admin:${String(adminId)}`,
          recipientAdminId: adminId,
          type: "verification",
          title: `State ${index}`,
          body: "State matrix",
          priority: "high",
          actionType: "none",
          sourceType: "state_matrix",
          sourceReference: `state-${index}`,
          createdAt: now + index,
          expiresAt: now + 48 * 60 * 60 * 1000,
          ...state,
        });
      }
    });

    expect((await adminRows(t, "all")).page).toHaveLength(4);
    expect((await adminRows(t, "unread")).page).toHaveLength(1);
    expect((await adminRows(t, "resolved")).page).toHaveLength(2);
    expect(
      await t.query(anyApi.notifications.adminUnreadSummary, { adminToken: ADMIN_TOKEN }),
    ).toMatchObject({ count: 1 });
  });

  it("resolves only the completed member review and keeps history", async () => {
    const t = createTest();
    await seedAdmin(t, ADMIN_TOKEN, "review-admin");
    await seedAdmin(t, SECOND_ADMIN_TOKEN, "second-review-admin");
    const profileA = await submitMember(t, "member-a", "Member A");
    const profileB = await submitMember(t, "member-b", "Member B");

    const reviewed = await t.run(async ctx => {
      await ctx.db.patch(profileA, { whatsappMembershipProofAt: undefined });
      return ctx.db.get(profileA);
    });
    await t.mutation(anyApi.profiles.manualApproveMemberVerificationProfile, {
      adminToken: ADMIN_TOKEN,
      profileId: profileA,
      expectedUpdatedAt: reviewed!.updatedAt,
      reason: "Reviewed member without automated proof",
      confirmed: true,
    });

    const active = await adminRows(t);
    expect(active.page).toHaveLength(1);
    expect(active.page[0].sourceReference).toBe(String(profileB));
    expect((await adminRows(t, "unread")).page).toHaveLength(1);
    expect((await adminRows(t, "resolved")).page).toHaveLength(1);
    expect(
      await t.query(anyApi.notifications.adminUnreadSummary, { adminToken: ADMIN_TOKEN }),
    ).toMatchObject({ count: 1 });

    const history = await adminRows(t, "all");
    expect(history.page).toHaveLength(2);
    expect(history.page.find((row) => row.sourceReference === String(profileA))).toMatchObject({
      resolvedAt: expect.any(Number),
    });
    expect(history.page.find((row) => row.sourceReference === String(profileB))).toMatchObject({
      resolvedAt: null,
    });
  });

  it("keeps read separate from resolution and makes read idempotent", async () => {
    const t = createTest();
    await seedAdmin(t, ADMIN_TOKEN, "review-admin");
    const profileId = await submitMember(t, "member-read", "Member Read");
    const before = await adminRows(t);
    const notificationId = before.page[0].notificationId;

    const first = await t.mutation(anyApi.notifications.markAdminRead, {
      adminToken: ADMIN_TOKEN,
      notificationId,
    });
    const second = await t.mutation(anyApi.notifications.markAdminRead, {
      adminToken: ADMIN_TOKEN,
      notificationId,
    });

    expect(first).toMatchObject({ readAt: expect.any(Number) });
    expect(second).toEqual(first);
    expect(
      await t.query(anyApi.notifications.adminUnreadSummary, { adminToken: ADMIN_TOKEN }),
    ).toMatchObject({
      count: 0,
    });
    expect((await adminRows(t)).page).toHaveLength(1);
    expect((await adminRows(t, "unread")).page).toHaveLength(0);
    expect(profileId).toBeDefined();
  });

  it("resolves a rejected member review without touching an informational row", async () => {
    const t = createTest();
    const adminId = await seedAdmin(t, ADMIN_TOKEN, "review-admin");
    const profileId = await submitMember(t, "member-rejected", "Member Rejected");
    await t.run(async (ctx) => {
      await ctx.db.insert("userNotifications", {
        recipientClerkUserId: `admin:${String(adminId)}`,
        recipientAdminId: adminId,
        type: "system",
        title: "System maintenance",
        body: "Informational history row.",
        priority: "normal",
        actionType: "none",
        sourceType: "system_announcement",
        sourceReference: "maintenance-1",
        createdAt: Date.now(),
      });
    });

    await t.mutation(anyApi.profiles.rejectMemberVerificationProfile, {
      adminToken: ADMIN_TOKEN,
      profileId,
    });

    const history = await adminRows(t, "all");
    expect(history.page.find((row) => row.sourceReference === String(profileId))).toMatchObject({
      resolvedAt: expect.any(Number),
    });
    expect(history.page.find((row) => row.sourceReference === "maintenance-1")).toMatchObject({
      resolvedAt: null,
    });
  });

  it("does not expose member-review notifications to an admin without that capability", async () => {
    const t = createTest();
    await seedAdmin(t, ADMIN_TOKEN, "review-admin");
    await t.run(async (ctx) => {
      const now = Date.now();
      const adminId = await ctx.db.insert("admins", {
        username: "tournament-only",
        passwordHash: "test",
        salt: "test",
        iterations: 1,
        label: "Tournament Only",
        createdAt: now,
      });
      await ctx.db.insert("adminSessions", {
        token: SECOND_ADMIN_TOKEN,
        adminId,
        expiresAt: now + 60_000,
        createdAt: now,
      });
      await ctx.db.insert("adminAccess", {
        clerkUserId: "",
        adminId,
        role: "admin",
        status: "active",
        permissions: ["tournament_management"],
        createdAt: now,
        updatedAt: now,
      });
    });

    await submitMember(t, "member-scoped", "Member Scoped");

    expect(
      await t.query(anyApi.notifications.adminUnreadSummary, { adminToken: SECOND_ADMIN_TOKEN }),
    ).toEqual({ count: 0, capped: false });
    expect(
      (
        await t.query(anyApi.notifications.listAdminMine, {
          adminToken: SECOND_ADMIN_TOKEN,
          filter: "all",
          paginationOpts: { numItems: 20, cursor: null },
        })
      ).page,
    ).toHaveLength(0);
  });

  it("resolves profile-update notifications on approval and rejection", async () => {
    const t = createTest();
    await seedAdmin(t, ADMIN_TOKEN, "review-admin");
    const profileId = await submitMember(t, "member-profile", "Profile Member");
    await t.mutation(anyApi.profiles.approveMemberVerificationProfile, {
      adminToken: ADMIN_TOKEN,
      profileId,
    });

    const firstUpdate = await asMember(t, "member-profile").mutation(
      anyApi.profiles.submitOnboarding,
      onboardingArgs("Profile Member Updated", "member-profile"),
    );
    await t.mutation(anyApi.profiles.approveProfileUpdateRequest, {
      adminToken: ADMIN_TOKEN,
      requestId: firstUpdate.profileUpdateRequestId,
    });

    const secondUpdate = await asMember(t, "member-profile").mutation(
      anyApi.profiles.submitOnboarding,
      onboardingArgs("Profile Member Rejected", "member-profile"),
    );
    await t.mutation(anyApi.profiles.rejectProfileUpdateRequest, {
      adminToken: ADMIN_TOKEN,
      requestId: secondUpdate.profileUpdateRequestId,
      reason: "Perlu diperbaiki.",
    });

    const rows = await t.run((ctx) =>
      ctx.db
        .query("userNotifications")
        .withIndex("by_sourceType_sourceReference", (q) => q.eq("sourceType", "profile_update"))
        .collect(),
    );
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.resolvedAt !== undefined)).toBe(true);
  });

  it("reconciles stale linked admin rows without guessing legacy rows and is idempotent", async () => {
    const t = createTest();
    const adminId = await seedAdmin(t, ADMIN_TOKEN, "reconcile-admin");
    const staleProfileId = await submitMember(t, "stale-member", "Stale Member");
    const validProfileId = await submitMember(t, "valid-member", "Valid Member");

    const { requestId, claimId } = await t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.patch(staleProfileId, { memberStatus: "needs_review", updatedAt: now });
      const existing = await ctx.db
        .query("userNotifications")
        .withIndex("by_recipientAdminId_createdAt", (q) => q.eq("recipientAdminId", adminId))
        .collect();
      for (const row of existing) await ctx.db.delete(row._id);
      const requestId = await ctx.db.insert("profileUpdateRequests", {
        profileId: staleProfileId,
        requestedByProfileId: staleProfileId,
        currentSnapshot: {},
        proposedChanges: {},
        changedFields: [],
        status: "approved",
        submittedAt: now,
        reviewedAt: now,
        createdAt: now,
        updatedAt: now,
      });
      const campaignId = await ctx.db.insert("notificationCampaigns", {
        type: "community_invite",
        title: "Reconcile campaign",
        notificationTitle: "Reconcile campaign",
        body: "Reconcile campaign",
        status: "completed",
        recipientMode: "selected",
        selectedProfileIds: [validProfileId],
        inviteUrl: "https://chat.whatsapp.com/AbCdEf123456",
        createdBy: "Reconcile test",
        createdAt: now,
        updatedAt: now,
        idempotencyKey: "reconcile-campaign",
      });
      const recipientId = await ctx.db.insert("notificationCampaignRecipients", {
        campaignId,
        profileId: validProfileId,
        recipientClerkUserId: "valid-member",
        eligibilitySnapshot: "eligible",
        processingState: "inbox_created",
        createdAt: now,
      });
      const claimId = await ctx.db.insert("communityInviteJoinClaims", {
        campaignId,
        campaignRecipientId: recipientId,
        recipientClerkUserId: "valid-member",
        profileId: validProfileId,
        status: "confirmed",
        attemptCount: 1,
        claimedAt: now,
        lastClaimedAt: now,
        confirmedAt: now,
        createdAt: now,
        updatedAt: now,
      });
      return { requestId, claimId };
    });

    await t.run(async (ctx) => {
      const now = Date.now();
      const rows = [
        ["member_verification", String(staleProfileId)],
        ["member_verification", String(validProfileId)],
        ["profile_update", String(requestId)],
        ["join_claim", String(claimId)],
        [undefined, undefined],
      ] as const;
      for (const [sourceType, sourceReference] of rows) {
        await ctx.db.insert("userNotifications", {
          recipientClerkUserId: `admin:${String(adminId)}`,
          recipientAdminId: adminId,
          type: "verification",
          title: "Reconcile row",
          body: "Reconcile row",
          priority: "high",
          actionType: "none",
          sourceType,
          sourceReference,
          createdAt: now,
          expiresAt: now + 48 * 60 * 60 * 1000,
        });
      }
    });

    const first = await t.mutation(
      anyApi.notifications._internalReconcileAdminOperationalNotifications,
      {},
    );
    expect(first).toMatchObject({
      inspected: 5,
      resolved: 3,
      alreadyValid: 1,
      unreconcilableLegacy: 1,
      failures: 0,
    });

    const second = await t.mutation(
      anyApi.notifications._internalReconcileAdminOperationalNotifications,
      {},
    );
    expect(second).toMatchObject({
      inspected: 2,
      resolved: 0,
      alreadyValid: 1,
      unreconcilableLegacy: 1,
      failures: 0,
    });
  });
});
