import { describe, expect, it } from "vitest";

import {
  canAccessMemberFeature,
  getCanonicalMemberStatus,
  getEffectiveAccessTier,
  getMissingMemberVerificationFields,
  isLegacyVerifiedProfile,
  needsDomisili,
} from "./member-status";

const legacyActiveProfile = {
  clerkUserId: "user_123",
  whatsappName: "Reza Pahlevi",
  ingameNickname: "daddymisswar",
  mobileLegendId: "28844695",
  mainRole: "Gold",
  currentRank: "Mythical Glory",
  participationStatus: "active",
};

describe("member status gating", () => {
  it("maps canonical member status to one effective access tier", () => {
    expect(getEffectiveAccessTier(null)).toBe("anonymous");
    expect(getEffectiveAccessTier({ memberStatus: "pending_review" })).toBe("pending_review");
    expect(getEffectiveAccessTier({ memberStatus: "needs_review" })).toBe("pending_review");
    expect(getEffectiveAccessTier({ memberStatus: "verified_member" })).toBe("verified_member");
    expect(getEffectiveAccessTier({ memberStatus: "rejected" })).toBe("blocked");
    expect(getEffectiveAccessTier({ memberStatus: "banned" })).toBe("blocked");
    expect(getEffectiveAccessTier({ memberStatus: "verified_member", moderationStatus: "blocked" })).toBe(
      "blocked",
    );
  });

  it("allows only verified_member into member features", () => {
    expect(canAccessMemberFeature({ memberStatus: "verified_member" })).toBe(true);
    expect(canAccessMemberFeature({ memberStatus: "verified_member", moderationStatus: "blocked" }))
      .toBe(false);
    expect(canAccessMemberFeature({ memberStatus: "pending_review" })).toBe(false);
    expect(canAccessMemberFeature({ memberStatus: "needs_review" })).toBe(false);
    expect(canAccessMemberFeature({ memberStatus: "rejected" })).toBe(false);
    expect(canAccessMemberFeature({ memberStatus: "banned" })).toBe(false);
  });

  it("treats trusted active legacy profiles without memberStatus as needs_update", () => {
    expect(getCanonicalMemberStatus(legacyActiveProfile)).toBe("needs_update");
    expect(isLegacyVerifiedProfile(legacyActiveProfile)).toBe(true);
    expect(canAccessMemberFeature(legacyActiveProfile)).toBe(false);
  });

  it("does not treat blocked or incomplete legacy profiles as verified", () => {
    expect(
      canAccessMemberFeature({ ...legacyActiveProfile, moderationStatus: "blocked" }),
    ).toBe(false);
    expect(canAccessMemberFeature({ ...legacyActiveProfile, mobileLegendId: "" })).toBe(false);
    expect(canAccessMemberFeature({ ...legacyActiveProfile, participationStatus: "paused" })).toBe(
      false,
    );
  });

  it("treats missing untrusted legacy status as needs_update", () => {
    expect(getCanonicalMemberStatus({})).toBe("needs_update");
    expect(canAccessMemberFeature({})).toBe(false);
  });

  it("treats edited but incomplete legacy profiles as needs_update", () => {
    expect(
      getCanonicalMemberStatus({
        ...legacyActiveProfile,
        createdAt: 100,
        updatedAt: 200,
        province: null,
        cityOrRegency: null,
        reasonToJoin: null,
        cultureConsent: null,
      }),
    ).toBe("needs_update");
  });

  it("treats incomplete pending_review profiles as needs_update until the latest form is complete", () => {
    expect(
      getCanonicalMemberStatus({
        ...legacyActiveProfile,
        memberStatus: "pending_review",
        province: null,
        cityOrRegency: null,
      }),
    ).toBe("needs_update");
  });

  it("detects missing domisili without requiring exact address", () => {
    expect(needsDomisili({ province: "Jawa Barat", cityOrRegency: "Kota Bekasi" })).toBe(false);
    expect(needsDomisili({ province: "Jawa Barat" })).toBe(true);
    expect(needsDomisili({ cityOrRegency: "Kota Bekasi" })).toBe(true);
  });

  it("lists missing required verification fields for incomplete profiles", () => {
    expect(
      getMissingMemberVerificationFields({
        whatsappName: "Reza",
        ingameNickname: "humblegod",
        mobileLegendId: "81814987",
        mainRole: "Gold",
        currentRank: "Legend",
      }),
    ).toEqual(
      expect.arrayContaining([
        "Display name",
        "Provinsi",
        "Kota/Kabupaten",
        "Alasan join",
        "Consent kultur PLP",
      ]),
    );
  });

  it("treats null legacy verification fields as incomplete without throwing", () => {
    expect(
      getMissingMemberVerificationFields({
        memberStatus: null,
        displayName: null,
        whatsappName: "Reza",
        ingameNickname: "humblegod",
        mobileLegendId: "81814987",
        mainRole: "Gold",
        currentRank: "Legend",
        province: null,
        cityOrRegency: null,
        reasonToJoin: null,
        cultureConsent: null,
      }),
    ).toEqual(
      expect.arrayContaining([
        "Display name",
        "Provinsi",
        "Kota/Kabupaten",
        "Alasan join",
        "Consent kultur PLP",
      ]),
    );
  });
});
