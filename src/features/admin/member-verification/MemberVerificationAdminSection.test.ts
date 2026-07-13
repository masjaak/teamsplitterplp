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
    expect(src).toContain('<Stat label="Verified" value={globalCounts.verified}');
    expect(src).not.toContain("anyApi");
  });

  it("renders the legacy production dashboard when the paginated response is unavailable", () => {
    expect(src).toContain("if (!pageResult) return normalizeVerificationDashboard(queryResult);");
  });

  it("matches the deployed production validator and keeps query errors local", () => {
    expect(src).toContain('import { useConvex, useQuery_experimental } from "convex/react";');
    expect(src).not.toContain("requestKey");
    expect(src).toContain('profilesQuery.status === "error"');
    expect(src).toContain('countsQuery.status === "error"');
  });

  it("retries only the failed query without losing the selected bucket or keyword", () => {
    expect(src).toContain("async function retryRows()");
    expect(src).toContain('section === "diagnostics"');
    expect(src).toContain("search: debouncedSearch || undefined");
    expect(src).toContain("setExtraRows([])");
    expect(src).toContain("setNextCursor(");
    expect(src).not.toContain("window.location.reload");
  });

  it("does not render fake count cards while the dedicated counts query is unavailable", () => {
    expect(src).toContain("{globalCounts ? (");
    expect(src).toContain("Memuat ringkasan verifikasi...");
    expect(src).toContain("Ringkasan verifikasi gagal dimuat.");
  });
});
