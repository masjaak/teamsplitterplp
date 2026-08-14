export type PublicReviewAdminStatus =
  | "pending"
  | "security_flagged"
  | "approved"
  | "rejected"
  | "blocked";

export type PublicReviewAdminLike = {
  adminStatus?: string;
  status?: string;
  updatedAt: number;
};

export type PublicReviewAdminStatusOrUnknown = PublicReviewAdminStatus | "unknown";

const ADMIN_STATUSES = new Set<string>([
  "pending",
  "security_flagged",
  "approved",
  "rejected",
  "blocked",
]);

export function isPublicReviewAdminStatus(value: unknown): value is PublicReviewAdminStatus {
  return typeof value === "string" && ADMIN_STATUSES.has(value);
}

export function normalizeAdminStatus(row: {
  adminStatus?: unknown;
  status?: unknown;
}): PublicReviewAdminStatusOrUnknown {
  if (isPublicReviewAdminStatus(row.adminStatus)) return row.adminStatus;
  if (isPublicReviewAdminStatus(row.status)) return row.status;
  return "unknown";
}

export function countAdminReviews(rows: readonly PublicReviewAdminLike[]) {
  return {
    pending: rows.filter((row) => normalizeAdminStatus(row) === "pending").length,
    securityFlagged: rows.filter((row) => normalizeAdminStatus(row) === "security_flagged").length,
    approved: rows.filter((row) => normalizeAdminStatus(row) === "approved").length,
    rejected: rows.filter((row) => normalizeAdminStatus(row) === "rejected").length,
    blocked: rows.filter((row) => normalizeAdminStatus(row) === "blocked").length,
    unknown: rows.filter((row) => normalizeAdminStatus(row) === "unknown").length,
  };
}

export function filterAdminReviews<T extends PublicReviewAdminLike>(
  rows: readonly T[],
  reviewFilter: PublicReviewAdminStatus | "all",
) {
  const filtered = rows.filter((row) =>
    reviewFilter === "all" ? true : normalizeAdminStatus(row) === reviewFilter,
  );

  const statusRank: Record<PublicReviewAdminStatusOrUnknown, number> = {
    security_flagged: 0,
    pending: 1,
    approved: 2,
    rejected: 3,
    blocked: 4,
    unknown: 5,
  };

  return [...filtered].sort((a, b) => {
    const rankDelta = statusRank[normalizeAdminStatus(a)] - statusRank[normalizeAdminStatus(b)];
    if (rankDelta !== 0) return rankDelta;
    return b.updatedAt - a.updatedAt;
  });
}
