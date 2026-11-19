import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { createTestAdmin, createTestSuperadmin } from "./test_admin_helpers";
import { convexModules } from "./test.setup";

const SUPERADMIN_TOKEN = "member-verification-superadmin";
const REVIEW_ADMIN_TOKEN = "member-verification-review-admin";
const LIMITED_ADMIN_TOKEN = "member-verification-limited-admin";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedProfile(
  t: ReturnType<typeof createTest>,
  overrides: Record<string, unknown> = {},
) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const profileId = await ctx.db.insert("profiles", {
      clerkUserId: "member-verification-owner",
      displayName: "Reza",
      whatsappName: "081234567890",
      ingameNickname: "reza",
      ingameNicknameDisplay: "Reza",
      mobileLegendId: "123456789",
      mlbbId: "123456789",
      mlbbServerId: "8310",
      mainRole: "Mid",
      currentRank: "Mythic",
      province: "Jawa Barat",
      cityOrRegency: "Bekasi",
      reasonToJoin: "Mau ikut mabar.",
      cultureConsent: true,
      communityRulesAcceptedAt: now,
      notificationConsentAt: now,
      maritalStatus: "married",
      eligibilityAttestedAt: now,
      hasChildren: true,
      discoverySource: "friend",
      whatsappReconciliationState: "VERIFIED",
      whatsappMembershipProofAt: now,
      whatsappMembershipProofSource: "hermes_group_presence",
      whatsappMembershipProofGroupId: "120363404273588697@g.us",
      memberStatus: "needs_review",
      submittedAt: now,
      participationStatus: "active",
      allowNotifications: true,
      calendarConnected: false,
      registrationMode: "solo",
      createdAt: now,
      updatedAt: now,
      ...overrides,
    });
    return profileId;
  });
}

describe("Member Verification action contract", () => {
  it("captures the real Convex error for an incomplete Reza-like Needs Review row", async () => {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, SUPERADMIN_TOKEN));
    const profileId = await seedProfile(t, { cultureConsent: false });

    const page = await t.query(anyApi.profiles.listMemberVerificationProfiles, {
      adminToken: SUPERADMIN_TOKEN,
      section: "needs",
    });
    expect(page.rows[0]).toMatchObject({
      displayName: "Reza",
      bucket: "needs_review",
      approvable: false,
      missingRequiredFields: ["Consent kultur PLP"],
    });

    await expect(
      t.mutation(anyApi.profiles.approveMemberVerificationProfile, {
        adminToken: SUPERADMIN_TOKEN,
        profileId,
      }),
    ).rejects.toThrow("Profil belum lengkap. Lengkapi data verifikasi dulu sebelum approve.");
    expect((await t.run((ctx) => ctx.db.get(profileId)))?.memberStatus).toBe("needs_review");
  });

  it("requires explicit eligibility attestation on complete legacy Needs Review rows", async () => {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, SUPERADMIN_TOKEN));
    const profileId = await seedProfile(t, {
      submittedAt: undefined,
      communityRulesAcceptedAt: undefined,
      notificationConsentAt: undefined,
      maritalStatus: undefined,
      eligibilityAttestedAt: undefined,
      hasChildren: undefined,
      discoverySource: undefined,
      mlbbServerId: undefined,
    });

    const page = await t.query(anyApi.profiles.listMemberVerificationProfiles, {
      adminToken: SUPERADMIN_TOKEN,
      section: "needs",
    });
    expect(page.rows[0]).toMatchObject({ bucket: "needs_review", approvable: true, canApprove: false });

    await expect(
      t.mutation(anyApi.profiles.approveMemberVerificationProfile, {
        adminToken: SUPERADMIN_TOKEN,
        profileId,
      }),
    ).rejects.toThrow("Eligibility member belum dikonfirmasi melalui formulir.");
  });

  it("requires member_review for a regular Admin before changing verification state", async () => {
    const t = createTest();
    await t.run((ctx) => createTestAdmin(ctx, LIMITED_ADMIN_TOKEN, ["tournament_management"]));
    const profileId = await seedProfile(t, { memberStatus: "pending_review" });

    await expect(
      t.mutation(anyApi.profiles.approveMemberVerificationProfile, {
        adminToken: LIMITED_ADMIN_TOKEN,
        profileId,
      }),
    ).rejects.toThrow("Tidak memiliki izin 'member_review'.");
  });

  it("allows a reasoned, explicit manual approval without Hermes proof and audits the admin decision", async () => {
    const t = createTest();
    await t.run((ctx) => createTestAdmin(ctx, REVIEW_ADMIN_TOKEN, ["member_review"], { label: "Review Admin" }));
    const profileId = await seedProfile(t, {
      whatsappReconciliationState: undefined,
      whatsappMembershipProofAt: undefined,
      whatsappMembershipProofSource: undefined,
      whatsappMembershipProofGroupId: undefined,
    });
    const profile = await t.run((ctx) => ctx.db.get(profileId));
    const page = await t.query(anyApi.profiles.listMemberVerificationProfiles, {
      adminToken: REVIEW_ADMIN_TOKEN,
      section: "needs",
    });
    expect(page.rows[0]).toMatchObject({ profileId, canApprove: true });

    await expect(t.mutation(anyApi.profiles.manualApproveMemberVerificationProfile, {
      adminToken: REVIEW_ADMIN_TOKEN,
      profileId,
      expectedUpdatedAt: profile!.updatedAt,
      reason: "Verified profile and eligibility manually.",
      confirmed: true,
    })).resolves.toMatchObject({ ok: true, memberStatus: "verified_member" });

    const result = await t.run(async (ctx) => ({
      profile: await ctx.db.get(profileId),
      audits: await ctx.db.query("profileVerificationAuditLogs").collect(),
    }));
    expect(result.profile).toMatchObject({
      memberStatus: "verified_member",
      approvalSourceType: "MANUAL_ADMIN_APPROVAL",
      approvedBy: "Review Admin",
    });
    expect(result.profile?.whatsappMembershipProofAt).toBeUndefined();
    expect(result.audits).toMatchObject([expect.objectContaining({
      profileId,
      actorLabel: "Review Admin",
      actorAdminId: expect.any(String),
      approvalSourceType: "MANUAL_ADMIN_APPROVAL",
      reason: "Verified profile and eligibility manually.",
      afterStatus: "verified_member",
      createdAt: expect.any(Number),
    })]);
  });

  it("does not let manual approval bypass completeness, eligibility, blocked, rejected, or banned guards", async () => {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, SUPERADMIN_TOKEN));
    const incomplete = await seedProfile(t, { cultureConsent: false, whatsappMembershipProofAt: undefined });
    const noAttestation = await seedProfile(t, { clerkUserId: "no-attestation", eligibilityAttestedAt: undefined, whatsappMembershipProofAt: undefined });
    const rejected = await seedProfile(t, { clerkUserId: "manual-rejected", memberStatus: "rejected", whatsappMembershipProofAt: undefined });
    const banned = await seedProfile(t, { clerkUserId: "manual-banned", memberStatus: "banned", moderationStatus: "blocked", whatsappMembershipProofAt: undefined });
    const rows = [incomplete, noAttestation, rejected, banned];
    for (const profileId of rows) {
      const profile = await t.run((ctx) => ctx.db.get(profileId));
      await expect(t.mutation(anyApi.profiles.manualApproveMemberVerificationProfile, {
        adminToken: SUPERADMIN_TOKEN,
        profileId,
        expectedUpdatedAt: profile!.updatedAt,
        reason: "Manual review.",
        confirmed: true,
      })).rejects.toThrow();
      expect((await t.run((ctx) => ctx.db.get(profileId)))?.memberStatus).not.toBe("verified_member");
    }
  });

  it("rejects manual approval without explicit confirmation or a reason", async () => {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, SUPERADMIN_TOKEN));
    const profileId = await seedProfile(t, { whatsappMembershipProofAt: undefined });
    const profile = await t.run((ctx) => ctx.db.get(profileId));
    await expect(t.mutation(anyApi.profiles.manualApproveMemberVerificationProfile, {
      adminToken: SUPERADMIN_TOKEN,
      profileId,
      expectedUpdatedAt: profile!.updatedAt,
      reason: " ",
      confirmed: true,
    })).rejects.toThrow();
    await expect(t.mutation(anyApi.profiles.manualApproveMemberVerificationProfile, {
      adminToken: SUPERADMIN_TOKEN,
      profileId,
      expectedUpdatedAt: profile!.updatedAt,
      reason: "Manual review.",
      confirmed: false,
    })).rejects.toThrow();
  });

  it("restores a complete Needs Review row to Pending Review and creates its review notification", async () => {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, SUPERADMIN_TOKEN));
    const profileId = await seedProfile(t);

    await expect(
      t.mutation(anyApi.profiles.restoreMemberVerificationPending, {
        adminToken: SUPERADMIN_TOKEN,
        profileId,
      }),
    ).resolves.toMatchObject({ ok: true, memberStatus: "pending_review" });
    expect((await t.run((ctx) => ctx.db.get(profileId)))?.memberStatus).toBe("pending_review");
    await expect(
      t.query(anyApi.profiles.listMemberVerificationProfiles, {
        adminToken: SUPERADMIN_TOKEN,
        section: "pending",
      }),
    ).resolves.toMatchObject({ rows: [expect.objectContaining({ profileId: String(profileId) })] });
    expect(
      await t.run((ctx) =>
        ctx.db
          .query("userNotifications")
          .withIndex("by_sourceType_sourceReference", (q) =>
            q.eq("sourceType", "member_verification").eq("sourceReference", String(profileId)),
          )
          .collect(),
      ),
    ).toHaveLength(1);
  });

  it.each([
    ["reject", "rejected"],
    ["ban", "banned"],
  ] as const)(
    "executes a valid %s transition without leaving the queue row",
    async (action, status) => {
      const t = createTest();
      await t.run((ctx) => createTestSuperadmin(ctx, SUPERADMIN_TOKEN));
      const profileId = await seedProfile(t, { memberStatus: "pending_review" });
      const mutation =
        action === "reject"
          ? anyApi.profiles.rejectMemberVerificationProfile
          : anyApi.profiles.banMemberVerificationProfile;

      await expect(
        t.mutation(mutation, { adminToken: SUPERADMIN_TOKEN, profileId }),
      ).resolves.toMatchObject({ ok: true, memberStatus: status });
      expect((await t.run((ctx) => ctx.db.get(profileId)))?.memberStatus).toBe(status);
    },
  );

  it("returns the structured session-expired error without changing the profile", async () => {
    const t = createTest();
    const profileId = await t.run(async (ctx) => {
      const now = Date.now();
      await createTestAdmin(ctx, REVIEW_ADMIN_TOKEN, ["member_review"], { now });
      const id = await ctx.db.insert("profiles", {
        clerkUserId: "expired-admin-member",
        displayName: "Pending Member",
        whatsappName: "081234567891",
        ingameNickname: "pending-member",
        mobileLegendId: "123456788",
        mainRole: "Mid",
        currentRank: "Mythic",
        province: "DKI Jakarta",
        cityOrRegency: "Jakarta Selatan",
        reasonToJoin: "Mabar",
        cultureConsent: true,
        memberStatus: "pending_review",
        submittedAt: now,
        participationStatus: "active",
        allowNotifications: true,
        calendarConnected: false,
        registrationMode: "solo",
        createdAt: now,
        updatedAt: now,
      });
      const session = await ctx.db
        .query("adminSessions")
        .withIndex("by_token", (q) => q.eq("token", REVIEW_ADMIN_TOKEN))
        .unique();
      await ctx.db.patch(session!._id, { expiresAt: now - 1 });
      return id;
    });

    await expect(
      t.mutation(anyApi.profiles.approveMemberVerificationProfile, {
        adminToken: REVIEW_ADMIN_TOKEN,
        profileId,
      }),
    ).rejects.toMatchObject({
      data: { code: "ADMIN_SESSION_EXPIRED", message: "Akses admin ditolak." },
    });
    expect((await t.run((ctx) => ctx.db.get(profileId)))?.memberStatus).toBe("pending_review");
  });
});
