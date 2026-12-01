import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { internal } from "./_generated/api";
import { canAccessMemberFeature } from "../src/lib/member-status";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin } from "./test_admin_helpers";

// Manual approval transitions pending/needs_review → verified; automated admission retains proof.
function createTest() { return convexTest(schema, convexModules); }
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


const proofNow = Date.now();
const cases = [
  { name: "absent proof", proof: {}, canApprove: true },
  { name: "waiting state", proof: { whatsappReconciliationState: "WAITING_WHATSAPP_RECONCILIATION", whatsappMembershipProofAt: 1_000, whatsappMembershipProofSource: "hermes_group_presence" }, canApprove: true },
  { name: "missing timestamp", proof: { whatsappReconciliationState: "VERIFIED", whatsappMembershipProofSource: "hermes_group_presence" }, canApprove: true },
  { name: "missing source", proof: { whatsappReconciliationState: "VERIFIED", whatsappMembershipProofAt: 1_000 }, canApprove: true },
  { name: "stale proof", proof: { whatsappReconciliationState: "VERIFIED", whatsappMembershipProofAt: proofNow - 86_400_001, whatsappMembershipProofSource: "hermes_group_presence", whatsappMembershipProofGroupId: "120363404273588697@g.us" }, canApprove: true },
  { name: "wrong group", proof: { whatsappReconciliationState: "VERIFIED", whatsappMembershipProofAt: proofNow, whatsappMembershipProofSource: "hermes_group_presence", whatsappMembershipProofGroupId: "120363404273588698@g.us" }, canApprove: true },
  { name: "eligibility not attested", proof: { whatsappReconciliationState: "VERIFIED", whatsappMembershipProofAt: proofNow, whatsappMembershipProofSource: "hermes_group_presence", whatsappMembershipProofGroupId: "120363404273588697@g.us", maritalStatus: undefined, eligibilityAttestedAt: undefined }, canApprove: false, expectedError: "Eligibility member belum dikonfirmasi melalui formulir." },
  { name: "canonical proof", proof: { whatsappReconciliationState: "VERIFIED", whatsappMembershipProofAt: proofNow, whatsappMembershipProofSource: "hermes_group_presence", whatsappMembershipProofGroupId: "120363404273588697@g.us", maritalStatus: "married", eligibilityAttestedAt: 1_000 }, canApprove: true },
] as const;

for (const status of ["pending_review", "needs_review"] as const) {
  describe(`${status} approval projection`, () => {
    it.each(cases)("matches backend admission with $name without changing classification", async ({ proof, canApprove, expectedError }) => {
      const t = convexTest(schema, convexModules);
      const adminToken = "review-admission-admin";
      const profileId = await t.run(async ctx => {
        await createTestAdmin(ctx, adminToken, ["member_review"], { label: "Review Admin" });
        return ctx.db.insert("profiles", {
          clerkUserId: "review-admission-member", displayName: "Review Member", whatsappName: "081234567890",
          ingameNickname: "review member", mobileLegendId: "123456789", mainRole: "Mid", currentRank: "Mythic",
          province: "DKI Jakarta", cityOrRegency: "Jakarta Selatan", reasonToJoin: "Mabar", cultureConsent: true,
          memberStatus: status, participationStatus: "active", allowNotifications: true, calendarConnected: false,
          maritalStatus: "married", eligibilityAttestedAt: 1_000,
          registrationMode: "solo", submittedAt: 1_000, createdAt: 1_000, updatedAt: 1_000, ...proof,
        });
      });
      const before = await t.run(ctx => ctx.db.get(profileId));
      const page = await t.query(api.profiles.listMemberVerificationProfiles, { adminToken, section: status === "pending_review" ? "pending" : "needs" });
      expect(page.rows).toHaveLength(1);
      expect(page.rows[0]).toMatchObject({ profileId, bucket: status, approvable: true, canApprove });
      const counts = await t.query(api.profiles.getMemberVerificationCounts, { adminToken });
      expect(status === "pending_review" ? counts.pendingReview : counts.needsReview).toBe(1);
      // The compatibility/diagnostics response projects the same admission.
      const dashboard = await t.query(api.profiles.listMemberVerificationProfiles, { adminToken });
      expect(status === "pending_review" ? dashboard.pendingReview[0] : dashboard.needsReview[0]).toMatchObject({ approvable: true, canApprove });
      if (!canApprove) {
        expect(page.rows[0].nextAction.toLowerCase()).toContain(expectedError ? "eligibility" : "whatsapp");
        await expect(t.mutation(api.profiles.manualApproveMemberVerificationProfile, { adminToken, profileId, expectedUpdatedAt: 1_000, reason: "Reviewed eligible member", confirmed: true })).rejects.toThrow(expectedError ?? "Keanggotaan WhatsApp belum dibuktikan Hermes.");
        await expect(t.run(ctx => ctx.db.get(profileId))).resolves.toEqual(before);
        await expect(t.run(ctx => ctx.db.query("profileVerificationAuditLogs").collect())).resolves.toEqual([]);
      } else {
        await t.mutation(api.profiles.manualApproveMemberVerificationProfile, { adminToken, profileId, expectedUpdatedAt: 1_000, reason: "Reviewed eligible member", confirmed: true });
        await expect(t.run(ctx => ctx.db.get(profileId))).resolves.toMatchObject({ memberStatus: "verified_member", approvedBy: "Review Admin", approvalSourceType: "MANUAL_ADMIN_APPROVAL", ...proof });
        const audits = await t.run(ctx => ctx.db.query("profileVerificationAuditLogs").collect());
        expect(audits).toHaveLength(1);
        expect(audits[0]).toMatchObject({ approvalSourceType: "MANUAL_ADMIN_APPROVAL", reason: "Reviewed eligible member", actorLabel: "Review Admin" });
        expect(audits[0].actorAdminId).toBeTruthy();
        await expect(t.mutation(api.profiles.manualApproveMemberVerificationProfile, { adminToken, profileId, expectedUpdatedAt: 1_000, reason: "Reviewed eligible member", confirmed: true })).rejects.toThrow();
        expect(await t.run(ctx => ctx.db.query("profileVerificationAuditLogs").collect())).toHaveLength(1);
        const verified = await t.query(api.profiles.listMemberVerificationProfiles, { adminToken, section: "verified" });
        expect(verified.rows[0].profileId).toBe(profileId);
        const afterCounts = await t.query(api.profiles.getMemberVerificationCounts, { adminToken });
        expect(afterCounts.verified).toBe(1);
        const approved = await t.run(ctx => ctx.db.get(profileId));
        expect(canAccessMemberFeature(approved)).toBe(true);
        const absence = await t.mutation(internal.hermesOnboarding._syncNeedsReview, { phoneNormalized: "6281234567890", groupId: "120363404273588697@g.us", idempotencyKey: "manual-absence-check" });
        expect(absence).toMatchObject({ ok: true, profileId, memberStatus: "verified_member" });
        expect((await t.run(ctx => ctx.db.get(profileId)))?.memberStatus).toBe("verified_member");
      }
    });
  });
}

describe("manual approval guard transitions", () => {
  it.each([
    { cultureConsent: false }, { maritalStatus: "never_married" }, { eligibilityAttestedAt: undefined },
    { memberStatus: "banned" }, { memberStatus: "rejected" }, { moderationStatus: "blocked" },
    { moderationStatus: "security_review" }, { membershipDeactivatedAt: 1000 }, { memberStatus: undefined },
  ])("rejects unsafe profile %j without writes", async overrides => {
    const t = createTest();
    await t.run(ctx => createTestAdmin(ctx, "manual-guard-admin", ["member_review"]));
    const profileId = await seedProfile(t, overrides);
    const before = await t.run(ctx => ctx.db.get(profileId));
    await expect(t.mutation(api.profiles.manualApproveMemberVerificationProfile, { adminToken: "manual-guard-admin", profileId, expectedUpdatedAt: before!.updatedAt, reason: "Reviewed", confirmed: true })).rejects.toThrow();
    expect(await t.run(ctx => ctx.db.get(profileId))).toEqual(before);
    expect(await t.run(ctx => ctx.db.query("profileVerificationAuditLogs").collect())).toEqual([]);
  });
  it.each(["invalid", "wrong-capability", "missing-reason", "unconfirmed", "stale-review"])("rejects %s", async scenario => {
    const t = createTest();
    await t.run(ctx => createTestAdmin(ctx, "manual-guard-admin", scenario === "wrong-capability" ? ["analytics"] : ["member_review"]));
    const profileId = await seedProfile(t);
    const before = await t.run(ctx => ctx.db.get(profileId));
    await expect(t.mutation(api.profiles.manualApproveMemberVerificationProfile, {
      adminToken: scenario === "invalid" ? "invalid" : "manual-guard-admin", profileId,
      expectedUpdatedAt: scenario === "stale-review" ? 0 : before!.updatedAt,
      reason: scenario === "missing-reason" ? " " : "Reviewed", confirmed: (scenario !== "unconfirmed") as true,
    })).rejects.toThrow();
    expect(await t.run(ctx => ctx.db.get(profileId))).toEqual(before);
    expect(await t.run(ctx => ctx.db.query("profileVerificationAuditLogs").collect())).toEqual([]);
  });
});
