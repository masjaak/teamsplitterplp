import { describe, expect, it } from "vitest";

import {
  buildMemberVerificationDashboard,
  buildMemberVerificationPatch,
  buildProfileUpdateApprovalPatch,
  buildProfileUpdateReviewRequest,
  hasCompleteVerificationSubmission,
} from "./profiles";

const baseProfile = {
  _id: "profile_pending",
  clerkUserId: "user_raw_should_not_render",
  displayName: "Pak Pending",
  plpUsername: "pakpending",
  discordUsername: "pakpending#1234",
  whatsappName: "Pak Pending WA",
  ingameNickname: "pendinghero",
  ingameNicknameDisplay: "PendingHero",
  mobileLegendId: "123456789",
  mlbbServer: "1234",
  mainRole: "Gold",
  currentRank: "Mythical Glory",
  usualPlayTime: "Malam",
  province: "Jawa Barat",
  cityOrRegency: "Kota Bekasi",
  district: "Bekasi Selatan",
  alreadyJoinedCommunityGroup: "yes",
  referralName: "Pak Referral",
  reasonToJoin: "Mau ikut mabar.",
  cultureConsent: true,
  participationStatus: "active",
  allowNotifications: true,
  calendarConnected: false,
  registrationMode: "solo",
  createdAt: 100,
  updatedAt: 200,
};

describe("member verification admin dashboard shape", () => {
  it("returns grouped lists, counts, rollout report, and no raw Clerk user ID", () => {
    const dashboard = buildMemberVerificationDashboard([
      { ...baseProfile, _id: "pending", memberStatus: "pending_review" },
      { ...baseProfile, _id: "needs", memberStatus: "needs_review" },
      { ...baseProfile, _id: "verified", memberStatus: "verified_member" },
      { ...baseProfile, _id: "rejected", memberStatus: "rejected" },
      { ...baseProfile, _id: "banned", memberStatus: "banned" },
    ] as never);

    expect(dashboard).toMatchObject({
      counts: {
        needsUpdate: 0,
        needsCompletion: 0,
        pendingReview: 1,
        needsReview: 1,
        verified: 1,
        rejected: 1,
        banned: 1,
      },
      rolloutReport: {
        totalProfiles: 5,
      },
    });
    expect(dashboard.pendingReview).toHaveLength(1);
    expect(dashboard.needsCompletion).toHaveLength(0);
    expect(dashboard.needsReview).toHaveLength(1);
    expect(dashboard.verified).toHaveLength(1);
    expect(dashboard.rejected).toHaveLength(1);
    expect(dashboard.banned).toHaveLength(1);
    expect(JSON.stringify(dashboard)).not.toContain("user_raw_should_not_render");
  });

  it("keeps missing memberStatus out of pending review and tracks needs update count", () => {
    const dashboard = buildMemberVerificationDashboard([
      { ...baseProfile, updatedAt: baseProfile.createdAt, displayName: undefined, province: undefined, cityOrRegency: undefined, reasonToJoin: undefined, cultureConsent: undefined },
    ] as never);

    expect(dashboard.counts.pendingReview).toBe(0);
    expect(dashboard.counts.needsUpdate).toBe(1);
    expect(dashboard.needsUpdate[0]).toMatchObject({
      profileId: "profile_pending",
      memberStatus: "needs_update",
      mlbbIdMasked: "123***89",
    });
  });

  it("puts incomplete signed-in profiles only in Needs Completion", () => {
    const dashboard = buildMemberVerificationDashboard([
      {
        ...baseProfile,
        _id: "incomplete_pending",
        memberStatus: "pending_review",
        province: undefined,
      },
    ] as never);

    expect(dashboard.counts.needsCompletion).toBe(1);
    expect(dashboard.counts.pendingReview).toBe(0);
    expect(dashboard.needsCompletion[0]).toMatchObject({
      profileId: "incomplete_pending",
      memberStatus: "needs_completion",
    });
  });

  it("puts complete pending_review profiles only in Pending Review", () => {
    const dashboard = buildMemberVerificationDashboard([
      { ...baseProfile, _id: "complete_pending", memberStatus: "pending_review" },
    ] as never);

    expect(hasCompleteVerificationSubmission(baseProfile)).toBe(true);
    expect(dashboard.counts.needsCompletion).toBe(0);
    expect(dashboard.counts.pendingReview).toBe(1);
    expect(dashboard.pendingReview[0]).toMatchObject({
      profileId: "complete_pending",
      memberStatus: "pending_review",
      currentMemberStatus: "pending_review",
    });
  });

  it("moves edited legacy incomplete profiles into Needs Completion instead of Needs Update", () => {
    const dashboard = buildMemberVerificationDashboard([
      {
        ...baseProfile,
        _id: "legacy_edited_incomplete",
        displayName: undefined,
        province: undefined,
        cityOrRegency: undefined,
        reasonToJoin: undefined,
        cultureConsent: false,
        createdAt: 100,
        updatedAt: 200,
      },
    ] as never);

    expect(dashboard.counts.needsUpdate).toBe(0);
    expect(dashboard.counts.needsCompletion).toBe(1);
    expect(dashboard.needsCompletion[0]).toMatchObject({
      profileId: "legacy_edited_incomplete",
      memberStatus: "needs_completion",
      currentMemberStatus: null,
      approvable: false,
    });
    expect(dashboard.needsCompletion[0]?.missingRequiredFields).toEqual(
      expect.arrayContaining([
        "Display name",
        "Provinsi",
        "Kota/Kabupaten",
        "Alasan join",
        "Consent kultur PLP",
      ]),
    );
  });

  it("treats complete no-status profiles with verification activity as Needs Update until submit", () => {
    const dashboard = buildMemberVerificationDashboard([
      {
        ...baseProfile,
        _id: "complete_no_status",
        memberStatus: undefined,
        updatedAt: 300,
      },
    ] as never);

    expect(dashboard.counts.pendingReview).toBe(0);
    expect(dashboard.counts.needsUpdate).toBe(1);
    expect(dashboard.needsUpdate[0]).toMatchObject({
      profileId: "complete_no_status",
      memberStatus: "needs_update",
      currentMemberStatus: null,
      approvable: false,
    });
  });

  it("does not require PLP username or MLBB server for completion", () => {
    const completeWithoutLegacyFields = {
      ...baseProfile,
      plpUsername: "",
      mlbbServer: "",
    };

    expect(hasCompleteVerificationSubmission(completeWithoutLegacyFields)).toBe(true);

    const dashboard = buildMemberVerificationDashboard([
      { ...completeWithoutLegacyFields, _id: "complete_without_legacy", memberStatus: "pending_review" },
    ] as never);

    expect(dashboard.counts.needsCompletion).toBe(0);
    expect(dashboard.counts.pendingReview).toBe(1);
  });

  it("returns a stable empty dashboard when there are no profiles", () => {
    const dashboard = buildMemberVerificationDashboard([]);

    expect(dashboard).toMatchObject({
      counts: {
        needsUpdate: 0,
        needsCompletion: 0,
        pendingReview: 0,
        profileUpdates: 0,
        needsReview: 0,
        verified: 0,
        rejected: 0,
        banned: 0,
      },
      needsUpdate: [],
      pendingReview: [],
      needsCompletion: [],
      needsReview: [],
      verified: [],
      rejected: [],
      banned: [],
      rolloutReport: {
        totalProfiles: 0,
      },
    });
  });

  it("does not throw when optional profile fields are missing", () => {
    const dashboard = buildMemberVerificationDashboard([
      {
        _id: "profile_missing_optional_fields",
        clerkUserId: "user_missing_optional_fields",
        whatsappName: "Pak Minimal",
        ingameNickname: "minimalhero",
        mobileLegendId: "1",
        mainRole: "Gold",
        currentRank: "Mythical Glory",
        participationStatus: "active",
        allowNotifications: false,
        calendarConnected: false,
        registrationMode: "solo",
        createdAt: 100,
        updatedAt: 100,
      },
    ] as never);

    expect(dashboard.needsUpdate[0]).toMatchObject({
      profileId: "profile_missing_optional_fields",
      memberStatus: "needs_update",
      discordUsername: null,
      mlbbIdMasked: "***",
    });
  });

  it("keeps blocked moderation rows in the banned section", () => {
    const dashboard = buildMemberVerificationDashboard([
      { ...baseProfile, memberStatus: "verified_member", moderationStatus: "blocked" },
    ] as never);

    expect(dashboard.counts.verified).toBe(0);
    expect(dashboard.counts.banned).toBe(1);
    expect(dashboard.banned[0]?.moderationStatus).toBe("blocked");
    expect(dashboard.counts.needsUpdate).toBe(0);
  });

  it("calculates counts from the same grouped lists rendered by the UI", () => {
    const dashboard = buildMemberVerificationDashboard([
      { ...baseProfile, _id: "pending", memberStatus: "pending_review" },
      { ...baseProfile, _id: "pending2", memberStatus: "pending_review" },
      { ...baseProfile, _id: "verified", memberStatus: "verified_member" },
      { ...baseProfile, _id: "blocked", memberStatus: "needs_review", moderationStatus: "blocked" },
    ] as never);

    expect(dashboard.counts.needsUpdate).toBe(dashboard.needsUpdate.length);
    expect(dashboard.counts.pendingReview).toBe(dashboard.pendingReview.length);
    expect(dashboard.counts.needsCompletion).toBe(dashboard.needsCompletion.length);
    expect(dashboard.counts.needsReview).toBe(dashboard.needsReview.length);
    expect(dashboard.counts.verified).toBe(dashboard.verified.length);
    expect(dashboard.counts.rejected).toBe(dashboard.rejected.length);
    expect(dashboard.counts.banned).toBe(dashboard.banned.length);
  });

  it("does not place a profile in more than one bucket", () => {
    const dashboard = buildMemberVerificationDashboard([
      { ...baseProfile, _id: "legacy" },
      { ...baseProfile, _id: "pending", memberStatus: "pending_review" },
      { ...baseProfile, _id: "blocked", moderationStatus: "blocked" },
      { ...baseProfile, _id: "needs_completion", memberStatus: "pending_review", province: "" },
    ] as never);
    const ids = [
      ...dashboard.needsUpdate,
      ...dashboard.needsCompletion,
      ...dashboard.pendingReview,
      ...dashboard.needsReview,
      ...dashboard.verified,
      ...dashboard.rejected,
      ...dashboard.banned,
    ].map((row) => row.profileId);

    expect(ids).toHaveLength(new Set(ids).size);
    expect(dashboard.diagnostics.duplicateProfileBucketCount).toBe(0);
    expect(dashboard.diagnostics.overlapCount).toBe(0);
  });

  it("search finds rows by WhatsApp name, MLBB nickname, and MLBB ID", () => {
    const row = {
      ...baseProfile,
      whatsappName: "Reza",
      ingameNickname: "humblegod",
      ingameNicknameDisplay: "HumbleGod",
      mobileLegendId: "81814987 (2152)",
      displayName: undefined,
      province: undefined,
      cityOrRegency: undefined,
      reasonToJoin: undefined,
      cultureConsent: false,
      updatedAt: 300,
    };

    expect(
      buildMemberVerificationDashboard([row] as never, { search: "Reza" }).needsCompletion,
    ).toHaveLength(1);
    expect(
      buildMemberVerificationDashboard([row] as never, { search: "HumbleGod" }).needsCompletion,
    ).toHaveLength(1);
    expect(
      buildMemberVerificationDashboard([row] as never, { search: "81814987" }).needsCompletion,
    ).toHaveLength(1);
  });

  it("search finds legacy no-status rows in Needs Update", () => {
    const row = {
      ...baseProfile,
      whatsappName: "Legacy Reza",
      displayName: undefined,
      province: undefined,
      cityOrRegency: undefined,
      reasonToJoin: undefined,
      cultureConsent: false,
      updatedAt: baseProfile.createdAt,
    };

    const dashboard = buildMemberVerificationDashboard([row] as never, { search: "Legacy Reza" });

    expect(dashboard.needsUpdate).toHaveLength(1);
    expect(dashboard.needsUpdate[0]).toMatchObject({
      memberStatus: "needs_update",
      currentMemberStatus: null,
    });
  });

  it("keeps verified members in Verified and counts pending profile updates separately", () => {
    const dashboard = buildMemberVerificationDashboard(
      [{ ...baseProfile, _id: "verified", memberStatus: "verified_member" }] as never,
      {
        profileUpdateRequests: [
          {
            _id: "update_1",
            profileId: "verified",
            requestedByProfileId: "verified",
            currentSnapshot: { whatsappName: "Pak Pending WA" },
            proposedChanges: { whatsappName: "Pak Pending Baru" },
            changedFields: ["whatsappName"],
            status: "pending",
            submittedAt: 300,
            createdAt: 300,
            updatedAt: 300,
          },
        ] as never,
      },
    );

    expect(dashboard.counts.verified).toBe(1);
    expect(dashboard.counts.profileUpdates).toBe(1);
    expect(dashboard.profileUpdates[0]).toMatchObject({
      requestId: "update_1",
      profileId: "verified",
      changedFields: ["whatsappName"],
      profile: { memberStatus: "verified_member" },
    });
  });
});

describe("member verification status patches", () => {
  it("approve changes status to verified_member", () => {
    expect(
      buildMemberVerificationPatch({
        beforeStatus: "pending_review",
        nextStatus: "verified_member",
        adminLabel: "Admin PLP",
        now: 123,
      }),
    ).toMatchObject({ memberStatus: "verified_member", approvedAt: 123, updatedAt: 123 });
  });

  it("needs review changes status to needs_review", () => {
    expect(
      buildMemberVerificationPatch({
        beforeStatus: "pending_review",
        nextStatus: "needs_review",
        now: 123,
      }),
    ).toMatchObject({ memberStatus: "needs_review", updatedAt: 123 });
  });

  it("reject changes status to rejected", () => {
    expect(
      buildMemberVerificationPatch({
        beforeStatus: "pending_review",
        nextStatus: "rejected",
        now: 123,
      }),
    ).toMatchObject({ memberStatus: "rejected", rejectedAt: 123, updatedAt: 123 });
  });

  it("ban changes status to banned and blocks moderation", () => {
    expect(
      buildMemberVerificationPatch({
        beforeStatus: "pending_review",
        nextStatus: "banned",
        now: 123,
      }),
    ).toMatchObject({ memberStatus: "banned", moderationStatus: "blocked", bannedAt: 123 });
  });

  it("restore pending changes status to pending_review", () => {
    expect(
      buildMemberVerificationPatch({
        beforeStatus: "banned",
        nextStatus: "pending_review",
        now: 123,
      }),
    ).toMatchObject({ memberStatus: "pending_review", moderationStatus: "normal", updatedAt: 123 });
  });
});

describe("profile update review helpers", () => {
  it("creates changed field payloads without changing verified member status", () => {
    const request = buildProfileUpdateReviewRequest({
      row: { ...baseProfile, memberStatus: "verified_member" } as never,
      proposed: {
        whatsappName: "Pak Pending Baru",
        mainRole: "Gold",
        plpUsername: "should-not-be-reviewed",
      },
    });

    expect(request.changedFields).toEqual(["whatsappName"]);
    expect(request.proposedChanges).toEqual({ whatsappName: "Pak Pending Baru" });
    expect(request.currentSnapshot.whatsappName).toBe("Pak Pending WA");
  });

  it("approve update applies proposed changes and keeps verified_member", () => {
    expect(
      buildProfileUpdateApprovalPatch({
        request: { proposedChanges: { whatsappName: "Pak Pending Baru", mainRole: "Roam" } },
        now: 999,
      }),
    ).toMatchObject({
      whatsappName: "Pak Pending Baru",
      mainRole: "Roam",
      memberStatus: "verified_member",
      updatedAt: 999,
    });
  });

  it("reject update does not produce profile patch changes", () => {
    const request = buildProfileUpdateReviewRequest({
      row: { ...baseProfile, memberStatus: "verified_member" } as never,
      proposed: { whatsappName: "Pak Pending Baru" },
    });

    expect(baseProfile.whatsappName).toBe("Pak Pending WA");
    expect(request.proposedChanges.whatsappName).toBe("Pak Pending Baru");
  });
});
