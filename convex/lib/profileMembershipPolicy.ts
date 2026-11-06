import { MEMBER_STATUSES, PROFILE_ROLES, PROFILE_RANKS, type MemberStatus } from "../profileValidation";
import type { ProfileDoc, AdminVerificationStatus } from "./profileModel";
import { isEligibleMaritalStatus } from "../../src/lib/onboarding-eligibility";

export const CANONICAL_NGOBROL_GROUP_ID = "120363404273588697@g.us";

export function hasVerifiedMembershipProof(profile: ProfileDoc, now = Date.now()) {
  return (
    profile.whatsappReconciliationState === "VERIFIED" &&
    typeof profile.whatsappMembershipProofAt === "number" &&
    Number.isFinite(profile.whatsappMembershipProofAt) &&
    profile.whatsappMembershipProofAt <= now &&
    now - profile.whatsappMembershipProofAt <= 24 * 60 * 60 * 1000 &&
    profile.whatsappMembershipProofSource === "hermes_group_presence" &&
    profile.whatsappMembershipProofGroupId === CANONICAL_NGOBROL_GROUP_ID
  );
}

export function hasVerifiedEligibilityAttestation(profile: Pick<ProfileDoc, "maritalStatus" | "eligibilityAttestedAt">) {
  return isEligibleMaritalStatus(profile.maritalStatus)
    && Number.isFinite(profile.eligibilityAttestedAt)
    && (profile.eligibilityAttestedAt ?? 0) > 0;
}


export function storedMemberStatus(row: { memberStatus?: string | null }): MemberStatus | null {
  if (row.memberStatus && (MEMBER_STATUSES as readonly string[]).includes(row.memberStatus)) {
    return row.memberStatus as MemberStatus;
  }
  return null;
}


function hasText(value: string | null | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}


const REQUIRED_VERIFICATION_FIELDS = [
  { key: "displayName", label: "Display name" },
  { key: "whatsappName", label: "Nomor WhatsApp Grup" },
  { key: "ingameNickname", label: "Nickname MLBB" },
  { key: "mobileLegendId", label: "ID MLBB" },
  { key: "mainRole", label: "Role" },
  { key: "currentRank", label: "Rank" },
  { key: "province", label: "Provinsi" },
  { key: "cityOrRegency", label: "Kota/Kabupaten" },
  { key: "reasonToJoin", label: "Alasan join" },
] as const;


type VerificationFieldKey = (typeof REQUIRED_VERIFICATION_FIELDS)[number]["key"];


type VerificationRowShape = {
  displayName?: string | null;
  whatsappName?: string | null;
  ingameNickname?: string | null;
  ingameNicknameDisplay?: string | null;
  mobileLegendId?: string | null;
  mlbbId?: string | null;
  mainRole?: string | null;
  currentRank?: string | null;
  province?: string | null;
  cityOrRegency?: string | null;
  reasonToJoin?: string | null;
  cultureConsent?: boolean | null;
  memberStatus?: string | null;
  createdAt?: number | null;
  updatedAt?: number | null;
  submittedAt?: number | null;
  participationStatus?: string | null;
  moderationStatus?: string | null;
  clerkUserId?: string | null;
};


export function getMissingVerificationFields(row: VerificationRowShape): string[] {
  const missing: string[] = REQUIRED_VERIFICATION_FIELDS.filter(({ key }) => {
    if (key === "ingameNickname") {
      return !hasText(row.ingameNicknameDisplay) && !hasText(row.ingameNickname);
    }
    if (key === "mobileLegendId") {
      return !hasText(row.mlbbId) && !hasText(row.mobileLegendId);
    }
    return !hasText(row[key as VerificationFieldKey] as string | null | undefined);
  }).map(({ label }) => label);

  if (row.cultureConsent !== true) {
    missing.push("Consent kultur PLP");
  }

  return missing;
}


export function hasCompleteVerificationSubmission(row: {
  displayName?: string | null;
  plpUsername?: string | null;
  whatsappName?: string | null;
  ingameNickname?: string | null;
  ingameNicknameDisplay?: string | null;
  mobileLegendId?: string | null;
  mlbbId?: string | null;
  mainRole?: string | null;
  currentRank?: string | null;
  province?: string | null;
  cityOrRegency?: string | null;
  reasonToJoin?: string | null;
  cultureConsent?: boolean | null;
}): boolean {
  return getMissingVerificationFields(row).length === 0;
}


export function isTrustedExistingMemberProfile(row: {
  memberStatus?: string | null;
  clerkUserId?: string | null;
  whatsappName?: string | null;
  ingameNickname?: string | null;
  mobileLegendId?: string | null;
  mainRole?: string | null;
  currentRank?: string | null;
  participationStatus?: string | null;
  moderationStatus?: string | null;
  membershipDeletedAt?: number | null;
}): boolean {
  if (row.membershipDeletedAt) return false;
  if (row.memberStatus) return false;
  if (row.participationStatus !== "active") return false;
  if (row.moderationStatus === "blocked") return false;
  const required = [
    row.clerkUserId,
    row.whatsappName,
    row.ingameNickname,
    row.mobileLegendId,
    row.mainRole,
    row.currentRank,
  ];
  if (!required.every((value) => typeof value === "string" && value.trim().length > 0)) {
    return false;
  }
  if (!(PROFILE_ROLES as readonly string[]).includes(row.mainRole!)) return false;
  if (!(PROFILE_RANKS as readonly string[]).includes(row.currentRank!)) return false;
  return true;
}


function hasVerificationSubmissionSignals(row: VerificationRowShape): boolean {
  const createdAt = row.createdAt ?? 0;
  const updatedAt = row.updatedAt ?? createdAt;
  return (
    updatedAt > createdAt ||
    hasText(row.province) ||
    hasText(row.cityOrRegency) ||
    hasText(row.reasonToJoin) ||
    row.cultureConsent === true ||
    (row.submittedAt ?? 0) > 0
  );
}


export type MemberVerificationClassification = {
  bucket: AdminVerificationStatus;
  currentMemberStatus: MemberStatus | null;
  missingRequiredFields: string[];
  approvable: boolean;
  hasVerificationActivity: boolean;
};


export function classifyMemberVerificationRow(row: ProfileDoc): MemberVerificationClassification {
  const currentMemberStatus = storedMemberStatus(row);
  const missingRequiredFields = getMissingVerificationFields(row);
  const complete = missingRequiredFields.length === 0;
  const hasVerificationActivity = hasVerificationSubmissionSignals(row);
  const hasSubmittedLatestForm = (row.submittedAt ?? 0) > 0;

  if (row.moderationStatus === "blocked" || currentMemberStatus === "banned") {
    return {
      bucket: "banned",
      currentMemberStatus,
      missingRequiredFields,
      approvable: false,
      hasVerificationActivity,
    };
  }
  if (currentMemberStatus === "rejected") {
    return {
      bucket: "rejected",
      currentMemberStatus,
      missingRequiredFields,
      approvable: false,
      hasVerificationActivity,
    };
  }
  if (currentMemberStatus === "verified_member") {
    return {
      bucket: "verified_member",
      currentMemberStatus,
      missingRequiredFields,
      approvable: false,
      hasVerificationActivity,
    };
  }
  if (currentMemberStatus === "needs_review") {
    return {
      bucket: "needs_review",
      currentMemberStatus,
      missingRequiredFields,
      approvable: complete,
      hasVerificationActivity,
    };
  }
  if (currentMemberStatus === "pending_review" && complete && hasSubmittedLatestForm) {
    return {
      bucket: "pending_review",
      currentMemberStatus,
      missingRequiredFields,
      approvable: true,
      hasVerificationActivity,
    };
  }
  return {
    bucket: "needs_update",
    currentMemberStatus,
    missingRequiredFields,
    approvable: false,
    hasVerificationActivity,
  };
}

export function canManuallyApproveMemberProfile(row: ProfileDoc): boolean {
  const classification = classifyMemberVerificationRow(row);
  return classification.approvable
    && !row.membershipDeactivatedAt
    && !row.membershipDeletedAt
    && row.moderationStatus !== "security_review"
    && hasVerifiedEligibilityAttestation(row);
}


export function getExistingUserImpact(rows: ProfileDoc[]) {
  const counts = {
    pending_review: 0,
    verified_member: 0,
    needs_review: 0,
    rejected: 0,
    banned: 0,
  } satisfies Record<MemberStatus, number>;
  let profilesWithMemberStatus = 0;
  let profilesWithoutMemberStatus = 0;
  let existingActiveMembersWithoutStatus = 0;
  let safeBulkVerifyEligible = 0;
  let missingStatusBlockedByModeration = 0;
  let missingStatusIncompleteOrUnknown = 0;
  let alreadyRejectedBannedNeedsReview = 0;

  for (const row of rows) {
    if (row.memberStatus) {
      profilesWithMemberStatus += 1;
      const status = storedMemberStatus(row);
      if (!status) continue;
      counts[status] += 1;
      if (status === "rejected" || status === "banned" || status === "needs_review") {
        alreadyRejectedBannedNeedsReview += 1;
      }
      continue;
    }
    profilesWithoutMemberStatus += 1;
    if (row.participationStatus === "active") existingActiveMembersWithoutStatus += 1;
    if (isTrustedExistingMemberProfile(row)) {
      safeBulkVerifyEligible += 1;
    } else if (row.moderationStatus === "blocked") {
      missingStatusBlockedByModeration += 1;
    } else {
      missingStatusIncompleteOrUnknown += 1;
    }
  }

  return {
    totalProfiles: rows.length,
    profilesWithMemberStatus,
    profilesWithoutMemberStatus,
    statusCounts: counts,
    existingActiveMembersWithoutStatus,
    usersThatWouldBecomePendingReview: 0,
    safeBulkVerifyEligible,
    missingStatusBlockedByModeration,
    missingStatusIncompleteOrUnknown,
    eligibleForBulkVerify: safeBulkVerifyEligible,
    excludedBlocked: missingStatusBlockedByModeration,
    excludedIncomplete: missingStatusIncompleteOrUnknown,
    alreadyVerified: counts.verified_member,
    alreadyRejectedBannedNeedsReview,
    adminLockoutRisk: "none_admin_routes_are_not_member_gated",
    legacyFallbackActive: false,
  };
}
