import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";
import {
  countAdminReviews,
  filterAdminReviews,
  normalizeAdminStatus,
  type PublicReviewAdminStatus,
} from "@/lib/public-review-admin";
import {
  getSupabaseDevRoomsEnvFromVite,
  isSupabaseDevPublicReviewsEnabled,
} from "@/lib/plp-supabase-dev-config";
import {
  listSupabaseDevPublicReviewsAdmin,
  setSupabaseDevPublicReviewRoleLabel,
  setSupabaseDevPublicReviewStatus,
  setSupabaseDevPublicReviewVisibility,
  setSupabaseDevReviewerModerationStatus,
  subscribeToSupabaseDevPublicReviewsSignal,
} from "@/lib/plp-supabase-public-review-admin";
import type { PublicReviewAdminRow, ReviewStatusMutationTarget } from "./types";

export function useSupabaseReviewApproval(adminToken: string | null, enabled: boolean) {
  const env = useMemo(() => getSupabaseDevRoomsEnvFromVite(), []);
  const [reviews, setReviews] = useState<PublicReviewAdminRow[] | undefined>();
  const [error, setError] = useState<unknown>();
  const requestId = useRef(0);
  const [reviewFilter, setReviewFilter] = useState<PublicReviewAdminStatus | "all">("all");

  const refresh = useCallback(async () => {
    if (!enabled || !adminToken || !isSupabaseDevPublicReviewsEnabled(env)) return undefined;
    const currentRequest = ++requestId.current;
    try {
      const rows = await listSupabaseDevPublicReviewsAdmin(env, adminToken);
      if (currentRequest === requestId.current) {
        setReviews(rows);
        setError(undefined);
      }
      return rows;
    } catch (caught) {
      if (currentRequest === requestId.current) setError(caught);
      throw caught;
    }
  }, [adminToken, enabled, env]);

  useEffect(() => {
    if (!enabled || !adminToken || !isSupabaseDevPublicReviewsEnabled(env)) {
      setReviews(undefined);
      setError(undefined);
      return;
    }
    void refresh().catch(() => {});
    const dispose = subscribeToSupabaseDevPublicReviewsSignal(env, () => {
      void refresh().catch(() => {});
    });
    return () => {
      requestId.current += 1;
      dispose?.();
    };
  }, [adminToken, enabled, env, refresh]);

  if (error) throw error;

  const reviewCounts = useMemo(() => countAdminReviews(reviews ?? []), [reviews]);
  const sortedReviews = useMemo(
    () => filterAdminReviews(reviews ?? [], reviewFilter),
    [reviews, reviewFilter],
  );
  const getReviewId = (review: PublicReviewAdminRow) => review.reviewId ?? review.id ?? review._id;

  useEffect(() => {
    if (!reviews) return;
    const invalidReviews = reviews.filter((review) => normalizeAdminStatus(review) === "unknown");
    if (invalidReviews.length) {
      console.warn(
        "[review-approval] unknown Supabase adminStatus payload",
        invalidReviews.map((review) => ({ reviewId: getReviewId(review), status: review.status })),
      );
    }
  }, [reviews]);

  function logError(operation: string, reviewId: string, caught: unknown) {
    console.error("[review-approval] Supabase mutation failed", {
      operation,
      reviewId,
      message: caught instanceof Error ? caught.message : String(caught),
    });
  }

  async function updateReviewStatus(reviewId: string, status: ReviewStatusMutationTarget) {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    try {
      const result = await setSupabaseDevPublicReviewStatus(env, adminToken, reviewId, status);
      if (result.ok !== true || result.reviewId !== reviewId || result.adminStatus !== status) {
        throw new Error("Mutation selesai tapi status review tidak berubah.");
      }
      const rows = await refresh();
      if (rows?.find((row) => getReviewId(row) === reviewId)?.adminStatus !== status) {
        throw new Error("Status review belum terbaca kembali dari Supabase.");
      }
      toast.success(status === "approved" ? "Review di-approve." : "Status review diubah.");
    } catch (caught) {
      logError("setStatus", reviewId, caught);
      toast.error(extractErrorMessage(caught, "Gagal update status review."));
    }
  }

  async function updateReviewVisibility(reviewId: string, isVisible: boolean) {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    try {
      const result = await setSupabaseDevPublicReviewVisibility(
        env,
        adminToken,
        reviewId,
        isVisible,
      );
      if (result.reviewId !== reviewId || result.isVisible !== isVisible) {
        throw new Error("Mutation selesai tapi visibility review tidak berubah.");
      }
      const rows = await refresh();
      if (rows?.find((row) => getReviewId(row) === reviewId)?.isVisible !== isVisible) {
        throw new Error("Visibility review belum terbaca kembali dari Supabase.");
      }
      toast.success(isVisible ? "Review ditampilkan di landing." : "Review disembunyikan.");
    } catch (caught) {
      logError("setVisibility", reviewId, caught);
      toast.error(extractErrorMessage(caught, "Gagal update visibility review."));
    }
  }

  async function updateReviewRoleLabel(reviewId: string, roleLabel: string) {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    try {
      const result = await setSupabaseDevPublicReviewRoleLabel(
        env,
        adminToken,
        reviewId,
        roleLabel,
      );
      if (result.reviewId !== reviewId || result.roleLabel !== roleLabel) {
        throw new Error("Mutation selesai tapi role label review tidak berubah.");
      }
      const rows = await refresh();
      if (rows?.find((row) => getReviewId(row) === reviewId)?.roleLabel !== roleLabel) {
        throw new Error("Role label review belum terbaca kembali dari Supabase.");
      }
      toast.success("Role label review diubah.");
    } catch (caught) {
      logError("setRoleLabel", reviewId, caught);
      toast.error(extractErrorMessage(caught, "Gagal update role label review."));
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
      const result = await setSupabaseDevReviewerModerationStatus(
        env,
        adminToken,
        reviewId,
        moderationStatus,
      );
      if (
        moderationStatus === "blocked" &&
        (result.ok !== true ||
          result.adminStatus !== "blocked" ||
          result.sourceReviewId !== reviewId ||
          !result.affectedReviewIds?.includes(reviewId))
      )
        throw new Error("Mutation selesai tapi review belum masuk status blocked.");
      const rows = await refresh();
      const current = rows?.find((row) => getReviewId(row) === reviewId);
      if (moderationStatus === "blocked" && current?.adminStatus !== "blocked") {
        throw new Error("Status block belum terbaca kembali dari Supabase.");
      }
      if (moderationStatus === "normal" && current?.adminStatus === "blocked") {
        throw new Error("Review masih terblokir setelah perubahan status user.");
      }
      toast.success(
        moderationStatus === "blocked"
          ? "User diblokir dari panel moderasi."
          : "Status moderasi user diubah.",
      );
    } catch (caught) {
      logError("setReviewerModerationStatus", reviewId, caught);
      toast.error(extractErrorMessage(caught, "Gagal update status moderasi user."));
    }
  }

  return {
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
  };
}
