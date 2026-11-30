import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const src = readFileSync(resolve(__dirname, "MemberVerificationAdminSection.tsx"), "utf-8");
const rowsSrc = readFileSync(resolve(__dirname, "useMemberVerificationRows.ts"), "utf-8");
const actionsSrc = readFileSync(resolve(__dirname, "useMemberVerificationActions.ts"), "utf-8");
const cardsSrc = readFileSync(resolve(__dirname, "VerificationProfileCards.tsx"), "utf-8");
const queryStatesSrc = readFileSync(resolve(__dirname, "VerificationQueryStates.tsx"), "utf-8");
const rolloutSrc = readFileSync(resolve(__dirname, "VerificationRolloutPanel.tsx"), "utf-8");
const featureSrc = [src, rowsSrc, actionsSrc, cardsSrc, queryStatesSrc, rolloutSrc].join("\n");
const stateSrc = readFileSync(resolve(__dirname, "memberVerificationState.ts"), "utf-8");
const inviteSrc = readFileSync(resolve(__dirname, "CommunityInviteNeedsReviewTools.tsx"), "utf-8");

describe("MemberVerificationAdminSection", () => {
  it("loads the complete Needs Review result for bulk invitation selection", () => {
    expect(rowsSrc).toContain('section === "needs" ? 2_000 : 25');
  });

  it("keeps Select All server-owned and preserves the active search filter", () => {
    expect(src).toContain("search={debouncedSearch}");
    expect(inviteSrc).toContain("previewNeedsReviewSelection");
    expect(inviteSrc).toContain('recipientMode: selectionMode === "all"');
    expect(inviteSrc).toContain("selectionFilter");
    expect(inviteSrc).not.toContain("Pilih semua calon member yang terlihat");
  });

  it("renders the server-projected MLBB ID without a client-side mask", () => {
    expect(cardsSrc).toContain("row.mlbbIdMasked");
    expect(cardsSrc).toContain('label="Server ID"');
    expect(featureSrc).not.toContain("maskMlbbId");
  });

  it("uses the canonical WhatsApp group number label", () => {
    expect(cardsSrc).toContain('label="Nomor WhatsApp Grup"');
  });

  it("does not render a separate Needs Completion tab or stat card", () => {
    expect(featureSrc).not.toContain('id: "completion"');
    expect(featureSrc).not.toContain('label: "Needs Completion"');
    expect(featureSrc).not.toContain('<Stat label="Needs Completion"');
    expect(src).toContain('label: "Needs Update"');
  });

  it("keeps searches in the selected bucket and describes the supported identity fields", () => {
    expect(featureSrc).not.toContain("firstSectionWithResults");
    expect(src).toContain("Cari nama, nickname, ID MLBB, Discord, atau WhatsApp...");
  });

  it("keeps global count cards and visible search lifecycle states without scoped anyApi", () => {
    expect(rowsSrc).toContain("resolveMemberVerificationLifecycle");
    expect(queryStatesSrc).toContain("Tidak ada member yang cocok dengan “{keyword}” di kategori ini.");
    expect(queryStatesSrc).toContain("Pencarian member gagal dimuat. Coba lagi atau hapus pencarian.");
    expect(src).toContain('<Stat label="Verified" value={globalCounts.verified}');
    expect(featureSrc).not.toContain("anyApi");
  });

  it("never treats independent count/row cardinality as a fatal condition", () => {
    expect(featureSrc).not.toMatch(/getSectionCount|bucketCount|selectedBucketCount/);
    expect(stateSrc).not.toMatch(/bucketCount|selectedBucketCount/);
    expect(stateSrc).toContain('"rows_ready"');
    expect(stateSrc).toContain('"rows_empty"');
  });

  it("preserves successful action feedback and finally cleanup", () => {
    expect(actionsSrc).toContain("Member dipindah ke needs review.");
    expect(actionsSrc).toMatch(/finally \{\s*setBusyId\(null\);\s*\}/);
  });

  it("renders the legacy production dashboard when the paginated response is unavailable", () => {
    expect(rowsSrc).toContain("if (!pageResult) return normalizeVerificationDashboard(queryResult);");
  });

  it("matches the deployed production validator and keeps query errors local", () => {
    expect(rowsSrc).toContain('import { useConvex, useQuery_experimental } from "convex/react";');
    expect(featureSrc).not.toContain("requestKey");
    expect(rowsSrc).toContain('profilesQuery.status === "error"');
    expect(rowsSrc).toContain('countsQuery.status === "error"');
  });

  it("retries only the failed query without losing the selected bucket or keyword", () => {
    expect(rowsSrc).toContain("async function retryRows()");
    expect(src).toContain('section === "diagnostics"');
    expect(rowsSrc).toContain("search: debouncedSearch || undefined");
    expect(rowsSrc).toContain("setExtraRows([])");
    expect(rowsSrc).toContain("setNextCursor(");
    expect(featureSrc).not.toContain("window.location.reload");
  });

  it("does not render fake count cards while the dedicated counts query is unavailable", () => {
    expect(src).toContain("{globalCounts ? (");
    expect(src).toContain("Memuat ringkasan verifikasi...");
    expect(queryStatesSrc).toContain("Ringkasan verifikasi gagal dimuat.");
  });

  it("shows load-more only for an explicit matching continuation with rendered rows", () => {
    expect(rowsSrc).toContain("pageResult.hasMore");
    expect(src).toContain("activeRows.length > 0");
    expect(rowsSrc).toContain("mergeMemberVerificationRows");
    expect(featureSrc).not.toContain('searchState !== "no_results"');
    expect(src).toContain('lifecycle.rows === "rows_ready" || lifecycle.rows === "search_results"');
  });

  it("discards stale pages and never silently returns a blank section", () => {
    expect(rowsSrc).toContain("currentQueryKeyRef.current !== requestQueryKey");
    expect(src).toContain("rowsAreRenderable");
    // V01.1 page root (was soft-card): the section always renders its frame.
    expect(src).toContain('return (\n    <section className="space-y-6');
  });
});
