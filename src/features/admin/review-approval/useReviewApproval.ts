import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";
import {
  countAdminReviews,
  filterAdminReviews,
  normalizeAdminStatus,
  type PublicReviewAdminStatus,
} from "@/lib/public-review-admin";
import type {
  PublicReviewAdminRow,
  ReviewMutationResult,
  ReviewStatusOverride,
  ReviewStatusMutationTarget,
} from "./types";

export function useReviewApproval(adminToken: string | null, enabled: boolean) {
  const reviews = useQuery(
    anyApi.publicReviews.listForAdmin,
    adminToken && enabled ? { adminToken } : "skip",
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
    if (!enabled || !reviews) return;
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
  }, [reviews, enabled]);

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

  return {
    reviews, reviewCounts, sortedReviews, reviewFilter, setReviewFilter,
    getReviewId, updateReviewStatus, updateReviewVisibility,
    updateReviewRoleLabel, updateReviewerModeration,
  };
}
