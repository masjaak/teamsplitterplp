import { describe, expect, it } from "vitest";

import { getExistingUserImpact, isTrustedExistingMemberProfile } from "./profiles";

const legacyActiveProfile = {
  clerkUserId: "user_123",
  whatsappName: "Reza Pahlevi",
  ingameNickname: "daddymisswar",
  mobileLegendId: "28844695",
  mainRole: "Gold",
  currentRank: "Mythical Glory",
  participationStatus: "active",
};

describe("legacy profile verification eligibility", () => {
  it("keeps existing name-based WhatsApp data readable without migration", () => {
    expect(isTrustedExistingMemberProfile(legacyActiveProfile)).toBe(true);
    expect(legacyActiveProfile.whatsappName).toBe("Reza Pahlevi");
  });

  it("does not verify profiles that already have a canonical status", () => {
    expect(
      isTrustedExistingMemberProfile({
        ...legacyActiveProfile,
        memberStatus: "pending_review",
      }),
    ).toBe(false);
  });

  it("does not verify blocked, paused, incomplete, or invalid legacy rows", () => {
    expect(
      isTrustedExistingMemberProfile({
        ...legacyActiveProfile,
        moderationStatus: "blocked",
      }),
    ).toBe(false);
    expect(
      isTrustedExistingMemberProfile({
        ...legacyActiveProfile,
        participationStatus: "paused",
      }),
    ).toBe(false);
    expect(
      isTrustedExistingMemberProfile({
        ...legacyActiveProfile,
        mobileLegendId: "",
      }),
    ).toBe(false);
    expect(
      isTrustedExistingMemberProfile({
        ...legacyActiveProfile,
        mainRole: "Mage",
      }),
    ).toBe(false);
  });

  it("reports safe bulk verify impact and excludes blocked legacy rows", () => {
    const impact = getExistingUserImpact([
      legacyActiveProfile,
      { ...legacyActiveProfile, clerkUserId: "user_blocked", moderationStatus: "blocked" },
      { ...legacyActiveProfile, clerkUserId: "user_incomplete", mobileLegendId: "" },
      {
        ...legacyActiveProfile,
        clerkUserId: "user_verified",
        memberStatus: "verified_member",
      },
      {
        ...legacyActiveProfile,
        clerkUserId: "user_rejected",
        memberStatus: "rejected",
      },
    ] as never);

    expect(impact.totalProfiles).toBe(5);
    expect(impact.profilesWithMemberStatus).toBe(2);
    expect(impact.profilesWithoutMemberStatus).toBe(3);
    expect(impact.eligibleForBulkVerify).toBe(1);
    expect(impact.excludedBlocked).toBe(1);
    expect(impact.excludedIncomplete).toBe(1);
    expect(impact.alreadyVerified).toBe(1);
    expect(impact.alreadyRejectedBannedNeedsReview).toBe(1);
    expect(impact.legacyFallbackActive).toBe(false);
  });
});
