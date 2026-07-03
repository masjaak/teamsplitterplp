import { detectSuspiciousUserText } from "./securityText";

export type ReviewStatus = "pending" | "approved" | "rejected" | "security_flagged";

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
    securityFlagged?: boolean;
  },
): ReviewStatus {
  if (row.status === "rejected") return "rejected";
  if (row.status === "security_flagged" || row.securityFlagged === true) return "security_flagged";
  return detectReviewSecurity(row) ? "security_flagged" : row.status;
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
