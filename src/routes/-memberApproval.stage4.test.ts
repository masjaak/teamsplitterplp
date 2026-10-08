import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const inbox = readFileSync("src/routes/inbox_.$notificationId.tsx", "utf8");
const profile = readFileSync("src/features/profile/ProfileStatusSections.tsx", "utf8");

describe("Stage 4 member approval UI", () => {
  it("keeps confirmed evidence pending and approved status permanent", () => {
    expect(inbox).toContain(
      "Admin sudah mengonfirmasi keanggotaan grup. Status member masih menunggu persetujuan akhir.",
    );
    expect(inbox).not.toContain("Status member akan diproses pada tahap berikutnya.");
    expect(inbox).toContain("Member Disetujui");
    expect(inbox).toContain("Status member Pak Login Pak sudah disetujui.");
    expect(profile).toContain("Member Disetujui");
    expect(profile).toContain("Status member Pak Login Pak sudah disetujui.");
  });
});
