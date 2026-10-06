import { useEffect, useMemo, useRef, useState } from "react";
import { useConvex, useQuery_experimental } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import {
  buildMemberVerificationPageDashboard, getSectionRows, isMemberVerificationProfilesPage,
  mergeMemberVerificationRows, memberVerificationPageSignature, normalizeVerificationDashboard,
  resolveMemberVerificationLifecycle, setLatestMemberVerificationDebugState,
  type SectionId, type VerificationDashboard,
} from "./memberVerificationState";

const EMPTY_COUNTS: VerificationDashboard["counts"] = {
  needsUpdate: 0,
  pendingReview: 0,
  profileUpdates: 0,
  needsReview: 0,
  verified: 0,
  rejected: 0,
  banned: 0,
};

export function useMemberVerificationRows(adminToken: string | null, initialSection: SectionId) {
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [section, setSection] = useState<SectionId>(initialSection);
  const [extraRows, setExtraRows] = useState<unknown[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState<Error | null>(null);
  const [manualQueryResult, setManualQueryResult] = useState<unknown>(undefined);
  const [manualCounts, setManualCounts] = useState<VerificationDashboard["counts"] | null>(null);
  const [retryingRows, setRetryingRows] = useState(false);
  const [retryingCounts, setRetryingCounts] = useState(false);
  const [countsRetryError, setCountsRetryError] = useState<Error | null>(null);
  const convex = useConvex();
  const lastKnownCountsRef = useRef<VerificationDashboard["counts"] | null>(null);
  const currentQueryKeyRef = useRef("");
  const currentPageSignatureRef = useRef<string | null>(null);
  const lastPageSignatureRef = useRef<string | null>(null);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [search]);

  const countsQuery = useQuery_experimental({
    query: api.profiles.getMemberVerificationCounts,
    args: adminToken ? { adminToken } : "skip",
  });
  const memberVerificationPageSize = section === "needs" ? 2_000 : 25;
  const profilesQuery = useQuery_experimental({
    query: api.profiles.listMemberVerificationProfiles,
    args: adminToken
      ? section === "diagnostics"
        ? { adminToken, limit: 2_000 }
        : {
            adminToken,
            section,
            search: debouncedSearch || undefined,
            pageSize: memberVerificationPageSize,
          }
      : "skip",
  });
  const liveCounts = countsQuery.status === "success" ? countsQuery.data : null;
  if (liveCounts) lastKnownCountsRef.current = liveCounts;
  const globalCounts = liveCounts ?? manualCounts ?? lastKnownCountsRef.current;
  const liveQueryResult = profilesQuery.status === "success" ? profilesQuery.data : undefined;
  const queryResult = liveQueryResult ?? manualQueryResult;
  const profilesQueryStatus =
    liveQueryResult !== undefined || manualQueryResult !== undefined
      ? "success"
      : profilesQuery.status;
  const pageResult = isMemberVerificationProfilesPage(queryResult) ? queryResult : null;
  const pageSignature = pageResult ? memberVerificationPageSignature(pageResult) : null;
  const queryKey = `${section}\u0000${debouncedSearch}`;
  currentQueryKeyRef.current = queryKey;
  currentPageSignatureRef.current = pageSignature;
  useEffect(() => {
    setExtraRows([]);
    setNextCursor(null);
    setLoadMoreError(null);
    setManualQueryResult(undefined);
  }, [queryKey]);
  useEffect(() => {
    if (profilesQuery.status === "success") setManualQueryResult(undefined);
  }, [profilesQuery.status]);
  useEffect(() => {
    if (countsQuery.status === "success") setManualCounts(null);
  }, [countsQuery.status]);
  useEffect(() => {
    if (pageResult) setNextCursor(pageResult.hasMore ? pageResult.nextCursor : null);
  }, [pageResult]);
  useEffect(() => {
    if (pageSignature === null) return;
    if (lastPageSignatureRef.current !== null && lastPageSignatureRef.current !== pageSignature) {
      setExtraRows([]);
      setLoadMoreError(null);
    }
    lastPageSignatureRef.current = pageSignature;
  }, [pageSignature]);
  const reconciledExtraRows =
    pageSignature !== null &&
    lastPageSignatureRef.current !== null &&
    lastPageSignatureRef.current !== pageSignature
      ? []
      : extraRows;
  const result = useMemo(() => {
    if (section === "diagnostics") return normalizeVerificationDashboard(queryResult);
    if (!pageResult) return normalizeVerificationDashboard(queryResult);
    return buildMemberVerificationPageDashboard({
      counts: globalCounts ?? EMPTY_COUNTS,
      page: {
        ...pageResult,
        rows: mergeMemberVerificationRows(pageResult.rows, reconciledExtraRows),
      },
      section,
    });
  }, [globalCounts, pageResult, queryResult, reconciledExtraRows, section]);
  const activeRows = useMemo(() => getSectionRows(result, section), [result, section]);
  const countsStatus =
    countsRetryError || (countsQuery.status === "error" && manualCounts === null)
      ? "error"
      : retryingCounts
        ? "pending"
        : globalCounts
          ? "success"
          : countsQuery.status;
  const rowsStatus =
    loadMoreError || (profilesQuery.status === "error" && manualQueryResult === undefined)
      ? "error"
      : retryingRows
        ? "pending"
        : profilesQueryStatus;
  const lifecycle = resolveMemberVerificationLifecycle({
    countsStatus,
    rowsStatus,
    search: section === "diagnostics" ? "" : search.trim(),
    debouncedSearch,
    rowCount: activeRows.length,
    loadingMore,
  });
  const bodyIsLoading = lifecycle.rows === "loading_rows" || lifecycle.rows === "loading_search";
  const bodyHasError = lifecycle.rows === "rows_error" || lifecycle.rows === "search_error";
  const rowsAreRenderable =
    lifecycle.rows === "rows_ready" ||
    lifecycle.rows === "search_results" ||
    lifecycle.rows === "loading_more";

  function clearSearch() {
    setSearch("");
    setDebouncedSearch("");
  }

  async function retryRows() {
    if (!adminToken || retryingRows) return;
    const requestQueryKey = queryKey;
    const requestPageSignature = currentPageSignatureRef.current;
    setRetryingRows(true);
    setLoadMoreError(null);
    try {
      const next = await convex.query(
        api.profiles.listMemberVerificationProfiles,
        section === "diagnostics"
          ? { adminToken, limit: 2_000 }
          : {
              adminToken,
              section,
              search: debouncedSearch || undefined,
              pageSize: memberVerificationPageSize,
            },
      );
      if (section === "diagnostics") {
        if (!normalizeVerificationDashboard(next))
          throw new Error("Respons diagnostics tidak valid.");
      } else if (!isMemberVerificationProfilesPage(next)) {
        throw new Error("Respons pencarian tidak valid.");
      }
      if (
        currentQueryKeyRef.current !== requestQueryKey ||
        currentPageSignatureRef.current !== requestPageSignature
      )
        return;
      setExtraRows([]);
      setManualQueryResult(next);
      setNextCursor(
        isMemberVerificationProfilesPage(next) && next.hasMore ? next.nextCursor : null,
      );
    } catch (error) {
      if (
        currentQueryKeyRef.current === requestQueryKey &&
        currentPageSignatureRef.current === requestPageSignature
      ) {
        setLoadMoreError(error instanceof Error ? error : new Error("Pencarian gagal."));
      }
    } finally {
      if (currentQueryKeyRef.current === requestQueryKey) setRetryingRows(false);
    }
  }

  async function retryCountsQuery() {
    if (!adminToken || retryingCounts) return;
    setRetryingCounts(true);
    setCountsRetryError(null);
    try {
      const next = await convex.query(api.profiles.getMemberVerificationCounts, { adminToken });
      setManualCounts(next);
      lastKnownCountsRef.current = next;
    } catch (error) {
      setCountsRetryError(error instanceof Error ? error : new Error("Ringkasan gagal dimuat."));
    } finally {
      setRetryingCounts(false);
    }
  }

  async function loadMore() {
    if (!adminToken || !nextCursor || section === "diagnostics" || loadingMore) return;
    const requestQueryKey = queryKey;
    const requestPageSignature = currentPageSignatureRef.current;
    setLoadingMore(true);
    setLoadMoreError(null);
    try {
      const next = await convex.query(api.profiles.listMemberVerificationProfiles, {
        adminToken,
        section,
        search: debouncedSearch || undefined,
        pageSize: memberVerificationPageSize,
        cursor: nextCursor,
      });
      if (!isMemberVerificationProfilesPage(next))
        throw new Error("Respons pencarian tidak valid.");
      if (
        currentQueryKeyRef.current !== requestQueryKey ||
        currentPageSignatureRef.current !== requestPageSignature
      )
        return;
      setExtraRows((rows) => mergeMemberVerificationRows(rows, next.rows));
      setNextCursor(next.hasMore ? next.nextCursor : null);
    } catch (error) {
      if (
        currentQueryKeyRef.current === requestQueryKey &&
        currentPageSignatureRef.current === requestPageSignature
      ) {
        setLoadMoreError(error instanceof Error ? error : new Error("Pencarian gagal."));
      }
    } finally {
      if (currentQueryKeyRef.current === requestQueryKey) setLoadingMore(false);
    }
  }

  useEffect(() => {
    setLatestMemberVerificationDebugState({
      functionName: "profiles.listMemberVerificationProfiles",
      queryState:
        adminToken === null
          ? "auth-loading"
          : profilesQueryStatus === "pending"
            ? "query-loading"
            : "ready",
      hasDashboard: result !== null,
      counts: globalCounts,
      section,
      searchState: search.trim() ? "set" : "empty",
    });
  }, [adminToken, globalCounts, profilesQueryStatus, result, search, section]);

  return {
    search, setSearch, section, setSection, debouncedSearch, globalCounts, lifecycle,
    result, activeRows, bodyIsLoading, bodyHasError, rowsAreRenderable, pageResult, nextCursor,
    retryingCounts, retryingRows, retryCountsQuery, retryRows, clearSearch, loadMore,
  };
}
