// Phase 11B — TDD for Backup Center consolidation.
//
// Evidence items covered (spec §31):
//   1.  canonical Verified Member Profiles export
//   2.  canonical count separate from total Profiles
//   3.  domicile / map-ready columns present
//   4.  signed-users vs profiles reconciled (Account & Profile Coverage)
//   5.  no name-based joins (deterministic id linkage only)
//   6.  empty rooms preserved (competition grouping)
//   7.  no push endpoint / p256dh / auth leakage
//   8.  CSV formula injection handled
//   9.  leading-zero identifiers preserved
//  10.  non-admin export access denied (requireAdmin)
//  11.  new exports logged to Backup History
//  12.  one failed export never crashes the whole page
//  13.  mobile Backup History is scrollable, not clipped
//  14.  one profile → exactly one verified member row (no duplicates)
//
// RED phase: imports below do not exist yet in backup-export.ts.

import { describe, it, expect } from "vitest";
import {
  isVerifiedProfile,
  buildVerifiedMemberBackupRows,
  VERIFIED_MEMBER_COLUMNS,
  shapeMemberLocationReviewRow,
  classifyLocationDataStatus,
  recommendManualReviewCategory,
  LOCATION_REVIEW_COLUMNS,
  buildAccountProfileCoverageRows,
  ACCOUNT_COVERAGE_COLUMNS,
  buildConsolidationBackupFilename,
  type LocationDataStatus,
  type VerifiedMemberEnrichment,
  type BackupType,
} from "./backup-export";

describe("Verified Member Profiles export (evidence 1, 2, 3, 14)", () => {
  it("exposes domicile / map-ready columns (evidence 3)", () => {
    for (const col of [
      "province",
      "provinceNormalized",
      "cityOrRegency",
      "cityOrRegencyNormalized",
      "district",
      "districtNormalized",
      "isVerified",
      "verifiedAt",
      "locationDataStatus",
      "locationConflict",
      "linkedDatabaseMemberId",
      "linkedSignedUserReference",
      "latestClaimStatus",
    ]) {
      expect(VERIFIED_MEMBER_COLUMNS).toContain(col);
    }
  });

  it("never leaks raw / push / audit internals (evidence 7)", () => {
    for (const secret of ["rawRow", "normalizedSearchText", "endpoint", "p256dh", "auth", "before", "after"]) {
      expect(VERIFIED_MEMBER_COLUMNS).not.toContain(secret);
    }
    expect(VERIFIED_MEMBER_COLUMNS).not.toContain("latitude");
    expect(VERIFIED_MEMBER_COLUMNS).not.toContain("longitude");
  });

  it("isVerifiedProfile is true ONLY for verified_member without blocked moderation (evidence 1)", () => {
    expect(isVerifiedProfile({ memberStatus: "verified_member" })).toBe(true);
    expect(isVerifiedProfile({ memberStatus: "verified_member", moderationStatus: "normal" })).toBe(true);
    expect(isVerifiedProfile({ memberStatus: "verified_member", moderationStatus: "blocked" })).toBe(false);
    for (const s of ["pending_review", "needs_review", "rejected", "banned"]) {
      expect(isVerifiedProfile({ memberStatus: s })).toBe(false);
    }
  });

  it("one profile → exactly one verified row, deduped by profileId (evidence 14)", () => {
    const p = {
      _id: "prof1",
      memberStatus: "verified_member",
      moderationStatus: "normal",
      province: "Jawa Barat",
      provinceNormalized: "jawa barat",
      createdAt: 1,
      updatedAt: 2,
    };
    const enrich: VerifiedMemberEnrichment = {
      linkedDatabaseMemberId: "db1",
      linkedSignedUserReference: "user_1",
      latestClaimStatus: "approved",
      databaseMemberCity: "Bandung",
      databaseMemberProvince: "Jawa Barat",
    };
    const rows = buildVerifiedMemberBackupRows(
      [p, { ...p }, { _id: "prof2", memberStatus: "pending_review" }],
      () => enrich,
    );
    expect(rows.length).toBe(1);
    expect(rows[0].profileId).toBe("prof1");
    expect(rows[0].isVerified).toBe(true);
    expect(rows[0].linkedDatabaseMemberId).toBe("db1");
  });
});

describe("Member Location Review export (evidence 3)", () => {
  it("exposes review fields incl. manual-review category", () => {
    for (const col of [
      "profileId",
      "coordinatesAvailable",
      "linkedSourceAvailable",
      "missingLocationReason",
      "locationConflict",
      "locationDataStatus",
      "recommendedManualReviewCategory",
    ]) {
      expect(LOCATION_REVIEW_COLUMNS).toContain(col);
    }
    expect(LOCATION_REVIEW_COLUMNS).not.toContain("latitude");
    expect(LOCATION_REVIEW_COLUMNS).not.toContain("longitude");
  });

  it("classifyLocationDataStatus covers every category deterministically", () => {
    const cases: Array<[boolean, boolean, boolean, boolean, boolean, LocationDataStatus]> = [
      [true, true, true, true, false, "complete"],
      [false, false, false, true, false, "missing_domicile"],
      [true, true, false, true, false, "missing_coordinates"],
      [true, false, false, true, false, "raw_text_only"],
      [true, true, false, true, true, "source_conflict"],
      [false, false, false, false, false, "unlinked_source"],
    ];
    for (const [d, n, c, s, conflict, expected] of cases) {
      expect(
        classifyLocationDataStatus({
          hasProfileDomicile: d,
          hasProfileNormalized: n,
          hasCoordinates: c,
          hasLinkedSource: s,
          sourceConflict: conflict,
        }),
      ).toBe(expected);
    }
  });

  it("recommendManualReviewCategory maps every status to a non-empty category", () => {
    const statuses: LocationDataStatus[] = [
      "complete",
      "missing_domicile",
      "missing_coordinates",
      "raw_text_only",
      "source_conflict",
      "unlinked_source",
    ];
    for (const s of statuses) {
      expect(recommendManualReviewCategory(s).length).toBeGreaterThan(0);
    }
  });

  it("shapeMemberLocationReviewRow builds a safe review row", () => {
    const row = shapeMemberLocationReviewRow(
      { _id: "prof1", memberStatus: "verified_member", province: "Jawa Barat" },
      {
        linkedDatabaseMemberId: "db1",
        databaseMemberCity: "Bandung",
        databaseMemberProvince: "Jawa Barat",
        hasCoordinates: false,
        locationConflict: false,
      },
    );
    expect(row.profileId).toBe("prof1");
    expect(row.coordinatesAvailable).toBe(false);
    expect(row.linkedSourceAvailable).toBe(true);
    expect(row.locationDataStatus).toBe("missing_coordinates");
  });
});

describe("Account & Profile Coverage export (evidence 4, 5)", () => {
  it("exposes deterministic linkage columns (no name field as a join key)", () => {
    for (const col of [
      "accountReference",
      "hasProfile",
      "profileReference",
      "profileStatus",
      "profileCreatedAt",
      "lastSignedInAt",
      "appLastOpenedAt",
      "linkageStatus",
      "missingProfileReason",
    ]) {
      expect(ACCOUNT_COVERAGE_COLUMNS).toContain(col);
    }
    expect(ACCOUNT_COVERAGE_COLUMNS).not.toContain("displayName");
  });

  it("links by profileId/clerkUserId only — identical names are never conflated (evidence 5)", () => {
    const profiles = new Map<string, Record<string, unknown>>([
      ["prof1", { _id: "prof1", clerkUserId: "user_a", memberStatus: "verified_member", createdAt: 1 }],
      ["prof2", { _id: "prof2", clerkUserId: "user_b", memberStatus: "pending_review", createdAt: 2 }],
    ]);
    const byClerk = new Map(
      [...profiles.values()].map((p) => [String(p.clerkUserId), p] as const),
    );

    const signed = [
      { clerkUserId: "user_a", profileId: "prof1", displayName: "Budi", lastSeenAt: 10, appLastOpenedAt: 11 },
      { clerkUserId: "user_d", displayName: "Budi", lastSeenAt: 30, appLastOpenedAt: 31 },
    ];
    const rows = buildAccountProfileCoverageRows(signed, profiles, byClerk);
    expect(rows).toHaveLength(2);
    const linked = rows.find((r) => r.accountReference === "user_a");
    const unlinked = rows.find((r) => r.accountReference === "user_d");
    expect(linked?.hasProfile).toBe(true);
    expect(linked?.profileReference).toBe("prof1");
    expect(unlinked?.hasProfile).toBe(false);
    expect(unlinked?.linkageStatus).toBe("unlinked");
    expect(unlinked?.missingProfileReason).toBeTruthy();
  });
});

describe("Consolidation filenames (deterministic, UTC)", () => {
  it("builds the spec filenames with date + time", () => {
    const d = new Date(Date.UTC(2026, 5, 21, 10, 15, 0));
    expect(buildConsolidationBackupFilename("verified_member_profiles", d)).toBe(
      "plp-verified-members-2026-06-21-1015.csv",
    );
    expect(buildConsolidationBackupFilename("member_location_review", d)).toBe(
      "plp-verified-member-location-review-2026-06-21-1015.csv",
    );
    expect(buildConsolidationBackupFilename("account_profile_coverage", d)).toBe(
      "plp-account-profile-coverage-2026-06-21-1015.csv",
    );
  });
});
