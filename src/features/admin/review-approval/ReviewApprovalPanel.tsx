import { Ban, Check, Eye, EyeOff, ShieldAlert, X } from "lucide-react";
import {
  normalizeAdminStatus,
  type PublicReviewAdminStatus,
  type PublicReviewAdminStatusOrUnknown,
} from "@/lib/public-review-admin";
import { PUBLIC_REVIEW_ROLE_LABELS } from "@/lib/publicReviewRoles";
import type { useReviewApproval } from "./useReviewApproval";

export function ReviewApprovalPanel({ state }: { state: ReturnType<typeof useReviewApproval> }) {
  const {
    reviews, reviewCounts, sortedReviews, reviewFilter, setReviewFilter,
    getReviewId, updateReviewStatus, updateReviewVisibility,
    updateReviewRoleLabel, updateReviewerModeration,
  } = state;
  return (
  <div className="mt-5 space-y-3">
    <div className="flex items-center justify-between gap-3">
      <h3 className="text-base font-bold text-[var(--ink)]">Review Approval</h3>
      <span className="text-xs text-[var(--ink-muted)]">
        {reviews
          ? `${reviewCounts.pending} pending · ${reviewCounts.securityFlagged} security flagged · ${reviewCounts.approved} approved`
          : "Loading..."}
      </span>
    </div>

    <div className="flex flex-wrap gap-2">
      {[
        ["all", "Semua"],
        ["pending", `Pending (${reviewCounts.pending})`],
        ["security_flagged", `Security Flagged (${reviewCounts.securityFlagged})`],
        ["approved", `Approved (${reviewCounts.approved})`],
        ["rejected", `Rejected (${reviewCounts.rejected})`],
        ["blocked", `Blocked (${reviewCounts.blocked})`],
      ].map(([value, label]) => (
        <button
          key={value}
          type="button"
          onClick={() => setReviewFilter(value as PublicReviewAdminStatus | "all")}
          className={`rounded-full border px-3 py-1 text-xs font-semibold ${
            reviewFilter === value
              ? "border-[var(--ink)] bg-[var(--ink)] text-white"
              : "border-[var(--line)] bg-[var(--surface-frame)] text-[var(--ink-secondary)]"
          }`}
        >
          {label}
        </button>
      ))}
    </div>

    {reviewCounts.pending > 0 ? (
      <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 p-4 text-sm font-semibold text-amber-800">
        Review baru menunggu approval. {reviewCounts.pending} review pending.
      </div>
    ) : null}

    <div className="max-h-[720px] space-y-3 overflow-y-auto pr-1">
      {reviews === undefined ? (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm text-[var(--ink-secondary)]">
          Memuat review...
        </div>
      ) : reviews.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--surface-frame)] p-5 text-sm text-[var(--ink-muted)]">
          Belum ada review pending. Review yang disetujui akan tampil otomatis di landing
          page.
        </div>
      ) : (
        sortedReviews.map((review) => {
          const adminStatus = normalizeAdminStatus(review);
          const isSecurityFlagged = adminStatus === "security_flagged";
          const reviewId = getReviewId(review);
          return (
            <article
              key={reviewId}
              className={`rounded-2xl border p-4 ${
                isSecurityFlagged
                  ? "border-rose-500/35 bg-rose-500/10"
                  : "border-[var(--line)] bg-[var(--surface-frame)]"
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
                    <p className="truncate text-sm font-normal text-[var(--ink)]">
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
              <label className="mt-3 block">
                <span className="text-[11px] font-bold tracking-wide text-[var(--ink-muted)] uppercase">
                  Role label
                </span>
                <select
                  value={
                    PUBLIC_REVIEW_ROLE_LABELS.includes(
                      review.roleLabel as (typeof PUBLIC_REVIEW_ROLE_LABELS)[number],
                    )
                      ? review.roleLabel
                      : ""
                  }
                  onChange={(event) =>
                    event.target.value
                      ? void updateReviewRoleLabel(review._id, event.target.value)
                      : undefined
                  }
                  className="mt-1 min-h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)]"
                >
                  {PUBLIC_REVIEW_ROLE_LABELS.includes(
                    review.roleLabel as (typeof PUBLIC_REVIEW_ROLE_LABELS)[number],
                  ) ? null : (
                    <option value="">{review.roleLabel} (legacy)</option>
                  )}
                  {PUBLIC_REVIEW_ROLE_LABELS.map((label) => (
                    <option key={label} value={label}>
                      {label}
                    </option>
                  ))}
                </select>
              </label>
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
              <div className="mt-3 grid grid-cols-2 gap-2">
                {isSecurityFlagged ? (
                  <button
                    type="button"
                    onClick={() => void updateReviewerModeration(reviewId, "blocked")}
                    className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 text-xs font-semibold text-rose-700"
                  >
                    <Ban className="h-3.5 w-3.5" />
                    Block User
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void updateReviewStatus(reviewId, "approved")}
                    disabled={adminStatus === "approved" || adminStatus === "blocked"}
                    className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-700 disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    Approve
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void updateReviewStatus(reviewId, "rejected")}
                  disabled={adminStatus === "rejected" || adminStatus === "blocked"}
                  className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 text-xs font-semibold text-rose-700 disabled:opacity-50"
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
