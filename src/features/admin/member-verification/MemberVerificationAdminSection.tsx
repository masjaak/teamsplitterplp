import { useQuery } from "convex/react";
import { Search, ShieldCheck } from "lucide-react";
import { api } from "../../../../convex/_generated/api";
import { getAdminToken } from "@/lib/admin-auth";
import { hasAdminCapability, type AdminAccessSnapshot } from "@/lib/admin-access-state";
import { CommunityInviteNeedsReviewTools } from "./CommunityInviteNeedsReviewTools";
import { useMemberVerificationRows } from "./useMemberVerificationRows";
import { useMemberVerificationActions } from "./useMemberVerificationActions";
import { ProfileUpdateRequestCard, VerificationProfileCard } from "./VerificationProfileCards";
import { VerificationLoadingState, SearchEmptyState, SearchErrorState, CountErrorState, Stat } from "./VerificationQueryStates";
import { LegacyRolloutPanel } from "./VerificationRolloutPanel";
import type { SectionId, VerificationProfile, VerificationProfileUpdateRequest } from "./memberVerificationState";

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
  const adminAccess = useQuery(
    api.auth.getCurrentAdminAccess,
    adminToken ? { adminToken } : "skip",
  ) as AdminAccessSnapshot | null | undefined;
  const canDeleteMember = hasAdminCapability(adminAccess, "member_delete");
  const {
    search, setSearch, section, setSection, debouncedSearch, globalCounts, lifecycle,
    result, activeRows, bodyIsLoading, bodyHasError, rowsAreRenderable, pageResult, nextCursor,
    retryingCounts, retryingRows, retryCountsQuery, retryRows, clearSearch, loadMore,
  } = useMemberVerificationRows(adminToken, initialSection);
  const { busyId, runAction, runUpdateAction, runMembershipAction, runDeleteMember, handleBulkVerifyExistingProfiles } =
    useMemberVerificationActions(result, adminToken);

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
              canDeleteMember={canDeleteMember}
              onAction={runAction}
              onMembershipAction={runMembershipAction}
              onDeleteMember={runDeleteMember}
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
              canDeleteMember={canDeleteMember}
              onAction={runAction}
              onMembershipAction={runMembershipAction}
              onDeleteMember={runDeleteMember}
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
