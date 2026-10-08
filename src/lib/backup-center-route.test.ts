// Phase 11A — regression guards for the admin-only Backup Center.
//
//  1) Route exists + is registered + admin-gated.
//  2) Admin nav links to /admin/backup.
//  3) Every backup export query the route can call is exported in
//     convex/backups.ts, and every backup function is admin-gated
//     (calls requireAdmin) — backup data must never be public.
//  4) Copy says snapshot/export only — never claims two-way sync.
//  5) Privacy: the column whitelist excludes rawRow / push secrets /
//     audit before-after (cross-checked against backup-export).

import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import {
  BACKUP_DATASETS,
  MEMBER_DATABASE_COLUMNS,
  PUSH_SUMMARY_COLUMNS,
  AUDIT_LOG_COLUMNS,
  VERIFIED_MEMBER_COLUMNS,
  LOCATION_REVIEW_COLUMNS,
  ACCOUNT_COVERAGE_COLUMNS,
} from "./backup-export";

const ROOT = resolve(__dirname, "..", "..");
const routePath = resolve(ROOT, "src/routes/admin_.backup.tsx");
const routeShellSrc = readFileSync(routePath, "utf-8");
const routeSrc = [
  routeShellSrc,
  readFileSync(resolve(ROOT, "src/features/admin/backup/BackupCenterPage.tsx"), "utf-8"),
].join("\n");
const backendSrc = readFileSync(resolve(ROOT, "convex/backups.ts"), "utf-8");

const EXPORT_FNS = [
  "exportMemberDatabaseBackup",
  "exportSignedUsersBackup",
  "exportProfilesBackup",
  "exportRoomsBackup",
  "exportParticipantsBackup",
  "exportClaimsBackup",
  "exportAuditLogsBackup",
  "exportPushSummaryBackup",
  "exportVerifiedMemberProfilesBackup",
  "exportMemberLocationReviewBackup",
  "exportAccountProfileCoverageBackup",
];
const ADMIN_FNS = [...EXPORT_FNS, "getBackupCounts", "recordBackupExport", "listBackupExports"];

describe("/admin/backup route", () => {
  it("the route file exists, is registered, and is admin-gated", () => {
    expect(existsSync(routePath)).toBe(true);
    expect(routeSrc).toContain('createFileRoute("/admin_/backup")');
    expect(routeSrc).toContain("AdminLoginGate");
    const tree = readFileSync(resolve(ROOT, "src/routeTree.gen.ts"), "utf-8");
    expect(tree).toContain("admin_/backup");
  });

  it("the admin navigation links to /admin/backup (card surfaced)", () => {
    const nav = readFileSync(resolve(ROOT, "src/lib/admin-nav.ts"), "utf-8");
    expect(nav).toContain("/admin/backup");
    expect(nav).toContain("Backup Center");
  });

  it("copy describes snapshot/export only and does NOT advertise two-way sync", () => {
    expect(routeSrc).toContain("snapshot");
    expect(routeSrc).toContain("Tidak ada sync dua arah");
    // Must not claim a live/two-way sync is active.
    expect(routeSrc).not.toMatch(/sync dua arah aktif|two-way sync enabled|sinkron otomatis/i);
  });

  it("references the backup backend module, not member-facing data sources", () => {
    expect(routeSrc).toContain("anyApi.backups");
  });
});

describe("convex/backups.ts admin guard + completeness", () => {
  it("exports every backup function the UI relies on", () => {
    for (const fn of ADMIN_FNS) {
      expect(new RegExp(`export const ${fn}\\s*=`).test(backendSrc)).toBe(true);
    }
  });

  it("every backup function calls requireAdmin (no public backup access)", () => {
    // Count requireAdmin or requireAdminCapability guards — one per exported function at minimum.
    const guards = (backendSrc.match(/await requireAdmin\(/g) ?? []).length
      + (backendSrc.match(/await requireAdminCapability\(/g) ?? []).length;
    expect(guards).toBeGreaterThanOrEqual(ADMIN_FNS.length);
  });

  it("imports its shaping from the tested pure helper (no ad-hoc shaping)", () => {
    expect(backendSrc).toContain("../src/lib/backup-export");
  });
});

describe("Backup privacy whitelist", () => {
  it("member database backup excludes rawRow + normalizedSearchText", () => {
    expect(MEMBER_DATABASE_COLUMNS).not.toContain("rawRow");
    expect(MEMBER_DATABASE_COLUMNS).not.toContain("normalizedSearchText");
  });

  it("push summary backup excludes endpoint / p256dh / auth", () => {
    for (const secret of ["endpoint", "p256dh", "auth"]) {
      expect(PUSH_SUMMARY_COLUMNS as readonly string[]).not.toContain(secret);
    }
  });

  it("audit log backup excludes before / after dumps", () => {
    expect(AUDIT_LOG_COLUMNS).not.toContain("before");
    expect(AUDIT_LOG_COLUMNS).not.toContain("after");
  });

  it("catalog covers the 8 legacy datasets plus 3 consolidation datasets", () => {
    const ids = BACKUP_DATASETS.map((d) => d.id);
    expect(ids).toHaveLength(11);
    for (const id of [
      "member_database",
      "signed_users",
      "profiles",
      "rooms",
      "participants",
      "claims",
      "audit_logs",
      "push_summary",
      "verified_member_profiles",
      "member_location_review",
      "account_profile_coverage",
    ]) {
      expect(ids).toContain(id);
    }
  });
});

describe("Verified member consolidation (route + backend contract)", () => {
  it("verified export columns include domicile fields and canonical flags", () => {
    expect(VERIFIED_MEMBER_COLUMNS).toContain("province");
    expect(VERIFIED_MEMBER_COLUMNS).toContain("cityOrRegency");
    expect(VERIFIED_MEMBER_COLUMNS).toContain("isVerified");
    expect(VERIFIED_MEMBER_COLUMNS).toContain("memberStatus");
  });

  it("location review columns include manual-review category; no coordinate fabrication", () => {
    expect(LOCATION_REVIEW_COLUMNS).toContain("recommendedManualReviewCategory");
    expect(LOCATION_REVIEW_COLUMNS).not.toContain("latitude");
    expect(LOCATION_REVIEW_COLUMNS).not.toContain("longitude");
  });

  it("coverage columns use deterministic id linkage, never displayName", () => {
    expect(ACCOUNT_COVERAGE_COLUMNS).toContain("accountReference");
    expect(ACCOUNT_COVERAGE_COLUMNS).toContain("profileReference");
    expect(ACCOUNT_COVERAGE_COLUMNS).not.toContain("displayName");
  });

  it("route surfaces a Verified Member Profiles card with canonical count copy", () => {
    expect(routeSrc).toContain("Member Terverifikasi");
    expect(routeSrc).toContain("verifiedProfileCount");
    expect(routeSrc).toContain("Export ini berisi data profil dan domisili member");
  });

  it("route groups exports into domain sections incl. Governance & Audit + Communication", () => {
    expect(routeSrc).toContain("Members & Accounts");
    expect(routeSrc).toContain("Community & Competition");
    expect(routeSrc).toContain("Governance & Audit");
    expect(routeSrc).toContain("Communication");
  });

  it("route keeps mobile-scrollable history and per-card error isolation", () => {
    expect(routeSrc).toContain("overflow-x-auto");
    expect(routeSrc).toContain("try {");
  });
});
