import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin } from "./test_admin_helpers";

// Manual admission is independent of Hermes proof; automatic admission remains proof-gated.
const proofNow = Date.now();
const cases = [
  { name: "absent proof", proof: {}, canApprove: true },
  { name: "waiting state", proof: { whatsappReconciliationState: "WAITING_WHATSAPP_RECONCILIATION", whatsappMembershipProofAt: 1_000, whatsappMembershipProofSource: "hermes_group_presence" }, canApprove: true },
  { name: "missing timestamp", proof: { whatsappReconciliationState: "VERIFIED", whatsappMembershipProofSource: "hermes_group_presence" }, canApprove: true },
  { name: "missing source", proof: { whatsappReconciliationState: "VERIFIED", whatsappMembershipProofAt: 1_000 }, canApprove: true },
  { name: "stale proof", proof: { whatsappReconciliationState: "VERIFIED", whatsappMembershipProofAt: proofNow - 86_400_001, whatsappMembershipProofSource: "hermes_group_presence" }, canApprove: true },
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
        expect(page.rows[0].nextAction.toLowerCase()).toContain("eligibility");
        await expect(t.mutation(api.profiles.manualApproveMemberVerificationProfile, {
          adminToken, profileId, expectedUpdatedAt: before!.updatedAt, reason: "Reviewed manually.", confirmed: true,
        })).rejects.toThrow(expectedError);
        await expect(t.mutation(api.profiles.approveMemberVerificationProfile, { adminToken, profileId })).rejects.toThrow(expectedError);
        await expect(t.run(ctx => ctx.db.get(profileId))).resolves.toEqual(before);
        await expect(t.run(ctx => ctx.db.query("profileVerificationAuditLogs").collect())).resolves.toEqual([]);
      } else {
        if (before?.whatsappReconciliationState === "VERIFIED"
          && before.whatsappMembershipProofSource === "hermes_group_presence"
          && before.whatsappMembershipProofGroupId === "120363404273588697@g.us"
          && before.whatsappMembershipProofAt === proofNow) {
          await t.mutation(api.profiles.approveMemberVerificationProfile, { adminToken, profileId });
        } else {
          await expect(t.mutation(api.profiles.approveMemberVerificationProfile, { adminToken, profileId }))
            .rejects.toThrow("Keanggotaan WhatsApp belum dibuktikan Hermes.");
          await t.mutation(api.profiles.manualApproveMemberVerificationProfile, {
            adminToken, profileId, expectedUpdatedAt: before!.updatedAt, reason: "Reviewed manually.", confirmed: true,
          });
        }
        await expect(t.run(ctx => ctx.db.get(profileId))).resolves.toMatchObject({ memberStatus: "verified_member", approvedBy: "Review Admin" });
      }
    });
  });
}
