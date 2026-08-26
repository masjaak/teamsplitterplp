import { describe, expect, it } from "vitest";
import {
  getMissingOnboardingConsentMessages,
  hasRequiredOnboardingConsents,
} from "./onboarding-consent";

describe("required onboarding consents", () => {
  it.each([
    [false, false, false],
    [true, false, false],
    [false, true, false],
    [true, true, true],
  ])("allows submit only when both consents are checked", (community, notifications, expected) => {
    expect(hasRequiredOnboardingConsents(community, notifications)).toBe(expected);
  });

  it("returns specific local validation messages", () => {
    expect(getMissingOnboardingConsentMessages(false, false)).toEqual([
      "Centang persetujuan kultur PLP terlebih dahulu.",
      "Centang persetujuan notifikasi terlebih dahulu.",
    ]);
    expect(getMissingOnboardingConsentMessages(true, false)).toEqual([
      "Centang persetujuan notifikasi terlebih dahulu.",
    ]);
  });
});
