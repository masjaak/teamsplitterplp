import { describe, expect, it } from "vitest";
import {
  DISCOVERY_SOURCE_OPTIONS,
  getCommunityFitFlags,
  isEligibleMaritalStatus,
  MARITAL_STATUS_OPTIONS,
} from "./onboarding-eligibility";

describe("onboarding eligibility", () => {
  it("keeps married, divorced, and widowed applicants eligible", () => {
    expect(isEligibleMaritalStatus("married")).toBe(true);
    expect(isEligibleMaritalStatus("divorced")).toBe(true);
    expect(isEligibleMaritalStatus("widowed")).toBe(true);
    expect(isEligibleMaritalStatus("never_married")).toBe(false);
    expect(isEligibleMaritalStatus(undefined)).toBe(false);
  });

  it("exposes respectful status and existing discovery choices", () => {
    expect(MARITAL_STATUS_OPTIONS.map((option) => option.label)).toEqual([
      "Menikah",
      "Duda karena perceraian",
      "Duda karena pasangan meninggal",
      "Belum menikah",
    ]);
    expect(DISCOVERY_SOURCE_OPTIONS.map((option) => option.value)).toEqual([
      "instagram",
      "threads",
      "tiktok",
      "youtube",
      "friend",
      "whatsapp",
      "event_tournament",
      "other",
    ]);
  });

  it("flags low-signal join reasons without rejecting them", () => {
    expect(getCommunityFitFlags("mau ikut")).toEqual(["low_signal_join_reason"]);
    expect(getCommunityFitFlags("a".repeat(30))).toEqual([]);
  });
});
