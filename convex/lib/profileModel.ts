import type { Id } from "../_generated/dataModel";
import type { MaritalStatus } from "../../src/lib/onboarding-eligibility";
import type { MemberStatus } from "../profileValidation";

export type ProfileDoc = {
  _id: unknown;
  clerkUserId: string;
  displayName?: string;
  plpUsername?: string;
  discordUsername?: string;
  whatsappName: string;
  ingameNickname: string;
  ingameNicknameDisplay?: string;
  mobileLegendId: string;
  mlbbServer?: string;
  mlbbId?: string;
  mlbbServerId?: string;
  mainRole: string;
  secondaryRole?: string;
  currentRank: string;
  currentRankStars?: number;
  usualPlayTime?: string;
  province?: string;
  provinceNormalized?: string;
  cityOrRegency?: string;
  cityOrRegencyNormalized?: string;
  district?: string;
  districtNormalized?: string;
  alreadyJoinedCommunityGroup?: string;
  referralName?: string;
  reasonToJoin?: string;
  cultureConsent?: boolean;
  communityRulesAcceptedAt?: number;
  notificationConsentAt?: number;
  maritalStatus?: MaritalStatus;
  eligibilityAttestedAt?: number;
  hasChildren?: boolean;
  discoverySource?: string;
  memberStatus?: MemberStatus;
  whatsappReconciliationState?:
    | "WAITING_WHATSAPP_RECONCILIATION"
    | "VERIFIED"
    | "ABSENT";
  whatsappReconciliationRequestedAt?: number;
  whatsappReconciliationLastCheckedAt?: number;
  whatsappReconciliationReason?: string;
  whatsappMembershipProofAt?: number;
  whatsappMembershipProofSource?: "hermes_group_presence";
  whatsappMembershipProofGroupId?: string;
  needsReviewReason?: string;
  rejectedReason?: string;
  bannedReason?: string;
  submittedAt?: number;
  approvedAt?: number;
  approvedBy?: string;
  membershipDeactivatedAt?: number;
  membershipDeletedAt?: number;
  rejectedAt?: number;
  bannedAt?: number;
  moderationStatus?: string;
  participationStatus: string;
  allowNotifications: boolean;
  calendarConnected: boolean;
  registrationMode: string;
  avatar?: string;
  createdAt: number;
  updatedAt: number;
};


export type SignedUserDoc = {
  _id: unknown;
  clerkUserId: string;
  username?: string;
  profileId?: unknown;
  profileStatus?: string;
};


export type AdminVerificationStatus = MemberStatus | "needs_update";


export type ProfileUpdateRequestStatus = "pending" | "approved" | "rejected";


export type ProfileUpdateRequestDoc = {
  _id: unknown;
  profileId: Id<"profiles">;
  requestedByProfileId?: unknown;
  currentSnapshot: Record<string, unknown>;
  proposedChanges: Record<string, unknown>;
  changedFields: string[];
  status: ProfileUpdateRequestStatus;
  submittedAt: number;
  reviewedAt?: number;
  reviewedBy?: string;
  rejectionReason?: string;
  createdAt: number;
  updatedAt: number;
};
