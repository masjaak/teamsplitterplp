import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const src = readFileSync(resolve(__dirname, "MemberVerificationAdminSection.tsx"), "utf-8");

describe("MemberVerificationAdminSection", () => {
  it("does not render a separate Needs Completion tab or stat card", () => {
    expect(src).not.toContain('id: "completion"');
    expect(src).not.toContain('label: "Needs Completion"');
    expect(src).not.toContain('<Stat label="Needs Completion"');
    expect(src).toContain('label: "Needs Update"');
  });

  it("uses generated Convex API references without manual response contracts", () => {
    expect(src).toContain('import { api } from "../../../../convex/_generated/api";');
    expect(src).not.toContain('import { anyApi } from "convex/server";');
    expect(src).not.toMatch(/anyApi\.profiles\./);
    expect(src).not.toContain("type MutationResult");
    expect(src).not.toContain("type UpdateMutationResult");
    expect(src).not.toMatch(/\bas (?:any|unknown)\b|\bunknown as\b/);

    for (const functionName of [
      "getMemberVerificationCounts",
      "listMemberVerificationProfiles",
      "approveMemberVerificationProfile",
      "markMemberVerificationNeedsReview",
      "rejectMemberVerificationProfile",
      "banMemberVerificationProfile",
      "restoreMemberVerificationPending",
      "approveProfileUpdateRequest",
      "rejectProfileUpdateRequest",
      "bulkVerifyExistingProfiles",
    ]) {
      expect(src).toContain(`api.profiles.${functionName}`);
    }
  });
});
