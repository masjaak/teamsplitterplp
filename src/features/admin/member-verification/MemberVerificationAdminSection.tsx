import { useEffect, useMemo, useRef, useState } from "react";
import { useConvex, useQuery_experimental } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { Search, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { ADMIN_ACCESS_CHANGED_EVENT, getAdminToken } from "@/lib/admin-auth";
import {
  buildRouteErrorDiagnostics,
  classifyAdminError,
  clearStoredAdminSession,
  getAdminSessionState,
  recordAdminActionContext,
} from "@/lib/admin-runtime";
import { extractErrorMessage } from "@/lib/errors";
import { getDiscoverySourceLabel, getMaritalStatusLabel } from "@/lib/onboarding-eligibility";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import { CommunityInviteNeedsReviewTools } from "./CommunityInviteNeedsReviewTools";
import {
  buildMemberVerificationPageDashboard,
  getSectionRows,
  isMemberVerificationProfilesPage,
  mergeMemberVerificationRows,
  memberVerificationPageSignature,
  normalizeVerificationDashboard,
  resolveMemberVerificationLifecycle,
  setLatestMemberVerificationDebugState,
  type RolloutReport,
  type SectionId,
  type VerificationDashboard,
  type VerificationProfile,
  type VerificationProfileUpdateRequest,
  type VerificationStatus,
} from "./memberVerificationState";

const SECTIONS: Array<{ id: SectionId; label: string; empty: string }> = [
  {
    id: "update",
    label: "Needs Update",
    empty: "Belum ada member yang perlu update data terbaru.",
  },
  {
    id: "pending",
    label: "Pending Review",
    empty: "Belum ada member baru yang menunggu review.",
  },
  {
    id: "updates",
    label: "Profile Updates",
    empty: "Belum ada update profile verified member yang menunggu review.",
  },
  {
    id: "needs",
    label: "Needs Review",
    empty: "Belum ada member yang butuh review ulang.",
  },
  {
    id: "verified",
    label: "Verified Members",
    empty: "Belum ada member verified.",
  },
  { id: "rejected", label: "Rejected", empty: "Belum ada member rejected." },
  { id: "banned", label: "Banned", empty: "Belum ada member banned." },
  { id: "diagnostics", label: "Legacy Rollout / Diagnostics", empty: "" },
];

type MutationResult = { ok: true; profileId: string; memberStatus: VerificationStatus };
type UpdateMutationResult = {
  ok: true;
  requestId: string;
  profileId: string;
  status: "approved" | "rejected";
};

const EMPTY_COUNTS: VerificationDashboard["counts"] = {
  needsUpdate: 0,
  pendingReview: 0,
  profileUpdates: 0,
  needsReview: 0,
  verified: 0,
  rejected: 0,
  banned: 0,
};

export function MemberVerificationAdminSection({
  initialSection = "update",
  initialInviteView,
  initialClaimId,
}: {
  initialSection?: SectionId;
  initialInviteView?: "recipients" | "campaigns" | "claims";
  initialClaimId?: string;
} = {}) {
  const adminToken = getAdminToken();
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
  const [busyId, setBusyId] = useState<string | null>(null);
  const convex = useConvex();
  const lastKnownCountsRef = useRef<VerificationDashboard["counts"] | null>(null);
  const currentQueryKeyRef = useRef("");
  const currentPageSignatureRef = useRef<string | null>(null);
  const lastPageSignatureRef = useRef<string | null>(null);
  const approve = useAdminMutation<{ profileId: string }, MutationResult>(
    api.profiles.approveMemberVerificationProfile,
  );
  const markNeedsReview = useAdminMutation<{ profileId: string }, MutationResult>(
    api.profiles.markMemberVerificationNeedsReview,
  );
  const reject = useAdminMutation<{ profileId: string }, MutationResult>(
    api.profiles.rejectMemberVerificationProfile,
  );
  const ban = useAdminMutation<{ profileId: string }, MutationResult>(
    api.profiles.banMemberVerificationProfile,
  );
  const restorePending = useAdminMutation<{ profileId: string }, MutationResult>(
    api.profiles.restoreMemberVerificationPending,
  );
  const approveProfileUpdate = useAdminMutation<{ requestId: string }, UpdateMutationResult>(
    api.profiles.approveProfileUpdateRequest,
  );
  const rejectProfileUpdate = useAdminMutation<
    { requestId: string; reason?: string },
    UpdateMutationResult
  >(api.profiles.rejectProfileUpdateRequest);
  const bulkVerifyExisting = useAdminMutation<
    { dryRun: false },
    {
      ok: true;
      verifiedCount: number;
      skippedBlockedCount: number;
      skippedIncompleteCount: number;
      skippedAlreadyStatusedCount: number;
      remainingEligible: number;
    }
  >(api.profiles.bulkVerifyExistingProfiles);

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

  async function runAction(
    profileId: string,
    action: "approve" | "needs_review" | "reject" | "ban" | "restore_pending",
  ) {
    recordAdminActionContext(action);
    setBusyId(profileId);
    try {
      const config = actionConfig(action);
      const res = await config.run(profileId);
      if (res.ok === true && res.memberStatus === config.expectedStatus) {
        toast.success(config.success);
        return;
      }
      console.error("[Member Verification] Unexpected mutation result", {
        action,
        ok: res?.ok === true,
        memberStatus: res?.memberStatus,
      });
      toast.error(config.error);
    } catch (error) {
      console.error(
        `[Member Verification] ${action} failed`,
        buildRouteErrorDiagnostics({
          error,
          adminSessionPresent: getAdminSessionState().present,
          adminSessionValid: getAdminSessionState().valid,
          actionContext: action,
        }),
      );
      const errorKind = classifyAdminError(
        error,
        typeof navigator === "undefined" ? true : navigator.onLine,
      );
      if (errorKind === "session_expired") {
        clearStoredAdminSession();
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event(ADMIN_ACCESS_CHANGED_EVENT));
        }
        toast.error("Sesi Admin berakhir. Silakan login kembali.");
      } else if (errorKind === "transient") {
        toast.error("Koneksi Admin sedang disambungkan kembali. Coba lagi.");
      } else {
        toast.error(extractErrorMessage(error, actionConfig(action).error));
      }
    } finally {
      setBusyId(null);
    }
  }

  async function runUpdateAction(requestId: string, action: "approve_update" | "reject_update") {
    recordAdminActionContext(action);
    setBusyId(requestId);
    try {
      const reason =
        action === "reject_update"
          ? window.prompt("Alasan reject update profile? Kosongkan kalau tidak perlu.")?.trim() ||
            undefined
          : undefined;
      const res =
        action === "approve_update"
          ? await approveProfileUpdate({ requestId })
          : await rejectProfileUpdate({ requestId, reason });
      if (res.ok === true) {
        toast.success(
          action === "approve_update"
            ? "Update profile berhasil diapprove."
            : "Update profile berhasil direject.",
        );
        return;
      }
      toast.error("Gagal memproses update profile.");
    } catch (error) {
      console.error(
        `[Member Verification] ${action} failed`,
        buildRouteErrorDiagnostics({
          error,
          adminSessionPresent: getAdminSessionState().present,
          adminSessionValid: getAdminSessionState().valid,
          actionContext: action,
        }),
      );
      toast.error("Gagal memproses update profile.");
    } finally {
      setBusyId(null);
    }
  }

  function actionConfig(action: "approve" | "needs_review" | "reject" | "ban" | "restore_pending") {
    const configs = {
      approve: {
        expectedStatus: "verified_member" as const,
        success: "Member berhasil diapprove.",
        error: "Gagal approve member.",
        run: (profileId: string) => approve({ profileId }),
      },
      needs_review: {
        expectedStatus: "needs_review" as const,
        success: "Member dipindah ke needs review.",
        error: "Gagal ubah ke needs review.",
        run: (profileId: string) => markNeedsReview({ profileId }),
      },
      reject: {
        expectedStatus: "rejected" as const,
        success: "Member berhasil direject.",
        error: "Gagal reject member.",
        run: (profileId: string) => reject({ profileId }),
      },
      ban: {
        expectedStatus: "banned" as const,
        success: "Member berhasil diban.",
        error: "Gagal ban member.",
        run: (profileId: string) => ban({ profileId }),
      },
      restore_pending: {
        expectedStatus: "pending_review" as const,
        success: "Member dikembalikan ke pending review.",
        error: "Gagal restore member.",
        run: (profileId: string) => restorePending({ profileId }),
      },
    };
    return configs[action];
  }

  async function handleBulkVerifyExistingProfiles() {
    const report = result?.rolloutReport;
    if (!report || report.eligibleForBulkVerify <= 0) return;
    const confirmationText = "VERIFY EXISTING PLP MEMBERS";
    const typed = window.prompt(
      `Advanced action. Ketik "${confirmationText}" untuk bulk verify ${report.eligibleForBulkVerify} existing member valid. ` +
        "Gunakan hanya kalau admin yakin data lama sudah valid dan tidak perlu update ulang. Blocked, incomplete, dan profile yang sudah punya memberStatus akan dilewati.",
    );
    if (typed !== confirmationText) {
      toast.error("Bulk verify dibatalkan: teks konfirmasi tidak cocok.");
      return;
    }
    setBusyId("__bulk_verify_existing__");
    try {
      const res = await bulkVerifyExisting({ dryRun: false });
      if (res.ok === true) {
        toast.success(
          `Verified ${res.verifiedCount} existing profiles. Skipped: ${res.skippedBlockedCount} blocked, ${res.skippedIncompleteCount} incomplete, ${res.skippedAlreadyStatusedCount} already statused.${
            res.remainingEligible > 0 ? ` ${res.remainingEligible} remaining.` : ""
          }`,
        );
      }
    } catch (error) {
      console.error(
        "[Member Verification] bulk verify failed",
        buildRouteErrorDiagnostics({
          error,
          adminSessionPresent: getAdminSessionState().present,
          adminSessionValid: getAdminSessionState().valid,
          actionContext: "bulk_verify_existing",
        }),
      );
      toast.error(extractErrorMessage(error, "Gagal bulk verify profile existing."));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="soft-card p-5 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[var(--ink)]" />
            <h2 className="text-base font-bold text-[var(--ink)]">Verifikasi Member</h2>
          </div>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Kurasi onboarding member baru sebelum akses room dan fitur internal dibuka.
          </p>
        </div>
        <div>
          {globalCounts ? (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              <Stat label="Needs Update" value={globalCounts.needsUpdate} tone="sky" />
              <Stat label="Pending" value={globalCounts.pendingReview} tone="amber" />
              <Stat label="Profile Updates" value={globalCounts.profileUpdates} tone="amber" />
              <Stat label="Needs Review" value={globalCounts.needsReview} tone="sky" />
              <Stat label="Verified" value={globalCounts.verified} tone="emerald" />
              <Stat label="Rejected" value={globalCounts.rejected} tone="rose" />
              <Stat label="Banned" value={globalCounts.banned} />
            </div>
          ) : lifecycle.counts === "loading_counts" ? (
            <p className="text-xs text-[var(--ink-muted)]" aria-busy="true">
              Memuat ringkasan verifikasi...
            </p>
          ) : null}
          {lifecycle.counts === "counts_error" ? (
            <CountErrorState retrying={retryingCounts} onRetry={() => void retryCountsQuery()} />
          ) : null}
        </div>
      </div>

      <label className="relative mt-4 block">
        <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Cari nama, nickname, ID MLBB, Discord, atau WhatsApp..."
          className="soft-input w-full pl-10!"
        />
      </label>

      <div className="mt-4 flex flex-wrap gap-1.5 border-b border-[var(--line)] pb-1">
        {SECTIONS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setSection(item.id)}
            className={
              "rounded-full px-3 py-1.5 text-xs font-semibold transition-colors " +
              (section === item.id
                ? "bg-[var(--ink)] text-[var(--surface)]"
                : "text-[var(--ink-muted)] hover:bg-[var(--surface-frame)] hover:text-[var(--ink)]")
            }
          >
            {item.label}
          </button>
        ))}
      </div>

      {lifecycle.rows === "debouncing_search" ? (
        <p className="mt-4 text-xs font-semibold text-[var(--ink-muted)]">
          Menyiapkan pencarian member...
        </p>
      ) : null}

      {bodyIsLoading ? <VerificationLoadingState authLoading={adminToken === null} /> : null}

      {bodyHasError ? (
        <SearchErrorState
          searchActive={lifecycle.rows === "search_error"}
          retrying={retryingRows}
          onRetry={() => void retryRows()}
          onClearSearch={clearSearch}
        />
      ) : null}

      {!bodyIsLoading && !bodyHasError && lifecycle.rows === "no_results" ? (
        <SearchEmptyState keyword={debouncedSearch} onClearSearch={clearSearch} />
      ) : null}

      {!bodyIsLoading &&
      !bodyHasError &&
      result &&
      section !== "diagnostics" &&
      lifecycle.rows === "rows_empty" &&
      activeRows.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Belum ada member pada kategori ini.</p>
      ) : null}

      {!bodyIsLoading &&
      !bodyHasError &&
      rowsAreRenderable &&
      result &&
      section === "updates" &&
      activeRows.length > 0 ? (
        <div className="mt-4 space-y-3">
          {(activeRows as VerificationProfileUpdateRequest[]).map((request) => (
            <ProfileUpdateRequestCard
              key={request.requestId}
              request={request}
              busy={busyId === request.requestId}
              onAction={runUpdateAction}
            />
          ))}
        </div>
      ) : null}

      {!bodyIsLoading && !bodyHasError && rowsAreRenderable && result && section === "needs" ? (
        <CommunityInviteNeedsReviewTools
          adminToken={adminToken!}
          rows={activeRows as VerificationProfile[]}
          search={debouncedSearch}
          initialView={initialInviteView}
          initialClaimId={initialClaimId}
          renderProfile={(row) => (
            <VerificationProfileCard
              row={row}
              section="needs"
              busy={busyId === row.profileId}
              onAction={runAction}
            />
          )}
        />
      ) : null}

      {!bodyIsLoading &&
      !bodyHasError &&
      rowsAreRenderable &&
      result &&
      section !== "diagnostics" &&
      section !== "updates" &&
      section !== "needs" &&
      activeRows.length > 0 ? (
        <div className="mt-4 space-y-3">
          {(activeRows as VerificationProfile[]).map((row) => (
            <VerificationProfileCard
              key={row.profileId}
              row={row}
              section={section}
              busy={busyId === row.profileId}
              onAction={runAction}
            />
          ))}
        </div>
      ) : null}

      {!bodyIsLoading && !bodyHasError && section === "diagnostics" && result ? (
        <LegacyRolloutPanel
          report={result.rolloutReport}
          diagnostics={result.diagnostics}
          needsUpdateCount={result.counts.needsUpdate}
          busy={busyId === "__bulk_verify_existing__"}
          onBulkVerify={handleBulkVerifyExistingProfiles}
        />
      ) : null}

      {!bodyIsLoading &&
      !bodyHasError &&
      section !== "diagnostics" &&
      activeRows.length > 0 &&
      pageResult?.hasMore === true &&
      nextCursor !== null &&
      (lifecycle.rows === "rows_ready" || lifecycle.rows === "search_results") ? (
        <button
          type="button"
          className="soft-button-secondary mt-4 text-xs"
          onClick={() => void loadMore()}
        >
          Muat 25 lagi
        </button>
      ) : null}
      {lifecycle.rows === "loading_more" ? (
        <p className="mt-4 text-xs font-semibold text-[var(--ink-muted)]" aria-busy="true">
          Memuat halaman berikutnya...
        </p>
      ) : null}
    </section>
  );
}

function ProfileUpdateRequestCard({
  request,
  busy,
  onAction,
}: {
  request: VerificationProfileUpdateRequest;
  busy: boolean;
  onAction: (requestId: string, action: "approve_update" | "reject_update") => void;
}) {
  const row = request.profile;
  return (
    <article className="rounded-xl border border-amber-200 bg-amber-50/70 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold text-[var(--ink)]">
              {row.displayName || row.whatsappDisplayName || row.mlbbNickname || "Member"}
            </h3>
            <span className="rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-700">
              profile update pending
            </span>
          </div>
          <p className="mt-1 text-xs text-amber-900">
            {row.whatsappDisplayName || "-"} / {row.discordUsername || "Discord -"} /{" "}
            {row.mlbbNickname || "MLBB -"} / {row.mlbbIdMasked} / Server {row.mlbbServerId || "-"}
          </p>
          {row.plpUsername ? (
            <p className="mt-1 text-[11px] text-amber-800">Legacy username: {row.plpUsername}</p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1.5">
          <StatusAction
            label="Approve Update"
            disabled={busy}
            onClick={() => onAction(request.requestId, "approve_update")}
          />
          <StatusAction
            label="Reject Update"
            disabled={busy}
            onClick={() => onAction(request.requestId, "reject_update")}
          />
        </div>
      </div>

      <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
        <DetailRow label="Submitted" value={formatVerificationTs(request.submittedAt)} />
        <DetailRow label="Changed fields" value={request.changedFields.join(", ") || "-"} />
        <DetailRow label="Member status" value={row.memberStatus.replace(/_/g, " ")} />
        <DetailRow label="Updated" value={formatVerificationTs(row.updatedAt)} />
      </div>

      <div className="mt-3 overflow-hidden rounded-lg border border-amber-200 bg-white/80">
        <div className="grid grid-cols-[0.8fr_1fr_1fr] gap-0 border-b border-amber-200 px-3 py-2 text-[10px] font-bold tracking-wider text-amber-900 uppercase">
          <span>Field</span>
          <span>Current</span>
          <span>Proposed</span>
        </div>
        {request.changedFields.map((field) => (
          <div
            key={field}
            className="grid grid-cols-[0.8fr_1fr_1fr] gap-0 border-b border-amber-100 px-3 py-2 text-xs last:border-b-0"
          >
            <span className="font-semibold text-amber-950">{field}</span>
            <span className="break-words text-amber-900">
              {formatUpdateValue(request.currentSnapshot[field])}
            </span>
            <span className="break-words font-semibold text-[var(--ink)]">
              {formatUpdateValue(request.proposedChanges[field])}
            </span>
          </div>
        ))}
      </div>
    </article>
  );
}

function VerificationProfileCard({
  row,
  section,
  busy,
  onAction,
}: {
  row: VerificationProfile;
  section: SectionId;
  busy: boolean;
  onAction: (
    profileId: string,
    action: "approve" | "needs_review" | "reject" | "ban" | "restore_pending",
  ) => void;
}) {
  const actions = getActionsForSection(section, row);
  return (
    <article className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold text-[var(--ink)]">
              {row.displayName || row.mlbbNickname || "Member"}
            </h3>
            <VerificationStatusBadge
              status={row.memberStatus}
              blocked={row.moderationStatus === "blocked"}
            />
          </div>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {row.whatsappDisplayName || "-"} / {row.discordUsername || "Discord -"} /{" "}
            {row.mlbbNickname || "MLBB -"} / {row.mlbbIdMasked} / Server {row.mlbbServerId || "-"}
          </p>
          <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
            Bucket {formatBucketLabel(row.bucket)} / memberStatus {formatCurrentMemberStatus(row)}
          </p>
          {row.plpUsername ? (
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              Legacy username: {row.plpUsername}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {actions.map((action) => (
            <StatusAction
              key={action.action}
              label={action.label}
              disabled={busy}
              onClick={() => onAction(row.profileId, action.action)}
            />
          ))}
        </div>
      </div>

      <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
        <DetailRow label="Bucket" value={formatBucketLabel(row.bucket)} />
        <DetailRow label="Approvable" value={row.approvable ? "Ya" : "Tidak"} />
        <DetailRow label="Kenapa di bucket ini" value={describeBucketReason(row)} />
        <DetailRow label="Tindakan berikutnya" value={describeNextAction(row)} />
        <DetailRow label="Nomor WhatsApp Grup" value={row.whatsappDisplayName ?? "-"} />
        <DetailRow label="Display name" value={row.displayName ?? "-"} />
        <DetailRow label="Discord" value={row.discordUsername ?? "-"} />
        <DetailRow label="MLBB nickname" value={row.mlbbNickname ?? "-"} />
        <DetailRow label="MLBB ID" value={row.mlbbIdMasked} />
        <DetailRow label="Server ID" value={row.mlbbServerId ?? "-"} />
        <DetailRow
          label="Role / Rank"
          value={`${row.mainRole ?? "-"} / ${row.currentRank ?? "-"}`}
        />
        <DetailRow
          label="Domisili"
          value={`${row.cityOrRegency ?? "-"}, ${row.province ?? "-"}${
            row.district ? ` / ${row.district}` : ""
          }`}
        />
        <DetailRow label="Jam main" value={row.usualPlayTime ?? "-"} />
        <DetailRow label="Source" value={describeProfileSource(row)} />
        <DetailRow
          label="Status pernikahan"
          value={getMaritalStatusLabel(row.maritalStatus ?? undefined)}
        />
        <DetailRow
          label="Self-attestation"
          value={
            row.eligibilityAttestedAt
              ? formatVerificationTs(row.eligibilityAttestedAt)
              : "Belum ada"
          }
        />
        <DetailRow
          label="Anak"
          value={
            row.hasChildren === null ? "Belum diisi" : row.hasChildren ? "Ya" : "Belum / Tidak"
          }
        />
        <DetailRow
          label="Tahu dari"
          value={getDiscoverySourceLabel(row.discoverySource ?? undefined)}
        />
        <DetailRow label="Sudah join grup" value={row.alreadyJoinedCommunityGroup ?? "-"} />
        <DetailRow label="Referral" value={row.referralName ?? "-"} />
        <DetailRow label="Consent kultur" value={row.cultureConsent ? "Ya" : "Belum"} />
        <DetailRow
          label="Consent notifikasi"
          value={
            row.notificationConsentAt ? formatVerificationTs(row.notificationConsentAt) : "Belum"
          }
        />
        <DetailRow label="Submitted" value={formatVerificationTs(row.submittedAt)} />
        <DetailRow label="Updated" value={formatVerificationTs(row.updatedAt)} />
        <DetailRow label="Member status" value={formatCurrentMemberStatus(row)} />
        <DetailRow label="Approved" value={formatVerificationTs(row.approvedAt)} />
        <DetailRow label="Rejected" value={formatVerificationTs(row.rejectedAt)} />
        <DetailRow label="Banned" value={formatVerificationTs(row.bannedAt)} />
      </div>
      <div className="mt-3 grid gap-2 text-xs sm:grid-cols-2">
        <Note
          label="Missing required fields"
          value={row.missingRequiredFields.length > 0 ? row.missingRequiredFields.join(", ") : null}
        />
        <Note label="Alasan join" value={row.reasonToJoin} />
        <Note
          label="Review flags"
          value={row.communityFitFlags.length > 0 ? row.communityFitFlags.join(", ") : null}
        />
        <Note
          label="Catatan status"
          value={row.reasonLabel || row.needsReviewReason || row.rejectedReason || row.bannedReason}
        />
      </div>
    </article>
  );
}

function getActionsForSection(section: SectionId, row: VerificationProfile) {
  if (section === "update") {
    return [
      { label: "Needs Review", action: "needs_review" as const },
      { label: "Ban", action: "ban" as const },
    ];
  }
  if (section === "pending") {
    const actions: Array<{
      label: string;
      action: "approve" | "needs_review" | "reject" | "ban";
    }> = [
      { label: "Needs Review", action: "needs_review" as const },
      { label: "Reject", action: "reject" as const },
      { label: "Ban", action: "ban" as const },
    ];
    if (row.approvable) actions.unshift({ label: "Approve", action: "approve" as const });
    return actions;
  }
  if (section === "needs") {
    const actions: Array<{
      label: string;
      action: "approve" | "needs_review" | "reject" | "ban" | "restore_pending";
    }> = [
      { label: "Reject", action: "reject" as const },
      { label: "Ban", action: "ban" as const },
    ];
    if (row.approvable) actions.unshift({ label: "Approve", action: "approve" as const });
    if (row.missingRequiredFields.length === 0) {
      actions.splice(row.approvable ? 1 : 0, 0, {
        label: "Restore Pending",
        action: "restore_pending" as const,
      });
    }
    return actions;
  }
  if (section === "verified") {
    return [
      { label: "Needs Review", action: "needs_review" as const },
      { label: "Ban", action: "ban" as const },
    ];
  }
  if (section === "rejected") {
    const actions: Array<{
      label: string;
      action: "approve" | "needs_review" | "reject" | "ban" | "restore_pending";
    }> = [{ label: "Ban", action: "ban" as const }];
    if (row.missingRequiredFields.length === 0) {
      actions.unshift({ label: "Restore Pending", action: "restore_pending" as const });
    }
    return actions;
  }
  if (section === "banned" && row.memberStatus === "banned") {
    return [{ label: "Restore Pending", action: "restore_pending" as const }];
  }
  return [];
}

function VerificationLoadingState({ authLoading }: { authLoading: boolean }) {
  return (
    <div className="mt-4 space-y-3" aria-busy="true">
      <p className="text-sm text-[var(--ink-muted)]">
        {authLoading ? "Menunggu sesi admin..." : "Sedang memuat data verifikasi..."}
      </p>
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
        <div className="h-4 w-48 animate-pulse rounded bg-[var(--line)]" />
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <div className="h-3 animate-pulse rounded bg-[var(--line)]" />
          <div className="h-3 animate-pulse rounded bg-[var(--line)]" />
          <div className="h-3 animate-pulse rounded bg-[var(--line)]" />
          <div className="h-3 animate-pulse rounded bg-[var(--line)]" />
        </div>
      </div>
    </div>
  );
}

function SearchEmptyState({
  keyword,
  onClearSearch,
}: {
  keyword: string;
  onClearSearch: () => void;
}) {
  return (
    <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm text-[var(--ink-secondary)]">
      <p>Tidak ada member yang cocok dengan “{keyword}” di kategori ini.</p>
      <button type="button" onClick={onClearSearch} className="soft-button-secondary mt-3 text-xs">
        Hapus pencarian
      </button>
    </div>
  );
}

function SearchErrorState({
  searchActive,
  retrying,
  onRetry,
  onClearSearch,
}: {
  searchActive: boolean;
  retrying: boolean;
  onRetry: () => void;
  onClearSearch: () => void;
}) {
  return (
    <div className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">
      <p>
        {searchActive
          ? "Pencarian member gagal dimuat. Coba lagi atau hapus pencarian."
          : "Data bucket member gagal dimuat. Coba lagi."}
      </p>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          disabled={retrying}
          onClick={onRetry}
          className="soft-button-secondary text-xs disabled:opacity-50"
        >
          {retrying ? "Mencoba..." : "Coba Lagi"}
        </button>
        {searchActive ? (
          <button type="button" onClick={onClearSearch} className="soft-button-secondary text-xs">
            Hapus pencarian
          </button>
        ) : null}
      </div>
    </div>
  );
}

function CountErrorState({ retrying, onRetry }: { retrying: boolean; onRetry: () => void }) {
  return (
    <div className="mt-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-900">
      <p>Ringkasan verifikasi gagal dimuat.</p>
      <button
        type="button"
        disabled={retrying}
        onClick={onRetry}
        className="soft-button-secondary mt-2 text-xs disabled:opacity-50"
      >
        {retrying ? "Mencoba..." : "Coba Lagi"}
      </button>
    </div>
  );
}

function LegacyRolloutPanel({
  report,
  diagnostics,
  needsUpdateCount,
  busy,
  onBulkVerify,
}: {
  report: RolloutReport | null;
  diagnostics: VerificationDashboard["diagnostics"];
  needsUpdateCount: number;
  busy: boolean;
  onBulkVerify: () => void;
}) {
  if (!report) {
    return (
      <div className="mt-4 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm text-[var(--ink-muted)]">
        Rollout report belum tersedia.
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="max-w-3xl">
          <p className="font-bold">Legacy rollout diagnostics</p>
          <p className="mt-1 leading-relaxed">
            {report.profilesWithoutMemberStatus > 0
              ? `${report.profilesWithoutMemberStatus} profile belum punya memberStatus. Default path sekarang minta member update form terbaru dulu sebelum masuk Pending Review.`
              : "Semua profile sudah punya memberStatus atau tidak ada legacy row yang perlu ditindaklanjuti."}
          </p>
        </div>
        <button
          type="button"
          onClick={onBulkVerify}
          disabled={busy || report.eligibleForBulkVerify <= 0}
          className="soft-button-secondary bg-white text-xs disabled:opacity-50"
        >
          {busy ? "Verifying..." : "Advanced: Bulk Verify Existing Members"}
        </button>
      </div>
      <p className="mt-3 rounded-lg border border-amber-300 bg-white/70 px-3 py-2 font-semibold">
        Gunakan hanya kalau admin yakin data lama sudah valid dan tidak perlu update ulang.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
        <RolloutStat label="Total profiles" value={report.totalProfiles} />
        <RolloutStat label="With memberStatus" value={report.profilesWithMemberStatus} />
        <RolloutStat label="Without memberStatus" value={report.profilesWithoutMemberStatus} />
        <RolloutStat label="Needs Update bucket" value={needsUpdateCount} />
        <RolloutStat label="Eligible bulk verify" value={report.eligibleForBulkVerify} />
        <RolloutStat label="Skipped blocked" value={report.excludedBlocked} />
        <RolloutStat label="Skipped incomplete" value={report.excludedIncomplete} />
        <RolloutStat label="Already statused" value={report.profilesWithMemberStatus} />
        <RolloutStat label="Already verified" value={report.alreadyVerified} />
      </div>
      <div className="mt-3 grid gap-1.5 text-[11px] text-amber-900 sm:grid-cols-2">
        <p>
          Rejected/banned/needs review: <strong>{report.alreadyRejectedBannedNeedsReview}</strong>
        </p>
        <p>
          Legacy fallback active: <strong>{report.legacyFallbackActive ? "yes" : "no"}</strong>
        </p>
      </div>
      {report.profilesWithoutMemberStatus > 0 ? (
        <p className="mt-3 rounded-lg border border-amber-300 bg-white/70 px-3 py-2 font-semibold">
          Warning: the bulk action still requires typing VERIFY EXISTING PLP MEMBERS and will never
          run automatically.
        </p>
      ) : null}
      {diagnostics ? <VerificationDiagnosticsPanel diagnostics={diagnostics} /> : null}
    </div>
  );
}

function VerificationDiagnosticsPanel({
  diagnostics,
}: {
  diagnostics: NonNullable<VerificationDashboard["diagnostics"]>;
}) {
  return (
    <div className="mt-4 rounded-lg border border-amber-200 bg-white/80 p-3">
      <p className="font-bold">Diagnostics</p>
      <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
        <RolloutStat label="Signed-in source count" value={diagnostics.totalSignedUsers} />
        <RolloutStat label="Total profiles" value={diagnostics.totalProfiles} />
        <RolloutStat label="Bucket sum" value={diagnostics.bucketSum} />
        <RolloutStat label="Overlap warnings" value={diagnostics.overlapCount} />
        <RolloutStat label="Signed + profile" value={diagnostics.signedUsersWithProfile} />
        <RolloutStat label="Signed no profile" value={diagnostics.signedUsersWithoutProfile} />
        <RolloutStat label="Profiles not signed" value={diagnostics.profilesNotInSignedUsers} />
        <RolloutStat label="Duplicate buckets" value={diagnostics.duplicateProfileBucketCount} />
      </div>
      <div className="mt-3 space-y-1 text-[11px] leading-relaxed text-amber-900">
        <p>Dashboard Signed-in Users: {diagnostics.sources.dashboardSignedInUsers}</p>
        <p>Dashboard Landing Review Pending: {diagnostics.sources.dashboardPendingApproval}</p>
        <p>Member Verification: {diagnostics.sources.memberVerification}</p>
      </div>
    </div>
  );
}

function StatusAction({
  label,
  disabled,
  onClick,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="soft-button-secondary px-2.5 py-1.5 text-[11px] disabled:opacity-50"
    >
      {disabled ? "..." : label}
    </button>
  );
}

function VerificationStatusBadge({
  status,
  blocked,
}: {
  status: VerificationStatus;
  blocked: boolean;
}) {
  const cls =
    status === "verified_member"
      ? "bg-emerald-500/15 text-emerald-700"
      : status === "pending_review" || status === "needs_review"
        ? "bg-amber-500/15 text-amber-700"
        : status === "needs_update"
          ? "bg-sky-500/15 text-sky-700"
          : "bg-rose-500/15 text-rose-700";
  return (
    <span className={"rounded-full px-2 py-0.5 text-[10px] font-semibold " + cls}>
      {blocked ? "blocked / " : ""}
      {status.replace(/_/g, " ")}
    </span>
  );
}

function formatBucketLabel(status: VerificationStatus) {
  const labels: Record<VerificationStatus, string> = {
    needs_update: "Needs Update",
    pending_review: "Pending Review",
    needs_review: "Needs Review",
    verified_member: "Verified Members",
    rejected: "Rejected",
    banned: "Banned",
  };
  return labels[status];
}

function formatCurrentMemberStatus(row: VerificationProfile) {
  return row.currentMemberStatus ? row.currentMemberStatus.replace(/_/g, " ") : "none";
}

function describeBucketReason(row: VerificationProfile) {
  return row.reasonLabel || "Data verifikasi butuh tindak lanjut admin.";
}

function describeNextAction(row: VerificationProfile) {
  return row.nextAction || "Tinjau status member lalu lanjutkan tindakan admin yang sesuai.";
}

function describeProfileSource(row: VerificationProfile) {
  if (row.bucket !== "needs_update") return "Profile";
  return row.currentMemberStatus === null ? "Legacy / no memberStatus" : "Profile perlu update";
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "emerald" | "amber" | "sky" | "rose";
}) {
  const toneClass =
    tone === "emerald"
      ? "text-emerald-600"
      : tone === "amber"
        ? "text-amber-600"
        : tone === "sky"
          ? "text-sky-600"
          : tone === "rose"
            ? "text-rose-600"
            : "text-[var(--ink)]";
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-3 py-2">
      <p className="text-[10px] tracking-wider text-[var(--ink-muted)] uppercase">{label}</p>
      <p className={"text-lg font-bold " + toneClass}>{value}</p>
    </div>
  );
}

function RolloutStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-amber-200 bg-white/70 px-3 py-2">
      <p className="text-[10px] tracking-wider text-amber-800 uppercase">{label}</p>
      <p className="mt-0.5 text-base font-bold text-amber-950">{value}</p>
    </div>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[10px] tracking-wider text-[var(--ink-muted)] uppercase">{label}</p>
      <p className="mt-0.5 font-medium text-[var(--ink)]">{value}</p>
    </div>
  );
}

function formatUpdateValue(value: unknown): string {
  if (value === undefined || value === null || value === "") return "-";
  if (typeof value === "boolean") return value ? "Ya" : "Tidak";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "-";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
}

function Note({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="rounded-lg border border-[var(--line)] bg-[var(--surface)] p-3 text-[var(--ink-secondary)]">
      <span className="font-semibold text-[var(--ink)]">{label}: </span>
      {value || "-"}
    </div>
  );
}

function formatVerificationTs(value: number | null): string {
  if (!value) return "-";
  return new Date(value).toLocaleString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
