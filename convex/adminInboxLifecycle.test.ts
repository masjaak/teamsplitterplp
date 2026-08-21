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
    mainRole: "Mid",
    secondaryRole: "Roam",
    currentRank: "Mythic",
    province: "DKI Jakarta",
    cityOrRegency: "Jakarta Selatan",
    alreadyJoinedCommunityGroup: "no",
    reasonToJoin: "Mau main bareng komunitas.",
    cultureConsent: true,
    registrationMode: "solo",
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
  return result.profileId;
}

async function adminRows(t: ReturnType<typeof createTest>, filter?: string) {
  return (await t.query(
    anyApi.notifications.listAdminMine as never,
    {
      adminToken: ADMIN_TOKEN,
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
  it("resolves only the completed member review and keeps history", async () => {
    const t = createTest();
    await seedAdmin(t, ADMIN_TOKEN, "review-admin");
    await seedAdmin(t, SECOND_ADMIN_TOKEN, "second-review-admin");
    const profileA = await submitMember(t, "member-a", "Member A");
    const profileB = await submitMember(t, "member-b", "Member B");

    await t.mutation(anyApi.profiles.approveMemberVerificationProfile, {
      adminToken: ADMIN_TOKEN,
      profileId: profileA,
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
    expect(await t.query(anyApi.notifications.adminUnreadSummary, { adminToken: ADMIN_TOKEN })).toMatchObject({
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
});
