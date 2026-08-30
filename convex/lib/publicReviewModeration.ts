import { detectSuspiciousUserText } from "./securityText";

export type ReviewStatus = "pending" | "approved" | "rejected" | "security_flagged" | "blocked";
export type AdminReviewStatus = ReviewStatus;
export type ReviewerModerationStatus = "normal" | "security_review" | "blocked";

type ReviewSafetyInput = {
  displayName: string;
  publicTag?: string;
  roleLabel: string;
  reviewText: string;
};

type ReviewModerationInput = ReviewSafetyInput & {
  adminStatus?: string;
  status?: string;
  moderationStatus?: string;
  isVisible?: boolean;
  securityFlagged?: boolean;
  rejectedReason?: string;
  blockedReason?: string;
  reviewerModerationStatus?: ReviewerModerationStatus;
};

export function detectReviewSecurity(input: ReviewSafetyInput) {
  const checks = [
    ["displayName", input.displayName],
    ["publicTag", input.publicTag ?? ""],
    ["roleLabel", input.roleLabel],
    ["reviewText", input.reviewText],
  ] as const;
  for (const [field, value] of checks) {
    const result = detectSuspiciousUserText(value);
    if (result.suspicious) return `${field}: ${result.reason ?? "suspicious text"}`;
  }
  return undefined;
}

export function getStoredReviewStatus(row: ReviewModerationInput): ReviewStatus {
  if (row.adminStatus === "blocked") return "blocked";
  if (row.reviewerModerationStatus === "blocked") return "blocked";
  if (row.moderationStatus === "blocked") return "blocked";
  if (row.status === "blocked") return "blocked";
  if (row.status === "rejected") return "rejected";
  if (row.status === "approved") return "approved";
  if (row.status === "security_flagged") return "security_flagged";
  if (row.securityFlagged === true || Boolean(detectReviewSecurity(row))) {
    return "security_flagged";
  }
  return "pending";
}

export function getAdminReviewStatus(row: ReviewModerationInput): AdminReviewStatus {
  return getStoredReviewStatus(row);
}

export function getAdminSecurityReason(
  row: ReviewSafetyInput & {
    status?: string;
    securityReason?: string;
  },
  adminStatus: AdminReviewStatus,
) {
  if (adminStatus !== "security_flagged") return undefined;
  return row.securityReason ?? detectReviewSecurity(row);
}

export function isPublicReviewEligible(
  row: ReviewSafetyInput & {
    status: ReviewStatus | "blocked";
    adminStatus?: string;
    moderationStatus?: string;
    consentPublic?: boolean;
    isVisible?: boolean;
    active?: boolean;
    isActive?: boolean;
    securityFlagged?: boolean;
    reviewerModerationStatus?: ReviewerModerationStatus;
  },
) {
  if (getStoredReviewStatus(row) !== "approved") return false;
  if (row.consentPublic !== true) return false;
  // Legacy approved rows predate the visibility flag; only an explicit false hides them.
  if (row.isVisible === false) return false;
  if (row.active === false || row.isActive === false) return false;
  if (row.securityFlagged === true) return false;
  if (row.reviewerModerationStatus === "blocked") return false;
  return detectReviewSecurity(row) ? false : true;
}

export function toPublicReviewPayload(row: {
  displayName: string;
  publicTag?: string;
  avatarUrl?: string;
  roleLabel: string;
  reviewText: string;
  createdAt: number;
}) {
  return {
    displayName: row.displayName,
    username: row.publicTag,
    avatarUrl: row.avatarUrl,
    roleLabel: row.roleLabel,
    reviewText: row.reviewText,
    createdAt: row.createdAt,
  };
}

export function toAdminReviewPayload(
  row: ReviewSafetyInput & {
    _id: string | { toString(): string };
    publicTag?: string;
    avatarUrl?: string;
    consentPublic: boolean;
    status?: string;
    moderationStatus?: string;
    isVisible?: boolean;
    active?: boolean;
    securityFlagged?: boolean;
    securityReason?: string;
    rejectedReason?: string;
    blockedReason?: string;
    moderatedAt?: number;
    approvedAt?: number;
    rejectedAt?: number;
    blockedAt?: number;
    moderatedBy?: string;
    createdAt: number;
    updatedAt: number;
  },
  opts: {
    reviewerModerationStatus?: ReviewerModerationStatus;
  } = {},
) {
  const adminStatus = getAdminReviewStatus({
    ...row,
    reviewerModerationStatus: opts.reviewerModerationStatus,
  });
  const securityReason = getAdminSecurityReason(row, adminStatus);
  const storedStatus = getStoredReviewStatus({
    ...row,
    reviewerModerationStatus: opts.reviewerModerationStatus,
  });
  const securityFlagged = row.securityFlagged === true || Boolean(detectReviewSecurity(row));

  return {
    _id: String(row._id),
    id: String(row._id),
    reviewId: String(row._id),
    displayName: row.displayName,
    username: row.publicTag,
    publicTag: row.publicTag,
    avatarUrl: row.avatarUrl,
    roleLabel: row.roleLabel,
    reviewText: row.reviewText,
    consentPublic: row.consentPublic,
    status: storedStatus,
    adminStatus,
    isVisible: row.isVisible === true,
    active: row.active !== false,
    securityFlagged,
    securityReason,
    rejectedReason: row.rejectedReason,
    blockedReason: row.blockedReason,
    moderatedAt: row.moderatedAt,
    approvedAt: row.approvedAt,
    rejectedAt: row.rejectedAt,
    blockedAt: row.blockedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
