import { describe, expect, it } from "vitest";

import { canAccessMemberFeature, getCanonicalMemberStatus, needsDomisili } from "./member-status";

describe("member status gating", () => {
  it("allows only verified_member into member features", () => {
    expect(canAccessMemberFeature({ memberStatus: "verified_member" })).toBe(true);
    expect(canAccessMemberFeature({ memberStatus: "pending_review" })).toBe(false);
    expect(canAccessMemberFeature({ memberStatus: "needs_review" })).toBe(false);
    expect(canAccessMemberFeature({ memberStatus: "rejected" })).toBe(false);
    expect(canAccessMemberFeature({ memberStatus: "banned" })).toBe(false);
  });

  it("treats missing legacy status as pending_review", () => {
    expect(getCanonicalMemberStatus({})).toBe("pending_review");
    expect(canAccessMemberFeature({})).toBe(false);
  });

  it("detects missing domisili without requiring exact address", () => {
    expect(needsDomisili({ province: "Jawa Barat", cityOrRegency: "Kota Bekasi" })).toBe(false);
    expect(needsDomisili({ province: "Jawa Barat" })).toBe(true);
    expect(needsDomisili({ cityOrRegency: "Kota Bekasi" })).toBe(true);
  });
});
