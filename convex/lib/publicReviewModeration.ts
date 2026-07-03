import { detectSuspiciousUserText } from "./securityText";

export type ReviewStatus = "pending" | "approved" | "rejected" | "security_flagged";
export type AdminReviewStatus = ReviewStatus | "blocked";
export type ReviewerModerationStatus = "normal" | "security_review" | "blocked";

type ReviewSafetyInput = {
  displayName: string;
  publicTag?: string;
  roleLabel: string;
  reviewText: string;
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

export function getAdminReviewStatus(
  row: ReviewSafetyInput & {
    status: ReviewStatus;
    isVisible?: boolean;
    securityFlagged?: boolean;
    rejectedReason?: string;
    reviewerModerationStatus?: ReviewerModerationStatus;
  },
): AdminReviewStatus {
  if (row.reviewerModerationStatus === "blocked") return "blocked";
  if (row.status === "rejected" || (row.isVisible === false && row.rejectedReason)) {
    return "rejected";
  }
  if (row.status === "approved") return "approved";
  if (
    row.status === "security_flagged" ||
    (row.status === "pending" && (row.securityFlagged === true || Boolean(detectReviewSecurity(row))))
  ) {
    return "security_flagged";
  }
  return "pending";
}

export function getAdminSecurityReason(
  row: ReviewSafetyInput & {
    status: ReviewStatus;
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
    consentPublic?: boolean;
    isVisible?: boolean;
    active?: boolean;
    isActive?: boolean;
    securityFlagged?: boolean;
    reviewerModerationStatus?: ReviewerModerationStatus;
  },
) {
  if (row.status !== "approved") return false;
  if (row.consentPublic !== true) return false;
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
    status: ReviewStatus;
    isVisible?: boolean;
    securityFlagged?: boolean;
    securityReason?: string;
    rejectedReason?: string;
    moderatedAt?: number;
    approvedAt?: number;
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

  return {
    _id: String(row._id),
    id: String(row._id),
    reviewId: String(row._id),
    displayName: row.displayName,
    publicTag: row.publicTag,
    avatarUrl: row.avatarUrl,
    roleLabel: row.roleLabel,
    reviewText: row.reviewText,
    consentPublic: row.consentPublic,
    status: row.status,
    adminStatus,
    isVisible: row.isVisible !== false,
    securityFlagged: adminStatus === "security_flagged",
    securityReason,
    rejectedReason: row.rejectedReason,
    moderatedAt: row.moderatedAt,
    approvedAt: row.approvedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
