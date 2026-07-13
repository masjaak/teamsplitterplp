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

  it("keeps searches in the selected bucket and describes the supported identity fields", () => {
    expect(src).not.toContain("firstSectionWithResults");
    expect(src).toContain("Cari nama, nickname, ID MLBB, Discord, atau WhatsApp...");
  });

  it("keeps global count cards and visible search lifecycle states without scoped anyApi", () => {
    expect(src).toContain("resolveMemberVerificationSearchState");
    expect(src).toContain("Tidak ada member yang cocok dengan “{keyword}” di bucket ini.");
    expect(src).toContain("Pencarian member gagal dimuat. Coba lagi atau hapus pencarian.");
    expect(src).toContain("<Stat label=\"Verified\" value={globalCounts.verified}");
    expect(src).not.toContain("anyApi");
  });

  it("renders the legacy production dashboard when the paginated response is unavailable", () => {
    expect(src).toContain("if (!pageResult) return normalizeVerificationDashboard(queryResult);");
  });

  it("uses the stable Convex subscription so list results cannot resolve into a blank state", () => {
    expect(src).toContain('import { useConvex, useQuery } from "convex/react";');
    expect(src).not.toContain("useQuery_experimental");
  });
});
