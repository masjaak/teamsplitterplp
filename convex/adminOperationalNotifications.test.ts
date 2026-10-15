import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import { JOIN_CLAIM_RESUBMISSION_COOLDOWN_MS } from "./communityInviteJoinClaims";
import { ADMIN_AUTHORIZATION_ERROR, ADMIN_SESSION_EXPIRED_CODE } from "./admin_auth";
import schema from "./schema";
import { convexModules } from "./test.setup";

const ADMIN_TOKEN = "admin-operational-token-1";
const SECOND_ADMIN_TOKEN = "admin-operational-token-2";

function createTest() {
  return convexTest(schema, convexModules);
}

const asUser = (t: ReturnType<typeof createTest>, clerkUserId: string) =>
  t.withIdentity({ subject: clerkUserId, issuer: "https://clerk.test" });

async function seedAdmins(t: ReturnType<typeof createTest>) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const adminId = await ctx.db.insert("admins", {
      username: "ops-admin",
      passwordHash: "test",
      salt: "test",
      iterations: 1,
      label: "Ops Admin",
      createdAt: now,
    });
    const secondAdminId = await ctx.db.insert("admins", {
      username: "second-admin",
      passwordHash: "test",
      salt: "test",
      iterations: 1,
      label: "Second Admin",
      createdAt: now,
    });
    await ctx.db.insert("adminSessions", {
      token: ADMIN_TOKEN,
      adminId,
      label: "Ops Admin",
      expiresAt: now + 60_000,
      createdAt: now,
    });
    await ctx.db.insert("adminSessions", {
      token: SECOND_ADMIN_TOKEN,
      adminId: secondAdminId,
      label: "Second Admin",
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
    await ctx.db.insert("adminAccess", {
      clerkUserId: "",
      adminId: secondAdminId,
      role: "admin",
      status: "active",
      permissions: ["member_review"],
      createdAt: now,
      updatedAt: now,
    });
  });
}

const onboardingArgs = (clerkUserId: string) => ({
  clerkUserId,
  displayName: "Member Baru",
  whatsappName: "081234567890",
  ingameNickname: "Member Baru",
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
});

async function seedClaimableInvite(t: ReturnType<typeof createTest>) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const profileId = await ctx.db.insert("profiles", {
      clerkUserId: "claim-owner",
      displayName: "Claim Member",
      whatsappName: "081234567891",
      ingameNickname: "claim-member",
      mobileLegendId: "123456788",
      mainRole: "Mid",
      currentRank: "Mythic",
      province: "DKI Jakarta",
      cityOrRegency: "Jakarta Selatan",
      reasonToJoin: "Mau ikut komunitas.",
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
      createdBy: "Admin QA",
      createdAt: now,
      updatedAt: now,
      idempotencyKey: "admin-operational-claim-campaign",
    });
    const notificationId = await ctx.db.insert("userNotifications", {
      recipientClerkUserId: "claim-owner",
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
      recipientClerkUserId: "claim-owner",
      eligibilitySnapshot: "eligible",
      processingState: "inbox_created",
      notificationId,
      inboxCreatedAt: now,
      ctaClickedAt: now,
      createdAt: now,
    });
    return { notificationId, profileId, recipientId };
  });
}

describe("admin operational notifications", () => {
  it("exposes a stable session-expired error when the header query resumes stale", async () => {
    const t = createTest();
    const token = "admin-operational-expired-token-1";
    await t.run(async (ctx) => {
      const now = Date.now();
      const adminId = await ctx.db.insert("admins", {
        username: "expired-ops-admin",
        passwordHash: "test",
        salt: "test",
        iterations: 1,
        label: "Expired Ops Admin",
        createdAt: now,
      });
      await ctx.db.insert("adminSessions", {
        token,
        adminId,
        expiresAt: now - 1,
        createdAt: now - 60_000,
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
    });

    await expect(
      t.query(anyApi.notifications.adminUnreadSummary, { adminToken: token }),
    ).rejects.toMatchObject({
      name: "ConvexError",
      data: { code: ADMIN_SESSION_EXPIRED_CODE, message: ADMIN_AUTHORIZATION_ERROR },
    });
  });

  it("notifies every active admin once when a member enters Pending Review", async () => {
    const t = createTest();
    await seedAdmins(t);
    const member = asUser(t, "pending-member");

    await member.mutation(anyApi.profiles.submitOnboarding, onboardingArgs("pending-member"));
    const repeated = await member.mutation(
      anyApi.profiles.submitOnboarding,
      onboardingArgs("pending-member"),
    );

    expect(repeated.memberStatus).toBe("pending_review");
    const firstAdmin = await t.query(anyApi.notifications.listAdminMine, {
      adminToken: ADMIN_TOKEN,
      paginationOpts: { numItems: 20, cursor: null },
    });
    const shellPreview = await t.query(anyApi.notifications.listAdminUnreadPreview, {
      adminToken: ADMIN_TOKEN,
    });
    const secondAdmin = await t.query(anyApi.notifications.listAdminMine, {
      adminToken: SECOND_ADMIN_TOKEN,
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(firstAdmin.page).toHaveLength(1);
    expect(secondAdmin.page).toHaveLength(1);
    expect(shellPreview).toHaveLength(1);
    expect(shellPreview[0]).toMatchObject({
      title: "Member baru menunggu verifikasi",
      action: {
        kind: "internal_route",
        label: "Review Member",
        target: "/admin/member-verification?section=pending",
      },
    });
    expect(firstAdmin.page[0]).toMatchObject({
      title: "Member baru menunggu verifikasi",
      bodyPreview: "Member Baru masuk ke Pending Review dan menunggu pemeriksaan admin.",
      action: {
        kind: "internal_route",
        label: "Review Member",
        target: "/admin/member-verification?section=pending",
      },
      readAt: null,
    });
    await expect(
      t.query(anyApi.notifications.listAdminMine, {
        adminToken: "not-an-admin-token",
        paginationOpts: { numItems: 20, cursor: null },
      }),
    ).rejects.toThrow("Akses admin ditolak.");

    expect(
      await t.query(anyApi.notifications.adminUnreadSummary, { adminToken: ADMIN_TOKEN }),
    ).toEqual({ count: 1, capped: false });
    await t.mutation(anyApi.notifications.markAdminRead, {
      adminToken: ADMIN_TOKEN,
      notificationId: firstAdmin.page[0].notificationId,
    });
    expect(
      await t.query(anyApi.notifications.adminUnreadSummary, { adminToken: ADMIN_TOKEN }),
    ).toEqual({ count: 0, capped: false });
    await expect(
      t.query(anyApi.notifications.listAdminUnreadPreview, { adminToken: ADMIN_TOKEN }),
    ).resolves.toEqual([]);
  });

  it("caps the admin shell unread preview to eight rows", async () => {
    const t = createTest();
    await seedAdmins(t);
    const adminId = await t.run(async (ctx) => {
      const admin = await ctx.db
        .query("admins")
        .withIndex("by_username", (q) => q.eq("username", "ops-admin"))
        .unique();
      if (!admin) throw new Error("Admin fixture was not seeded.");
      return admin._id;
    });
    await t.run(async (ctx) => {
      const now = Date.now();
      for (let index = 0; index < 10; index++) {
        await ctx.db.insert("userNotifications", {
          recipientClerkUserId: `admin:${String(adminId)}`,
          recipientAdminId: adminId,
          type: "verification",
          title: `Unread ${index}`,
          body: "Admin inbox preview fixture.",
          priority: "normal",
          actionType: "none",
          sourceType: "preview_test",
          sourceReference: `preview-${index}`,
          createdAt: now + index,
          expiresAt: now + 60_000,
        });
      }
    });

    const preview = await t.query(anyApi.notifications.listAdminUnreadPreview, {
      adminToken: ADMIN_TOKEN,
    });
    expect(preview).toHaveLength(8);
    expect(preview.every((row: { readAt: number | null }) => row.readAt === null)).toBe(true);
  });

  it("notifies admins for each join claim attempt and dedupes a repeated submission", async () => {
    const t = createTest();
    await seedAdmins(t);
    const invite = await seedClaimableInvite(t);
    const member = asUser(t, "claim-owner");

    await member.mutation(anyApi.communityInviteJoinClaims.submitMyJoinClaim, {
      notificationId: invite.notificationId,
    });
    await member.mutation(anyApi.communityInviteJoinClaims.submitMyJoinClaim, {
      notificationId: invite.notificationId,
    });
    let inbox = await t.query(anyApi.notifications.listAdminMine, {
      adminToken: ADMIN_TOKEN,
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(inbox.page).toHaveLength(1);
    expect(inbox.page[0]).toMatchObject({
      title: "Member mengaku sudah bergabung",
      bodyPreview: "Claim Member mengonfirmasi bahwa ia sudah masuk grup.",
      action: {
        kind: "internal_route",
        label: "Review Claim",
      },
    });
    expect(inbox.page[0].action?.target).toMatch(
      /^\/admin\/member-verification\?section=needs&view=claims&claimId=[A-Za-z0-9_-]+$/,
    );

    const claims = await t.query(anyApi.communityInviteJoinClaims.listJoinClaims, {
      adminToken: ADMIN_TOKEN,
      status: "pending",
      paginationOpts: { numItems: 20, cursor: null },
    });
    await t.mutation(anyApi.communityInviteJoinClaims.rejectJoinClaim, {
      adminToken: ADMIN_TOKEN,
      claimId: claims.page[0].claimId,
      reviewNote: "Belum dapat dikonfirmasi saat ini.",
    });
    await t.run(async (ctx) => {
      const claim = (await ctx.db.query("communityInviteJoinClaims").unique())!;
      await ctx.db.patch(claim._id, {
        lastClaimedAt: Date.now() - JOIN_CLAIM_RESUBMISSION_COOLDOWN_MS,
      });
    });
    await member.mutation(anyApi.communityInviteJoinClaims.submitMyJoinClaim, {
      notificationId: invite.notificationId,
    });

    inbox = await t.query(anyApi.notifications.listAdminMine, {
      adminToken: ADMIN_TOKEN,
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(inbox.page).toHaveLength(1);
    const history = await t.query(anyApi.notifications.listAdminMine, {
      adminToken: ADMIN_TOKEN,
      filter: "all",
      paginationOpts: { numItems: 20, cursor: null },
    });
    expect(history.page).toHaveLength(2);
    const rows = await t.run((ctx) =>
      ctx.db
        .query("userNotifications")
        .withIndex("by_recipientAdminId_createdAt")
        .collect()
        .then((notifications) => notifications.filter((row) => row.recipientAdminId)),
    );
    expect(rows).toHaveLength(4);
    const keys = [...new Set(rows.map((row) => row.dedupeKey).filter(Boolean))];
    expect(keys).toHaveLength(2);
    expect(keys.some((key) => key?.endsWith(":attempt:1"))).toBe(true);
    expect(keys.some((key) => key?.endsWith(":attempt:2"))).toBe(true);
  });
});
