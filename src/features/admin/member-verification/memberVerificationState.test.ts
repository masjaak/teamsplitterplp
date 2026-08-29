import { describe, expect, it } from "vitest";

import {
  MEMBER_VERIFICATION_ERROR_MESSAGE,
  getSectionRows,
  mergeMemberVerificationRows,
  memberVerificationPageSignature,
  normalizeVerificationDashboard,
  resolveMemberVerificationLifecycle,
  resolveVerificationDashboardView,
} from "./memberVerificationState";

const emptyQueryResult = {
  counts: {
    needsUpdate: 0,
    pendingReview: 0,
    profileUpdates: 0,
    needsReview: 0,
    verified: 0,
    rejected: 0,
    banned: 0,
  },
  needsUpdate: [],
  pendingReview: [],
  profileUpdates: [],
  needsReview: [],
  verified: [],
  rejected: [],
  banned: [],
  rolloutReport: null,
  diagnostics: null,
};

describe("member verification admin view state", () => {
  const lifecycleCases = [
    {
      expected: { counts: "loading_counts", rows: "loading_rows" },
      countsStatus: "pending",
      rowsStatus: "pending",
      search: "",
      debouncedSearch: "",
      rowCount: 0,
      loadingMore: false,
    },
    {
      expected: { counts: "counts_error", rows: "rows_ready" },
      countsStatus: "error",
      rowsStatus: "success",
      search: "",
      debouncedSearch: "",
      rowCount: 1,
      loadingMore: false,
    },
    {
      expected: { counts: "ready", rows: "debouncing_search" },
      countsStatus: "success",
      rowsStatus: "success",
      search: "Daddy",
      debouncedSearch: "",
      rowCount: 1,
      loadingMore: false,
    },
    {
      expected: { counts: "ready", rows: "loading_search" },
      countsStatus: "success",
      rowsStatus: "pending",
      search: "Daddy",
      debouncedSearch: "Daddy",
      rowCount: 0,
      loadingMore: false,
    },
    {
      expected: { counts: "ready", rows: "search_results" },
      countsStatus: "success",
      rowsStatus: "success",
      search: "Daddy",
      debouncedSearch: "Daddy",
      rowCount: 1,
      loadingMore: false,
    },
    {
      expected: { counts: "ready", rows: "no_results" },
      countsStatus: "success",
      rowsStatus: "success",
      search: "missing",
      debouncedSearch: "missing",
      rowCount: 0,
      loadingMore: false,
    },
    {
      expected: { counts: "ready", rows: "search_error" },
      countsStatus: "success",
      rowsStatus: "error",
      search: "Daddy",
      debouncedSearch: "Daddy",
      rowCount: 0,
      loadingMore: false,
    },
    {
      expected: { counts: "ready", rows: "rows_error" },
      countsStatus: "success",
      rowsStatus: "error",
      search: "",
      debouncedSearch: "",
      rowCount: 0,
      loadingMore: false,
    },
    {
      expected: { counts: "ready", rows: "rows_empty" },
      countsStatus: "success",
      rowsStatus: "success",
      search: "",
      debouncedSearch: "",
      rowCount: 0,
      loadingMore: false,
    },
    {
      expected: { counts: "ready", rows: "loading_more" },
      countsStatus: "success",
      rowsStatus: "success",
      search: "",
      debouncedSearch: "",
      rowCount: 25,
      loadingMore: true,
    },
    {
      expected: { counts: "ready", rows: "rows_empty" },
      countsStatus: "success",
      rowsStatus: "success",
      search: "",
      debouncedSearch: "",
      rowCount: 0,
      loadingMore: false,
    },
  ] as const;

  it("documents every independent count and row lifecycle state", () => {
    for (const testCase of lifecycleCases) {
      expect(resolveMemberVerificationLifecycle(testCase)).toEqual(testCase.expected);
    }
  });

  function resolveSnapshot(snapshot: { count: number; rows: number }) {
    return resolveMemberVerificationLifecycle({
      countsStatus: "success",
      rowsStatus: "success",
      search: "",
      debouncedSearch: "",
      rowCount: snapshot.rows,
      loadingMore: false,
    });
  }

  // State machine: the rows query is authoritative for list rendering;
  // count/row cardinality is allowed to lag in either direction.
  it("keeps the exact 10-to-9 transition renderable while counts catch up", () => {
    expect(resolveSnapshot({ count: 10, rows: 10 })).toEqual({
      counts: "ready",
      rows: "rows_ready",
    });
    expect(resolveSnapshot({ count: 10, rows: 9 })).toEqual({
      counts: "ready",
      rows: "rows_ready",
    });
    expect(resolveSnapshot({ count: 9, rows: 9 })).toEqual({
      counts: "ready",
      rows: "rows_ready",
    });
  });

  it("keeps the reverse count-first transition renderable", () => {
    expect(resolveSnapshot({ count: 9, rows: 10 })).toEqual({
      counts: "ready",
      rows: "rows_ready",
    });
  });

  it("keeps both last-item update orders renderable", () => {
    expect(resolveSnapshot({ count: 1, rows: 0 })).toEqual({
      counts: "ready",
      rows: "rows_empty",
    });
    expect(resolveSnapshot({ count: 0, rows: 1 })).toEqual({
      counts: "ready",
      rows: "rows_ready",
    });
    expect(resolveSnapshot({ count: 0, rows: 0 })).toEqual({
      counts: "ready",
      rows: "rows_empty",
    });
  });

  it("keeps large count/row lag renderable", () => {
    expect(resolveSnapshot({ count: 10, rows: 7 })).toEqual({
      counts: "ready",
      rows: "rows_ready",
    });
    expect(resolveSnapshot({ count: 7, rows: 10 })).toEqual({
      counts: "ready",
      rows: "rows_ready",
    });
  });

  it("deduplicates stale or repeated load-more rows by stable row identity", () => {
    expect(
      mergeMemberVerificationRows(
        [{ profileId: "profile_1" }, { profileId: "profile_2" }],
        [{ profileId: "profile_2" }, { profileId: "profile_3" }],
      ),
    ).toEqual([{ profileId: "profile_1" }, { profileId: "profile_2" }, { profileId: "profile_3" }]);
  });

  it("changes the page identity when a loaded result set removes its last row", () => {
    const page = {
      rows: [{ profileId: "profile_1" }],
      nextCursor: null,
      hasMore: false,
      totalMatched: 1,
      scannedCount: 1,
      isDone: true,
      capped: false,
    };
    const emptyPage = { ...page, rows: [], totalMatched: 0, scannedCount: 0 };

    expect(memberVerificationPageSignature(page)).not.toBe(
      memberVerificationPageSignature(emptyPage),
    );
  });

  it("treats an undefined query result as loading, not as an error", () => {
    const view = resolveVerificationDashboardView({
      adminToken: "admin-token",
      queryResult: undefined,
      lastGoodDashboard: null,
    });

    expect(view.initialLoading).toBe(true);
    expect(view.refetching).toBe(false);
    expect(view.dashboard).toBeNull();
    expect(MEMBER_VERIFICATION_ERROR_MESSAGE).toBe(
      "Data verifikasi member gagal dimuat. Cek console atau refresh.",
    );
  });

  it("renders an empty query result as empty sections, not as an error", () => {
    const dashboard = normalizeVerificationDashboard(emptyQueryResult);

    expect(dashboard).not.toBeNull();
    expect(getSectionRows(dashboard, "pending")).toEqual([]);
    expect(getSectionRows(dashboard, "needs")).toEqual([]);
    expect(getSectionRows(dashboard, "verified")).toEqual([]);
    expect(getSectionRows(dashboard, "rejected")).toEqual([]);
    expect(getSectionRows(dashboard, "banned")).toEqual([]);
  });

  it("normalizes partial stable objects to empty arrays and zero counts", () => {
    const dashboard = normalizeVerificationDashboard({
      counts: {},
      rolloutReport: {},
    });

    expect(dashboard).toMatchObject({
      counts: {
        needsUpdate: 0,
        pendingReview: 0,
        profileUpdates: 0,
        needsReview: 0,
        verified: 0,
        rejected: 0,
        banned: 0,
      },
      needsUpdate: [],
      pendingReview: [],
      profileUpdates: [],
      needsReview: [],
      verified: [],
      rejected: [],
      banned: [],
      rolloutReport: {
        totalProfiles: 0,
        profilesWithMemberStatus: 0,
        profilesWithoutMemberStatus: 0,
        eligibleForBulkVerify: 0,
      },
    });
  });

  it("does not crash when profile rows omit memberStatus or optional fields", () => {
    const dashboard = normalizeVerificationDashboard({
      ...emptyQueryResult,
      needsUpdate: [{ profileId: "profile_missing_optional_fields" }],
    });

    expect(dashboard?.needsUpdate[0]).toMatchObject({
      profileId: "profile_missing_optional_fields",
      displayName: null,
      memberStatus: "needs_update",
      mlbbIdMasked: "-",
    });
  });

  it("merges legacy Needs Completion rows into Needs Update", () => {
    const dashboard = normalizeVerificationDashboard({
      ...emptyQueryResult,
      needsUpdate: [{ profileId: "needs_update", memberStatus: "needs_update" }],
      needsCompletion: [{ profileId: "needs_completion", memberStatus: "needs_completion" }],
    });

    expect(getSectionRows(dashboard, "update").map((row) => row.profileId)).toEqual([
      "needs_update",
      "needs_completion",
    ]);
    expect(getSectionRows(dashboard, "diagnostics")).toEqual([]);
    expect(dashboard?.counts.needsUpdate).toBe(2);
  });

  it("routes Profile Updates section and derives its count from valid request rows", () => {
    const dashboard = normalizeVerificationDashboard({
      ...emptyQueryResult,
      profileUpdates: [
        {
          requestId: "request_1",
          profileId: "profile_1",
          profile: {
            profileId: "profile_1",
            memberStatus: "verified_member",
            whatsappDisplayName: "Pak WA",
          },
          currentSnapshot: { whatsappName: "Pak WA" },
          proposedChanges: { whatsappName: "Pak Baru" },
          changedFields: ["whatsappName"],
          status: "pending",
          submittedAt: 123,
        },
      ],
    });

    expect(getSectionRows(dashboard, "updates")[0]).toMatchObject({
      requestId: "request_1",
      changedFields: ["whatsappName"],
      profile: { whatsappDisplayName: "Pak WA" },
    });
    expect(dashboard?.counts.profileUpdates).toBe(1);
  });

  it("keeps last good dashboard visible while a refetch returns undefined", () => {
    const lastGoodDashboard = normalizeVerificationDashboard({
      ...emptyQueryResult,
      verified: [{ profileId: "verified_profile", memberStatus: "verified_member" }],
    });

    const view = resolveVerificationDashboardView({
      adminToken: "admin-token",
      queryResult: undefined,
      lastGoodDashboard,
    });

    expect(view.initialLoading).toBe(false);
    expect(view.refetching).toBe(true);
    expect(view.dashboard?.verified).toHaveLength(1);
  });

  it("keeps last good dashboard available after mutation-triggered refresh", () => {
    const lastGoodDashboard = normalizeVerificationDashboard({
      ...emptyQueryResult,
      pendingReview: [{ profileId: "profile_to_approve", memberStatus: "pending_review" }],
    });

    const view = resolveVerificationDashboardView({
      adminToken: "admin-token",
      queryResult: undefined,
      lastGoodDashboard,
    });

    expect(view.dashboard?.pendingReview[0]?.profileId).toBe("profile_to_approve");
    expect(view.refetching).toBe(true);
  });

  it("derives counts from the same section arrays rendered by the UI", () => {
    const dashboard = normalizeVerificationDashboard({
      counts: {
        needsUpdate: 99,
        pendingReview: 99,
        profileUpdates: 99,
        needsReview: 99,
        verified: 99,
        rejected: 99,
        banned: 99,
      },
      needsUpdate: [{ profileId: "needs_update", memberStatus: "needs_update" }],
      pendingReview: [{ profileId: "pending", memberStatus: "pending_review" }],
      profileUpdates: [
        {
          requestId: "request_1",
          profile: { profileId: "verified", memberStatus: "verified_member" },
        },
      ],
      needsCompletion: [{ profileId: "needs_completion", memberStatus: "needs_completion" }],
      needsReview: [],
      verified: [{ profileId: "verified", memberStatus: "verified_member" }],
      rejected: [],
      banned: [],
    });

    expect(dashboard?.counts.pendingReview).toBe(dashboard?.pendingReview.length);
    expect(dashboard?.counts.profileUpdates).toBe(dashboard?.profileUpdates.length);
    expect(dashboard?.counts.needsUpdate).toBe(dashboard?.needsUpdate.length);
    expect(dashboard?.counts.verified).toBe(dashboard?.verified.length);
    expect(dashboard?.needsUpdate.map((row) => row.profileId)).toContain("needs_completion");
  });

  it("does not retain or expose raw Clerk user IDs from query rows", () => {
    const dashboard = normalizeVerificationDashboard({
      ...emptyQueryResult,
      pendingReview: [
        {
          profileId: "profile_1",
          clerkUserId: "user_raw_should_not_render",
          displayName: "Pak Pending",
        },
      ],
    });

    expect(JSON.stringify(dashboard)).not.toContain("user_raw_should_not_render");
  });
});
