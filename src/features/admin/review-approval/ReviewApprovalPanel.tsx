import { Ban, Check, Eye, EyeOff, ShieldAlert, X } from "lucide-react";
import { useState } from "react";
import { Input } from "@/components/ui/input";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import {
  normalizeAdminStatus,
  type PublicReviewAdminStatus,
  type PublicReviewAdminStatusOrUnknown,
} from "@/lib/public-review-admin";
import { PUBLIC_REVIEW_ROLE_LABELS } from "@/lib/publicReviewRoles";
import type { useReviewApproval } from "./useReviewApproval";

export function ReviewApprovalPanel({ state }: { state: ReturnType<typeof useReviewApproval> }) {
  const {
    reviews,
    reviewCounts,
    sortedReviews,
    reviewFilter,
    setReviewFilter,
    getReviewId,
    updateReviewStatus,
    updateReviewVisibility,
    updateReviewRoleLabel,
    updateReviewerModeration,
  } = state;
  const [search, setSearch] = useState("");
  const term = search.trim().toLocaleLowerCase("id");
  const visibleReviews = sortedReviews.filter((review) =>
    [review.displayName, review.publicTag, review.username, review.reviewText].some((value) =>
      value?.toLocaleLowerCase("id").includes(term),
    ),
  );
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm font-semibold">
          Cari review
          <Input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Nama, username, atau isi review"
            className="soft-input"
          />
        </label>
        <div className="grid gap-1.5 text-sm font-semibold">
          <span id="review-status-label">Status review</span>
          <SoftSelect
            value={reviewFilter}
            onValueChange={(value) => setReviewFilter(value as PublicReviewAdminStatus | "all")}
            ariaLabel="Status review"
          >
            {[
              ["all", "Semua"],
              ["pending", `Pending (${reviewCounts.pending})`],
              ["security_flagged", `Security Flagged (${reviewCounts.securityFlagged})`],
              ["approved", `Approved (${reviewCounts.approved})`],
              ["rejected", `Rejected (${reviewCounts.rejected})`],
              ["blocked", `Blocked (${reviewCounts.blocked})`],
            ].map(([value, label]) => (
              <SoftSelectItem key={value} value={value}>
                {label}
              </SoftSelectItem>
            ))}
          </SoftSelect>
        </div>
      </div>
      <p className="text-xs text-[var(--ink-muted)]">
        {reviews
          ? `${reviewCounts.pending} pending · ${reviewCounts.securityFlagged} security flagged · ${reviewCounts.approved} approved`
          : "Memuat review…"}
      </p>

      {reviewCounts.pending > 0 ? (
        <div className="rounded-md bg-[var(--surface-subtle)] p-4 text-sm font-semibold">
          Review baru menunggu approval. {reviewCounts.pending} review pending.
        </div>
      ) : null}

      <div className="space-y-6">
        {reviews === undefined ? (
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm text-[var(--ink-secondary)]">
            Memuat review...
          </div>
        ) : visibleReviews.length === 0 ? (
          <div
            role="status"
            className="border-y border-[var(--line)] py-6 text-sm text-[var(--ink-secondary)]"
          >
            {reviews.length === 0
              ? "Belum ada review."
              : "Tidak ada review yang cocok dengan pencarian dan status ini."}
          </div>
        ) : (
          visibleReviews.map((review) => {
            const adminStatus = normalizeAdminStatus(review);
            const isSecurityFlagged = adminStatus === "security_flagged";
            const reviewId = getReviewId(review);
            return (
              <article
                key={reviewId}
                className={`border-b border-[var(--line)] pb-6 ${
                  isSecurityFlagged ? "border-rose-500/35 bg-rose-500/10" : ""
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 items-start gap-3">
                    <div className="inline-flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--line)] bg-[var(--surface)] text-xs font-black text-[var(--ink-muted)]">
                      {review.avatarUrl ? (
                        <img
                          src={review.avatarUrl}
                          alt=""
                          className="h-full w-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        (review.publicTag ?? review.displayName).slice(0, 2).toUpperCase()
                      )}
                    </div>
                    <div className="min-w-0">
                      {isSecurityFlagged ? (
                        <span className="mb-2 inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-black tracking-wide text-rose-700">
                          <ShieldAlert className="h-3 w-3" />
                          SECURITY FLAGGED
                        </span>
                      ) : null}
                      <p className="break-words text-lg font-semibold text-[var(--ink)]">
                        {review.username ?? review.publicTag ?? review.displayName}
                      </p>
                      <p className="text-xs text-[var(--ink-muted)]">
                        {review.roleLabel}
                        {review.publicTag && review.publicTag !== review.displayName
                          ? ` · ${review.displayName}`
                          : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <StatusPill status={adminStatus} />
                    {adminStatus === "approved" ? (
                      <span className="text-[10px] font-semibold text-[var(--ink-muted)]">
                        {review.isVisible ? "Visible" : "Hidden"}
                      </span>
                    ) : null}
                  </div>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
                  "{review.reviewText}"
                </p>
                <div className="mt-4 grid gap-1.5">
                  <span
                    id={`review-role-${reviewId}`}
                    className="text-sm font-semibold text-[var(--ink)]"
                  >
                    Role label
                  </span>
                  <SoftSelect
                    value={
                      PUBLIC_REVIEW_ROLE_LABELS.includes(
                        review.roleLabel as (typeof PUBLIC_REVIEW_ROLE_LABELS)[number],
                      )
                        ? review.roleLabel
                        : "__legacy__"
                    }
                    onValueChange={(value) =>
                      value !== "__legacy__"
                        ? void updateReviewRoleLabel(review._id, value)
                        : undefined
                    }
                    ariaLabel={`Role label ${review.displayName}`}
                  >
                    {PUBLIC_REVIEW_ROLE_LABELS.includes(
                      review.roleLabel as (typeof PUBLIC_REVIEW_ROLE_LABELS)[number],
                    ) ? null : (
                      <SoftSelectItem value="__legacy__">
                        {review.roleLabel} (legacy)
                      </SoftSelectItem>
                    )}
                    {PUBLIC_REVIEW_ROLE_LABELS.map((label) => (
                      <SoftSelectItem key={label} value={label}>
                        {label}
                      </SoftSelectItem>
                    ))}
                  </SoftSelect>
                </div>
                {isSecurityFlagged ? (
                  <div className="mt-3 rounded-xl border border-rose-500/25 bg-white/60 p-3 text-xs text-rose-800">
                    <p className="font-bold">Reason</p>
                    <p className="mt-1">{review.securityReason ?? "Suspicious user text"}</p>
                  </div>
                ) : null}
                {adminStatus === "rejected" && review.rejectedReason ? (
                  <div className="mt-3 rounded-xl border border-rose-500/20 bg-white/60 p-3 text-xs text-rose-800">
                    <p className="font-bold">Rejected reason</p>
                    <p className="mt-1">{review.rejectedReason}</p>
                  </div>
                ) : null}
                {adminStatus === "blocked" && review.blockedReason ? (
                  <div className="mt-3 rounded-xl border border-zinc-500/20 bg-white/60 p-3 text-xs text-zinc-800">
                    <p className="font-bold">Blocked reason</p>
                    <p className="mt-1">{review.blockedReason}</p>
                  </div>
                ) : null}
                <div className="mt-3 grid gap-4 sm:max-w-52">
                  {isSecurityFlagged ? (
                    <button
                      type="button"
                      onClick={() => void updateReviewerModeration(reviewId, "blocked")}
                      className="soft-button-primary min-h-12 bg-[var(--destructive)] text-white"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      Block User
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void updateReviewStatus(reviewId, "approved")}
                      disabled={adminStatus === "approved" || adminStatus === "blocked"}
                      className="soft-button-primary min-h-12 disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Approve
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void updateReviewStatus(reviewId, "rejected")}
                    disabled={adminStatus === "rejected" || adminStatus === "blocked"}
                    className="soft-button-secondary min-h-12 !border-[var(--destructive)] !bg-[var(--destructive)] !text-white disabled:opacity-50"
                  >
                    <X className="h-3.5 w-3.5" />
                    Reject
                  </button>
                </div>
                {adminStatus === "approved" ? (
                  <button
                    type="button"
                    onClick={() => void updateReviewVisibility(review._id, !review.isVisible)}
                    className="mt-2 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)]"
                  >
                    {review.isVisible ? (
                      <EyeOff className="h-3.5 w-3.5" />
                    ) : (
                      <Eye className="h-3.5 w-3.5" />
                    )}
                    {review.isVisible ? "Hide dari Landing" : "Show di Landing"}
                  </button>
                ) : null}
              </article>
            );
          })
        )}
      </div>
      <aside className="rounded-md bg-[var(--surface-subtle)] p-4 text-sm">
        <p className="font-semibold">Status mengikuti server</p>
        <p className="mt-1">Perubahan status dan visibilitas diproses terpisah.</p>
      </aside>
    </div>
  );
}

function StatusPill({ status }: { status: PublicReviewAdminStatusOrUnknown }) {
  const className =
    status === "approved"
      ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700"
      : status === "rejected"
        ? "border-rose-500/25 bg-rose-500/10 text-rose-700"
        : status === "blocked"
          ? "border-zinc-500/25 bg-zinc-500/10 text-zinc-700"
          : status === "security_flagged"
            ? "border-rose-500/25 bg-rose-500/10 text-rose-700"
            : status === "unknown"
              ? "border-zinc-500/25 bg-zinc-500/10 text-zinc-700"
              : "border-amber-500/25 bg-amber-500/10 text-amber-700";

  return (
    <span
      className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase ${className}`}
    >
      {status === "unknown" ? "UNKNOWN" : status}
    </span>
  );
}
