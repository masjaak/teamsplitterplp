import { detectSuspiciousUserText } from "./securityText";

export type ReviewStatus = "pending" | "approved" | "rejected" | "security_flagged";
export type AdminReviewStatus = ReviewStatus | "blocked";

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
    reviewerModerationStatus?: "normal" | "security_review" | "blocked";
  },
): AdminReviewStatus {
  if (row.reviewerModerationStatus === "blocked") return "blocked";
  if (row.status === "rejected" || (row.isVisible === false && row.rejectedReason)) {
    return "rejected";
  }
  if (row.status === "approved") return "approved";
  if (row.status === "security_flagged" || row.securityFlagged === true) return "security_flagged";
  return detectReviewSecurity(row) ? "security_flagged" : row.status;
}

export function isPublicReviewEligible(
  row: ReviewSafetyInput & {
    status: ReviewStatus | "blocked";
    consentPublic?: boolean;
    isVisible?: boolean;
    active?: boolean;
    isActive?: boolean;
    securityFlagged?: boolean;
    reviewerModerationStatus?: "normal" | "security_review" | "blocked";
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
