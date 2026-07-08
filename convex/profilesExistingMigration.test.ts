import { describe, expect, it } from "vitest";

import { isTrustedExistingMemberProfile } from "./profiles";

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
  it("allows active legacy profiles with trusted member fields", () => {
    expect(isTrustedExistingMemberProfile(legacyActiveProfile)).toBe(true);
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
});
