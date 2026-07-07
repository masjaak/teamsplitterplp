import type { ReviewStatus } from "./publicReviewModeration";

type MutableReviewFields = {
  status: ReviewStatus;
  isVisible?: boolean;
  active?: boolean;
  securityFlagged?: boolean;
  securityReason?: string;
  approvedAt?: number;
  rejectedAt?: number;
  blockedAt?: number;
  moderatedAt?: number;
  moderatedBy?: string;
  rejectedReason?: string;
  blockedReason?: string;
  updatedAt: number;
};

export function buildSubmittedReviewPatch(input: {
  displayName: string;
  publicTag?: string;
  avatarUrl?: string;
  roleLabel: string;
  reviewText: string;
  securityReason?: string;
  now: number;
}) {
  return {
    displayName: input.displayName,
    ...(input.publicTag ? { publicTag: input.publicTag } : {}),
    ...(input.avatarUrl ? { avatarUrl: input.avatarUrl } : {}),
    roleLabel: input.roleLabel,
    reviewText: input.reviewText,
    consentPublic: true,
    status: input.securityReason ? ("security_flagged" as const) : ("pending" as const),
    isVisible: false,
    active: false,
    securityFlagged: Boolean(input.securityReason),
    ...(input.securityReason
      ? { securityReason: input.securityReason }
      : { securityReason: undefined }),
    approvedAt: undefined,
    rejectedAt: undefined,
    blockedAt: undefined,
    moderatedAt: undefined,
    moderatedBy: undefined,
    rejectedReason: undefined,
    blockedReason: undefined,
    updatedAt: input.now,
  };
}

export function buildApprovedReviewPatch(input: {
  now: number;
  moderatedBy: string;
}): MutableReviewFields {
  return {
    status: "approved",
    isVisible: true,
    active: true,
    securityFlagged: false,
    securityReason: undefined,
    approvedAt: input.now,
    rejectedAt: undefined,
    blockedAt: undefined,
    moderatedAt: input.now,
    moderatedBy: input.moderatedBy,
    rejectedReason: undefined,
    blockedReason: undefined,
    updatedAt: input.now,
  };
}

export function buildRejectedReviewPatch(input: {
  now: number;
  moderatedBy: string;
  rejectedReason?: string;
}): MutableReviewFields {
  return {
    status: "rejected",
    isVisible: false,
    active: false,
    approvedAt: undefined,
    rejectedAt: input.now,
    rejectedReason: input.rejectedReason ?? "Rejected by moderation.",
    blockedReason: undefined,
    moderatedAt: input.now,
    moderatedBy: input.moderatedBy,
    updatedAt: input.now,
  };
}

export function buildSecurityFlaggedReviewPatch(input: {
  now: number;
  moderatedBy: string;
  securityReason: string;
}): MutableReviewFields {
  return {
    status: "security_flagged",
    isVisible: false,
    active: false,
    securityFlagged: true,
    securityReason: input.securityReason,
    moderatedAt: input.now,
    moderatedBy: input.moderatedBy,
    updatedAt: input.now,
  };
}

export function buildBlockedReviewPatch(input: {
  now: number;
  moderatedBy: string;
  blockedReason?: string;
}): MutableReviewFields {
  return {
    status: "blocked",
    isVisible: false,
    active: false,
    approvedAt: undefined,
    blockedAt: input.now,
    blockedReason: input.blockedReason ?? "Blocked by moderation.",
    rejectedReason: undefined,
    moderatedAt: input.now,
    moderatedBy: input.moderatedBy,
    updatedAt: input.now,
  };
}

export function buildReviewMutationResult(id: string, adminStatus: ReviewStatus) {
  return {
    ok: true as const,
    id,
    reviewId: id,
    status: adminStatus,
    adminStatus,
  };
}
