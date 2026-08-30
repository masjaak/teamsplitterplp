import { detectSuspiciousUserText } from "@/lib/securityText";

export type PublicReview = {
  displayName: string;
  username?: string;
  avatarUrl?: string;
  roleLabel: string;
  reviewText: string;
  createdAt?: number;
};

export type ReviewMotionState = "auto" | "paused" | "reduced";
export type ReviewMotionEvent = "pause" | "resume" | "reduce" | "restore";

export function transitionReviewMotion(
  state: ReviewMotionState,
  event: ReviewMotionEvent,
): ReviewMotionState {
  switch (event) {
    case "pause":
      return state === "reduced" ? "reduced" : "paused";
    case "resume":
      return state === "reduced" ? "reduced" : "auto";
    case "reduce":
      return "reduced";
    case "restore":
      return "auto";
  }
}

export function buildLandingReviews(
  reviews: PublicReview[] | undefined,
  loading = false,
): PublicReview[] {
  if (loading) return [];
  return (reviews ?? []).filter((review) => {
    if (!review.reviewText || !(review.username || review.displayName) || !review.roleLabel) {
      return false;
    }
    return ![review.reviewText, review.displayName, review.username ?? "", review.roleLabel].some(
      (value) => detectSuspiciousUserText(value).suspicious,
    );
  });
}
