import { AdminNote, AdminPageHeader } from "@/features/admin/shared/AdminPage";
import { getAdminToken } from "@/lib/admin-auth";
import { CommunityInviteNeedsReviewTools } from "./CommunityInviteNeedsReviewTools";
import { useMemberVerificationRows } from "./useMemberVerificationRows";
import { useMemberVerificationActions } from "./useMemberVerificationActions";
import { ProfileUpdateRequestCard, VerificationProfileCard } from "./VerificationProfileCards";
import {
  VerificationLoadingState,
  SearchEmptyState,
  SearchErrorState,
  CountErrorState,
  Stat,
} from "./VerificationQueryStates";
import { LegacyRolloutPanel } from "./VerificationRolloutPanel";
import type {
  SectionId,
  VerificationProfile,
  VerificationProfileUpdateRequest,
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
  { id: "diagnostics", label: "Legacy diagnostics", empty: "" },
];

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
  const {
    search,
    setSearch,
    section,
    setSection,
    debouncedSearch,
    globalCounts,
    lifecycle,
    result,
    activeRows,
    bodyIsLoading,
    bodyHasError,
    rowsAreRenderable,
    pageResult,
    nextCursor,
    retryingCounts,
    retryingRows,
    retryCountsQuery,
    retryRows,
    clearSearch,
    loadMore,
  } = useMemberVerificationRows(adminToken, initialSection);
  const {
    busyId,
    runAction,
    runUpdateAction,
    runMembershipAction,
    handleBulkVerifyExistingProfiles,
  } = useMemberVerificationActions(result);

  return (
    <section className="space-y-6 font-['PLP_Member_Interface']">
      <AdminPageHeader
        title="Verifikasi member"
        description="Kurasi onboarding member baru sebelum akses room dan fitur internal dibuka."
      />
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

      <div className="grid gap-3 md:grid-cols-2">
        <label className="grid gap-1.5">
          <span className="text-sm font-semibold text-[var(--ink)]">Cari</span>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari nama, nickname, ID MLBB, Discord, atau WhatsApp..."
            className="soft-input w-full"
          />
        </label>
        <label className="grid gap-1.5">
          <span className="text-sm font-semibold text-[var(--ink)]">Status member</span>
          <select
            value={section}
            onChange={(event) => setSection(event.target.value as SectionId)}
            className="soft-input w-full"
          >
            {SECTIONS.map((item) => (
              <option key={item.id} value={item.id}>
                {item.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <section
        aria-label="Daftar member"
        className="border-y border-[var(--line)] bg-[var(--surface)] [&>p]:px-4 [&>p]:pb-4"
      >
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
          <p className="mt-4 text-sm text-[var(--ink-muted)]">
            Belum ada member pada kategori ini.
          </p>
        ) : null}

        {!bodyIsLoading &&
        !bodyHasError &&
        rowsAreRenderable &&
        result &&
        section === "updates" &&
        activeRows.length > 0 ? (
          <div className="space-y-3 p-4">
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
                onMembershipAction={runMembershipAction}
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
          <div>
            {(activeRows as VerificationProfile[]).map((row) => (
              <VerificationProfileCard
                key={row.profileId}
                row={row}
                section={section}
                busy={busyId === row.profileId}
                onAction={runAction}
                onMembershipAction={runMembershipAction}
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

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setSection("needs")}
          aria-pressed={section === "needs"}
          className="soft-button-secondary min-h-12 max-sm:w-full"
        >
          Undangan &amp; klaim
        </button>
        <button
          type="button"
          onClick={() => setSection("diagnostics")}
          aria-pressed={section === "diagnostics"}
          className="soft-button-secondary min-h-12 max-sm:w-full"
        >
          Legacy diagnostics
        </button>
      </div>
      <AdminNote title="Keputusan admin">
        Tinjau ulang jika data member berubah sebelum menyetujui.
      </AdminNote>
    </section>
  );
}
