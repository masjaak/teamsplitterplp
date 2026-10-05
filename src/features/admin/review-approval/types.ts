import type { PublicReviewAdminStatus } from "@/lib/public-review-admin";

export type PublicReviewAdminRow = {
  _id: string;
  id?: string;
  reviewId?: string;
  displayName: string;
  username?: string;
  publicTag?: string;
  avatarUrl?: string;
  roleLabel: string;
  reviewText: string;
  consentPublic: boolean;
  status: "pending" | "approved" | "rejected" | "security_flagged" | "blocked";
  adminStatus: PublicReviewAdminStatus;
  isVisible: boolean;
  active?: boolean;
  securityFlagged?: boolean;
  securityReason?: string;
  rejectedReason?: string;
  blockedReason?: string;
  createdAt: number;
  moderatedAt?: number;
  approvedAt?: number;
  rejectedAt?: number;
  blockedAt?: number;
  updatedAt: number;
};

export type ReviewMutationResult = {
  ok?: boolean;
  sourceReviewId?: string;
  reviewId?: string;
  adminStatus?: string;
  affectedReviewIds?: string[];
};

export type ReviewStatusOverride = Partial<
  Pick<
    PublicReviewAdminRow,
    | "status"
    | "adminStatus"
    | "isVisible"
    | "active"
    | "securityFlagged"
    | "securityReason"
    | "rejectedReason"
    | "blockedReason"
    | "updatedAt"
  >
>;

export type ReviewStatusMutationTarget = "pending" | "approved" | "rejected" | "security_flagged";
