import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const panel = readFileSync("src/features/admin/member-verification/JoinClaimsPanel.tsx", "utf8");

describe("Stage 4 approval UI", () => {
  it("separates claim, member, and approval state with explicit accessible approval", () => {
    for (const text of [
      "Siap Disetujui",
      "Member Disetujui",
      "Tidak Dapat Disetujui",
      "Sudah Disetujui Sebelumnya",
      "Join Claim Status",
      "Member Status",
      "Approval Handoff",
      "Setujui sebagai Member PLP",
      "Setujui sebagai Member PLP?",
      "Ya, Setujui Member",
      "mengubah status akun menjadi member yang disetujui",
      "approval tetap membutuhkan tindakan admin ini",
      "min-h-11",
      "aria-live",
    ]) {
      expect(panel).toContain(text);
    }
    expect(panel).not.toContain("bulkApprove");
    expect(panel).not.toContain("window.open");
  });
});
