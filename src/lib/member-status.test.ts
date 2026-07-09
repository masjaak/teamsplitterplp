import { describe, expect, it } from "vitest";

import {
  canAccessMemberFeature,
  getCanonicalMemberStatus,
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
  it("allows only verified_member into member features", () => {
    expect(canAccessMemberFeature({ memberStatus: "verified_member" })).toBe(true);
    expect(canAccessMemberFeature({ memberStatus: "verified_member", moderationStatus: "blocked" }))
      .toBe(false);
    expect(canAccessMemberFeature({ memberStatus: "pending_review" })).toBe(false);
    expect(canAccessMemberFeature({ memberStatus: "needs_review" })).toBe(false);
    expect(canAccessMemberFeature({ memberStatus: "rejected" })).toBe(false);
    expect(canAccessMemberFeature({ memberStatus: "banned" })).toBe(false);
  });

  it("temporarily allows trusted active legacy profiles without memberStatus", () => {
    expect(getCanonicalMemberStatus(legacyActiveProfile)).toBe("pending_review");
    expect(isLegacyVerifiedProfile(legacyActiveProfile)).toBe(true);
    expect(canAccessMemberFeature(legacyActiveProfile)).toBe(true);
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

  it("treats missing untrusted legacy status as pending_review", () => {
    expect(getCanonicalMemberStatus({})).toBe("pending_review");
    expect(canAccessMemberFeature({})).toBe(false);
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
