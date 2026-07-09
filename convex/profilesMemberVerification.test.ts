import { describe, expect, it } from "vitest";

import {
  buildMemberVerificationDashboard,
  buildMemberVerificationPatch,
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
        needsCompletion: 0,
        pendingReview: 1,
        needsReview: 1,
        verified: 1,
        rejected: 1,
        banned: 1,
        legacyWithoutStatus: 0,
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

  it("keeps missing memberStatus out of pending review and tracks legacy count", () => {
    const dashboard = buildMemberVerificationDashboard([{ ...baseProfile }] as never);

    expect(dashboard.counts.pendingReview).toBe(0);
    expect(dashboard.counts.legacyWithoutStatus).toBe(1);
    expect(dashboard.legacy[0]).toMatchObject({
      profileId: "profile_pending",
      memberStatus: "legacy_without_status",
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
    });
  });

  it("returns a stable empty dashboard when there are no profiles", () => {
    const dashboard = buildMemberVerificationDashboard([]);

    expect(dashboard).toMatchObject({
      counts: {
        needsCompletion: 0,
        pendingReview: 0,
        needsReview: 0,
        verified: 0,
        rejected: 0,
        banned: 0,
        legacyWithoutStatus: 0,
      },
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

    expect(dashboard.legacy[0]).toMatchObject({
      profileId: "profile_missing_optional_fields",
      memberStatus: "legacy_without_status",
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
    expect(dashboard.counts.legacyWithoutStatus).toBe(0);
  });

  it("calculates counts from the same grouped lists rendered by the UI", () => {
    const dashboard = buildMemberVerificationDashboard([
      { ...baseProfile, _id: "pending", memberStatus: "pending_review" },
      { ...baseProfile, _id: "pending2", memberStatus: "pending_review" },
      { ...baseProfile, _id: "verified", memberStatus: "verified_member" },
      { ...baseProfile, _id: "blocked", memberStatus: "needs_review", moderationStatus: "blocked" },
    ] as never);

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
      { ...baseProfile, _id: "needs_completion", memberStatus: "pending_review", mlbbServer: "" },
    ] as never);
    const ids = [
      ...dashboard.needsCompletion,
      ...dashboard.pendingReview,
      ...dashboard.needsReview,
      ...dashboard.verified,
      ...dashboard.rejected,
      ...dashboard.banned,
      ...dashboard.legacy,
    ].map((row) => row.profileId);

    expect(ids).toHaveLength(new Set(ids).size);
    expect(dashboard.diagnostics.duplicateProfileBucketCount).toBe(0);
    expect(dashboard.diagnostics.overlapCount).toBe(0);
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
