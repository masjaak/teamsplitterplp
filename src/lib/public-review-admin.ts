export type PublicReviewAdminStatus =
  | "pending"
  | "security_flagged"
  | "approved"
  | "rejected"
  | "blocked";

export type PublicReviewAdminLike = {
  adminStatus: PublicReviewAdminStatus;
  updatedAt: number;
};

export function countAdminReviews(rows: readonly PublicReviewAdminLike[]) {
  return {
    pending: rows.filter((row) => row.adminStatus === "pending").length,
    securityFlagged: rows.filter((row) => row.adminStatus === "security_flagged").length,
    approved: rows.filter((row) => row.adminStatus === "approved").length,
    rejected: rows.filter((row) => row.adminStatus === "rejected").length,
    blocked: rows.filter((row) => row.adminStatus === "blocked").length,
  };
}

export function filterAdminReviews(
  rows: readonly PublicReviewAdminLike[],
  reviewFilter: PublicReviewAdminStatus | "all",
) {
  const filtered = rows.filter((row) =>
    reviewFilter === "all" ? true : row.adminStatus === reviewFilter,
  );

  const statusRank: Record<PublicReviewAdminStatus, number> = {
    security_flagged: 0,
    pending: 1,
    approved: 2,
    rejected: 3,
    blocked: 4,
  };

  return [...filtered].sort((a, b) => {
    const rankDelta = statusRank[a.adminStatus] - statusRank[b.adminStatus];
    if (rankDelta !== 0) return rankDelta;
    return b.updatedAt - a.updatedAt;
  });
}
