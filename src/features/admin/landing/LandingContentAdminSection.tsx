import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { api } from "../../../../convex/_generated/api";
import { Ban, Check, Eye, EyeOff, ShieldAlert, X } from "lucide-react";
import { toast } from "sonner";
import { getAdminToken } from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";
import {
  countAdminReviews,
  filterAdminReviews,
  normalizeAdminStatus,
  type PublicReviewAdminStatus,
  type PublicReviewAdminStatusOrUnknown,
} from "@/lib/public-review-admin";
import { PUBLIC_REVIEW_ROLE_LABELS } from "@/lib/publicReviewRoles";
import { groupLandingAssets, type LandingContentView } from "./model";
import { LandingAssetsPanel } from "./components/LandingAssetsPanel";

type PublicReviewAdminRow = {
  _id: string;
  id?: string;
  reviewId?: string;
  displayName: string;
  username?: string;
  publicTag?: string;
  avatarUrl?: string;
  roleLabel: string;
  reviewText: string;
  consentPublic: boolean;
  status: "pending" | "approved" | "rejected" | "security_flagged" | "blocked";
  adminStatus: PublicReviewAdminStatus;
  isVisible: boolean;
  active?: boolean;
  securityFlagged?: boolean;
  securityReason?: string;
  rejectedReason?: string;
  blockedReason?: string;
  createdAt: number;
  moderatedAt?: number;
  approvedAt?: number;
  rejectedAt?: number;
  blockedAt?: number;
  updatedAt: number;
};

type ReviewMutationResult = {
  ok?: boolean;
  sourceReviewId?: string;
  reviewId?: string;
  adminStatus?: string;
  affectedReviewIds?: string[];
};

type ReviewStatusOverride = Partial<
  Pick<
    PublicReviewAdminRow,
    | "status"
    | "adminStatus"
    | "isVisible"
    | "active"
    | "securityFlagged"
    | "securityReason"
    | "rejectedReason"
    | "blockedReason"
    | "updatedAt"
  >
>;

type ReviewStatusMutationTarget = "pending" | "approved" | "rejected" | "security_flagged";

export function LandingContentAdminSection({
  view,
  onViewChange,
  showViewSwitcher = true,
}: {
  view: LandingContentView;
  onViewChange: (view: LandingContentView) => void;
  showViewSwitcher?: boolean;
}) {
  const adminToken = typeof window !== "undefined" ? getAdminToken() : null;
  const adminLandingData = useQuery(
    api.landingAssets.listAdmin,
    adminToken && view === "landing-assets" ? { adminToken } : "skip",
  );

  const assets = adminLandingData?.sections;
  const upcomingEventSlides = adminLandingData?.upcomingEventSlides ?? [];
  const upcomingEventInitialization = useQuery(
    api.landingAssets.getUpcomingEventInitializationStatus,
    adminToken && view === "landing-assets" ? { adminToken } : "skip",
  );
  const initializeUpcomingEventSlides = useMutation(api.landingAssets.initializeUpcomingEventSlides);
  const initializationRequestedRef = useRef(false);
  const reviews = useQuery(
    anyApi.publicReviews.listForAdmin,
    adminToken && view === "review-approval" ? { adminToken } : "skip",
  ) as PublicReviewAdminRow[] | undefined;
  const setReviewStatus = useMutation(anyApi.publicReviews.setStatus);
  const setReviewVisibility = useMutation(anyApi.publicReviews.setVisibility);
  const setReviewRoleLabel = useMutation(anyApi.publicReviews.setRoleLabel);
  const setReviewerModerationStatus = useMutation(anyApi.publicReviews.setReviewerModerationStatus);
  const [reviewFilter, setReviewFilter] = useState<PublicReviewAdminStatus | "all">("all");
  const [reviewOverrides, setReviewOverrides] = useState<Record<string, ReviewStatusOverride>>({});

  const effectiveReviews = useMemo(() => {
    return (reviews ?? []).map((review) => {
      const reviewId = review.reviewId ?? review.id ?? review._id;
      const override = reviewOverrides[reviewId];
      return override ? { ...review, ...override } : review;
    });
  }, [reviewOverrides, reviews]);

  const reviewCounts = useMemo(() => {
    return countAdminReviews(effectiveReviews);
  }, [effectiveReviews]);

  const groupedAssets = useMemo(() => groupLandingAssets(assets), [assets]);

  useEffect(() => {
    if (
      !adminToken ||
      view !== "landing-assets" ||
      upcomingEventInitialization?.initialized !== false ||
      initializationRequestedRef.current
    ) {
      return;
    }
    initializationRequestedRef.current = true;
    void initializeUpcomingEventSlides({ adminToken }).catch((err) => {
      initializationRequestedRef.current = false;
      toast.error(extractErrorMessage(err, "Gagal menyiapkan slide Upcoming Event lama."));
    });
  }, [adminToken, initializeUpcomingEventSlides, upcomingEventInitialization, view]);

  const sortedReviews = useMemo(() => {
    return filterAdminReviews(effectiveReviews, reviewFilter);
  }, [effectiveReviews, reviewFilter]);

  function getReviewId(review: PublicReviewAdminRow) {
    return review.reviewId ?? review.id ?? review._id;
  }

  function applyReviewStatusOverride(
    reviewIds: readonly string[],
    adminStatus: PublicReviewAdminStatus,
  ) {
    const now = Date.now();
    setReviewOverrides((current) => {
      const next = { ...current };
      for (const reviewId of reviewIds) {
        next[reviewId] = {
          ...next[reviewId],
          adminStatus,
          status: adminStatus,
          updatedAt: now,
          ...(adminStatus === "approved"
            ? {
                isVisible: true,
                active: true,
                securityFlagged: false,
                securityReason: undefined,
                rejectedReason: undefined,
                blockedReason: undefined,
              }
            : {}),
          ...(adminStatus === "rejected"
            ? {
                isVisible: false,
                active: false,
                rejectedReason: next[reviewId]?.rejectedReason ?? "Rejected by moderation.",
              }
            : {}),
          ...(adminStatus === "blocked"
            ? {
                isVisible: false,
                active: false,
                blockedReason: next[reviewId]?.blockedReason ?? "Blocked by moderation.",
              }
            : {}),
        };
      }
      return next;
    });
  }

  function logReviewActionError(
    mutationName: "publicReviews.setStatus" | "publicReviews.setReviewerModerationStatus",
    args: Record<string, unknown>,
    err: unknown,
  ) {
    console.error("[review-approval] mutation failed", {
      mutationName,
      args,
      message: err instanceof Error ? err.message : String(err),
      error: err,
    });
  }

  useEffect(() => {
    if (view !== "review-approval" || !reviews) return;
    const invalidReviews = reviews.filter((review) => normalizeAdminStatus(review) === "unknown");
    if (invalidReviews.length === 0) return;
    console.warn(
      "[review-approval] unknown adminStatus payload",
      invalidReviews.map((review) => ({
        reviewId: review.reviewId ?? review.id ?? review._id,
        status: review.status,
        adminStatus: review.adminStatus,
        isVisible: review.isVisible,
        active: review.active,
        securityFlagged: review.securityFlagged,
        rejectedReason: review.rejectedReason,
        blockedReason: review.blockedReason,
      })),
    );
  }, [reviews, view]);

  async function updateReviewStatus(reviewId: string, status: ReviewStatusMutationTarget) {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    try {
      const result = (await setReviewStatus({
        adminToken,
        reviewId,
        status,
      })) as ReviewMutationResult;
      if (result.ok !== true || result.reviewId !== reviewId || result.adminStatus !== status) {
        throw new Error("Mutation selesai tapi status review tidak berubah.");
      }
      applyReviewStatusOverride([reviewId], status);
      toast.success(status === "approved" ? "Review di-approve." : "Status review diubah.");
    } catch (err) {
      logReviewActionError("publicReviews.setStatus", { reviewId, status }, err);
      toast.error(
        extractErrorMessage(
          err,
          status === "approved" ? "Gagal approve review." : "Gagal reject review.",
        ),
      );
    }
  }

  async function updateReviewVisibility(id: string, isVisible: boolean) {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    try {
      await setReviewVisibility({ adminToken, id, isVisible });
      toast.success(isVisible ? "Review ditampilkan di landing." : "Review disembunyikan.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal update visibility review."));
    }
  }

  async function updateReviewRoleLabel(id: string, roleLabel: string) {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    try {
      await setReviewRoleLabel({ adminToken, id, roleLabel });
      toast.success("Role label review diubah.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal update role label review."));
    }
  }

  async function updateReviewerModeration(
    reviewId: string,
    moderationStatus: "normal" | "security_review" | "blocked",
  ) {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    try {
      const result = (await setReviewerModerationStatus({
        adminToken,
        reviewId,
        moderationStatus,
      })) as ReviewMutationResult;
      if (
        moderationStatus === "blocked" &&
        (result.ok !== true ||
          result.adminStatus !== "blocked" ||
          result.sourceReviewId !== reviewId ||
          !result.affectedReviewIds?.includes(reviewId))
      ) {
        throw new Error("Mutation selesai tapi review belum masuk status blocked.");
      }
      if (moderationStatus === "blocked") {
        applyReviewStatusOverride(result.affectedReviewIds ?? [reviewId], "blocked");
      }
      toast.success(
        moderationStatus === "blocked"
          ? "User diblokir dari panel moderasi."
          : "Status moderasi user diubah.",
      );
    } catch (err) {
      logReviewActionError(
        "publicReviews.setReviewerModerationStatus",
        { reviewId, moderationStatus },
        err,
      );
      toast.error(
        extractErrorMessage(
          err,
          moderationStatus === "blocked"
            ? "Gagal block user."
            : "Gagal update status moderasi user.",
        ),
      );
    }
  }

  return (
    <section className="soft-card mb-6 p-5 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">{view === "landing-assets" ? "Settings" : "Komunikasi"}</p>
          <h2 className="mt-1 text-lg font-bold text-[var(--ink)]">
            {view === "landing-assets" ? "Landing Assets" : "Review Approval"}
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--ink-secondary)]">
            {view === "landing-assets"
              ? "Kelola visual dan copy pendek untuk public landing page."
              : "Approve, reject, dan atur review mana yang tampil di landing page."}
          </p>
        </div>
        {showViewSwitcher ? (
          <div className="flex flex-wrap gap-2 text-xs font-semibold text-[var(--ink-secondary)]">
            <button
              type="button"
              onClick={() => onViewChange("landing-assets")}
              className={`rounded-full border px-3 py-1 ${
                view === "landing-assets"
                  ? "border-[var(--ink)] bg-[var(--ink)] text-white"
                  : "border-[var(--line)] bg-[var(--surface-frame)]"
              }`}
            >
              Landing Assets
            </button>
            <button
              type="button"
              onClick={() => onViewChange("review-approval")}
              className={`rounded-full border px-3 py-1 ${
                view === "review-approval"
                  ? "border-[var(--ink)] bg-[var(--ink)] text-white"
                  : "border-[var(--line)] bg-[var(--surface-frame)]"
              }`}
            >
              Review Approval
              {reviewCounts.pending > 0 ? ` · ${reviewCounts.pending} pending` : ""}
            </button>
          </div>
        ) : null}
      </div>

      {view === "landing-assets" ? (
        <LandingAssetsPanel
          adminToken={adminToken}
          assets={assets}
          upcomingEventSlides={upcomingEventSlides}
          groupedAssets={groupedAssets}
          initializing={upcomingEventInitialization?.initialized === false}
        />
      ) : (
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
                          disabled={adminStatus === "approved"}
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
      )}
    </section>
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
