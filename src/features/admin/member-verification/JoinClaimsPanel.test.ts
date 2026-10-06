import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const panelPath = "src/features/admin/member-verification/JoinClaimsPanel.tsx";
const toolsPath = "src/features/admin/member-verification/CommunityInviteNeedsReviewTools.tsx";

describe("admin Join Claims view", () => {
  it("keeps the queue inside Member Verification with bounded, accessible review controls", () => {
    expect(existsSync(panelPath)).toBe(true);
    const source = readFileSync(panelPath, "utf8");
    for (const contract of [
      "listJoinClaims",
      "getJoinClaimSummary",
      "getJoinClaimForAdmin",
      "initialClaimId",
      "confirmJoinClaim",
      "rejectJoinClaim",
      "Pending Review",
      "Konfirmasi Sudah Bergabung",
      "Tolak Klaim",
      "textarea",
      "AlertDialog",
      "min-h-11",
      "aria-live",
    ]) {
      expect(source).toContain(contract);
    }
    expect(source).not.toContain("Approve Member");
    expect(source).not.toContain("window.open");
  });

  it("adds a Join Claims internal view and a separate Needs Review claim chip", () => {
    const source = readFileSync(toolsPath, "utf8");
    expect(source).toContain("Join Claims");
    expect(source).toContain("getNeedsReviewJoinClaimStatuses");
    const recipients = readFileSync("src/features/admin/member-verification/CommunityInviteRecipients.tsx", "utf8");
    expect(recipients).toContain("Bergabung Dikonfirmasi");
    expect(source).not.toContain("verified_member");
  });
});
