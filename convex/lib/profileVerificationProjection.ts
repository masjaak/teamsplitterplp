import { getCommunityFitFlags, type MaritalStatus } from "../../src/lib/onboarding-eligibility";
import { resolveMlbbIdentity } from "../../src/lib/mlbb-identity";
import { type MemberStatus } from "../profileValidation";
import type { ProfileDoc, SignedUserDoc, AdminVerificationStatus, ProfileUpdateRequestStatus, ProfileUpdateRequestDoc } from "./profileModel";
import { storedMemberStatus, classifyMemberVerificationRow, getExistingUserImpact, hasVerifiedEligibilityAttestation, canManuallyApproveMemberProfile, type MemberVerificationClassification } from "./profileMembershipPolicy";
import { matchesVerificationSearch, matchesProfileUpdateSearch } from "./profileVerificationSearch";

export type MemberVerificationAdminProfile = {
  profileId: unknown;
  bucket: AdminVerificationStatus;
  displayName: string | null;
  plpUsername: string | null;
  discordUsername: string | null;
  whatsappDisplayName: string | null;
  mlbbNickname: string | null;
  mlbbIdMasked: string;
  mlbbServer: string | null;
  mlbbServerId: string | null;
  mainRole: string | null;
  currentRank: string | null;
  usualPlayTime: string | null;
  province: string | null;
  cityOrRegency: string | null;
  district: string | null;
  alreadyJoinedCommunityGroup: string | null;
  referralName: string | null;
  reasonToJoin: string | null;
  cultureConsent: boolean;
  communityRulesAcceptedAt: number | null;
  notificationConsentAt: number | null;
  maritalStatus: MaritalStatus | null;
  eligibilityAttestedAt: number | null;
  hasChildren: boolean | null;
  discoverySource: string | null;
  communityFitFlags: string[];
  memberStatus: AdminVerificationStatus;
  currentMemberStatus: MemberStatus | null;
  moderationStatus: string | null;
  membershipDeactivatedAt: number | null;
  missingRequiredFields: string[];
  approvable: boolean;
  canApprove: boolean;
  reasonLabel: string;
  nextAction: string;
  submittedAt: number | null;
  updatedAt: number | null;
  approvedAt: number | null;
  rejectedAt: number | null;
  bannedAt: number | null;
  needsReviewReason: string | null;
  rejectedReason: string | null;
  bannedReason: string | null;
};

export type MemberVerificationProfileUpdateRequest = {
  requestId: unknown;
  profileId: unknown;
  profile: MemberVerificationAdminProfile;
  currentSnapshot: Record<string, unknown>;
  proposedChanges: Record<string, unknown>;
  changedFields: string[];
  status: ProfileUpdateRequestStatus;
  submittedAt: number;
  reviewedAt: number | null;
  reviewedBy: string | null;
  rejectionReason: string | null;
};

export type MemberVerificationCounts = {
  needsUpdate: number;
  pendingReview: number;
  profileUpdates: number;
  needsReview: number;
  verified: number;
  rejected: number;
  banned: number;
  legacyWithoutStatus?: number;
};

export type LegacyCompatibilityVerificationProfile = Omit<
  MemberVerificationAdminProfile,
  "bucket" | "memberStatus"
> & {
  bucket: "legacy_without_status";
  memberStatus: "legacy_without_status";
};

export type MemberVerificationDashboard = {
  counts: MemberVerificationCounts;
  needsUpdate: MemberVerificationAdminProfile[];
  pendingReview: MemberVerificationAdminProfile[];
  profileUpdates: MemberVerificationProfileUpdateRequest[];
  needsReview: MemberVerificationAdminProfile[];
  verified: MemberVerificationAdminProfile[];
  rejected: MemberVerificationAdminProfile[];
  banned: MemberVerificationAdminProfile[];
  legacy?: LegacyCompatibilityVerificationProfile[];
  rolloutReport: ReturnType<typeof getExistingUserImpact>;
  diagnostics: MemberVerificationDiagnostics;
};

export type MemberVerificationDiagnostics = {
  sources: {
    dashboardSignedInUsers: string;
    dashboardPendingApproval: string;
    memberVerification: string;
  };
  totalProfiles: number;
  totalSignedUsers: number;
  profilesWithMemberStatus: number;
  profilesWithoutMemberStatus: number;
  signedUsersWithProfile: number;
  signedUsersWithoutProfile: number;
  profilesNotInSignedUsers: number;
  bucketSum: number;
  duplicateProfileBucketCount: number;
  overlapCount: number;
};

export function publicSafeAdminProfile(row: ProfileDoc) {
  const mlbb = resolveMlbbIdentity(row);
  return {
    _id: row._id,
    displayName: row.displayName ?? row.ingameNicknameDisplay ?? row.ingameNickname ?? null,
    plpUsername: row.plpUsername ?? null,
    discordUsername: row.discordUsername ?? null,
    whatsappName: row.whatsappName ?? null,
    mlbbNickname: row.ingameNicknameDisplay ?? row.ingameNickname ?? null,
    mlbbId: mlbb.mlbbId,
    mlbbServer: mlbb.mlbbServerId,
    mlbbServerId: mlbb.mlbbServerId,
    mainRole: row.mainRole ?? null,
    secondaryRole: row.secondaryRole ?? null,
    currentRank: row.currentRank ?? null,
    usualPlayTime: row.usualPlayTime ?? null,
    province: row.province ?? null,
    cityOrRegency: row.cityOrRegency ?? null,
    district: row.district ?? null,
    referralName: row.referralName ?? null,
    reasonToJoin: row.reasonToJoin ?? null,
    alreadyJoinedCommunityGroup: row.alreadyJoinedCommunityGroup ?? null,
    cultureConsent: row.cultureConsent === true,
    communityRulesAcceptedAt: row.communityRulesAcceptedAt ?? null,
    notificationConsentAt: row.notificationConsentAt ?? null,
    maritalStatus: row.maritalStatus ?? null,
    eligibilityAttestedAt: row.eligibilityAttestedAt ?? null,
    hasChildren: row.hasChildren ?? null,
    discoverySource: row.discoverySource ?? null,
    memberStatus: storedMemberStatus(row) ?? "needs_update",
    needsReviewReason: row.needsReviewReason ?? null,
    rejectedReason: row.rejectedReason ?? null,
    bannedReason: row.bannedReason ?? null,
    submittedAt: row.submittedAt ?? row.createdAt ?? null,
    approvedAt: row.approvedAt ?? null,
    rejectedAt: row.rejectedAt ?? null,
    bannedAt: row.bannedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function getVerificationBucketLabels(bucket: AdminVerificationStatus): string[] {
  if (bucket === "needs_update") {
    return ["Needs Update", "Perlu Update Data"];
  }
  if (bucket === "pending_review") {
    return ["Pending Review"];
  }
  if (bucket === "needs_review") {
    return ["Needs Review"];
  }
  if (bucket === "verified_member") {
    return ["Verified Members"];
  }
  if (bucket === "rejected") {
    return ["Rejected"];
  }
  return ["Banned"];
}

export function getNeedsUpdateReasonLabel(
  row: ProfileDoc,
  classification: MemberVerificationClassification,
): string {
  const missing = new Set(classification.missingRequiredFields);
  const missingDomisili = missing.has("Provinsi") || missing.has("Kota/Kabupaten");
  if (classification.currentMemberStatus === null && !classification.hasVerificationActivity) {
    return "Member lama belum update form terbaru";
  }
  if (classification.missingRequiredFields.length === 0 && (row.submittedAt ?? 0) <= 0) {
    return "Belum submit form terbaru";
  }
  if (missingDomisili) {
    return "Belum isi domisili";
  }
  if (missing.has("Consent kultur PLP") && classification.missingRequiredFields.length === 1) {
    return "Belum consent kultur";
  }
  return "Data verifikasi belum lengkap";
}

export function getVerificationReasonLabel(
  row: ProfileDoc,
  classification: MemberVerificationClassification,
): string {
  if (classification.bucket === "needs_update") {
    return getNeedsUpdateReasonLabel(row, classification);
  }
  if (classification.bucket === "pending_review") {
    return "Form terbaru lengkap dan sudah disubmit";
  }
  if (classification.bucket === "needs_review") {
    return "Admin minta review manual atau data tambahan";
  }
  if (classification.bucket === "verified_member") {
    return "Admin sudah approve akses member";
  }
  if (classification.bucket === "rejected") {
    return "Submission ditolak admin";
  }
  return "Akses diblokir admin atau moderation";
}

export function getVerificationNextAction(classification: MemberVerificationClassification): string {
  const { bucket } = classification;
  if (bucket === "needs_update") {
    return "Minta member buka /profile lalu update data member terbaru.";
  }
  if (bucket === "pending_review") {
    return "Admin review lalu Approve, Needs Review, Reject, atau Ban.";
  }
  if (bucket === "needs_review") {
    if (classification.approvable) return "Admin dapat langsung approve setelah review.";
    if (classification.missingRequiredFields.length > 0) {
      return `Lengkapi ${classification.missingRequiredFields.join(", ")} lalu restore ke Pending Review bila sudah aman.`;
    }
    return "Follow up data tambahan lalu restore ke Pending Review bila sudah aman.";
  }
  if (bucket === "verified_member") {
    return "Tidak ada tindakan wajib. Pantau kalau ada Profile Update request.";
  }
  if (bucket === "rejected") {
    return "Restore ke Pending Review hanya kalau member submit ulang data yang valid.";
  }
  return "Blocked sampai admin memutuskan restore atau tindakan lanjutan.";
}

export function publicSafeMemberVerificationProfile(
  row: ProfileDoc,
  classification: MemberVerificationClassification,
): MemberVerificationAdminProfile {
  const mlbb = resolveMlbbIdentity(row);
  const canApprove = canManuallyApproveMemberProfile(row);
  return {
    profileId: row._id,
    bucket: classification.bucket,
    displayName: row.displayName ?? row.ingameNicknameDisplay ?? row.ingameNickname ?? null,
    plpUsername: row.plpUsername ?? null,
    discordUsername: row.discordUsername ?? null,
    whatsappDisplayName: row.whatsappName ?? null,
    mlbbNickname: row.ingameNicknameDisplay ?? row.ingameNickname ?? null,
    mlbbIdMasked: mlbb.mlbbId ?? "-",
    mlbbServer: mlbb.mlbbServerId,
    mlbbServerId: mlbb.mlbbServerId,
    mainRole: row.mainRole ?? null,
    currentRank: row.currentRank ?? null,
    usualPlayTime: row.usualPlayTime ?? null,
    province: row.province ?? null,
    cityOrRegency: row.cityOrRegency ?? null,
    district: row.district ?? null,
    alreadyJoinedCommunityGroup: row.alreadyJoinedCommunityGroup ?? null,
    referralName: row.referralName ?? null,
    reasonToJoin: row.reasonToJoin ?? null,
    cultureConsent: row.cultureConsent === true,
    communityRulesAcceptedAt: row.communityRulesAcceptedAt ?? null,
    notificationConsentAt: row.notificationConsentAt ?? null,
    maritalStatus: row.maritalStatus ?? null,
    eligibilityAttestedAt: row.eligibilityAttestedAt ?? null,
    hasChildren: row.hasChildren ?? null,
    discoverySource: row.discoverySource ?? null,
    communityFitFlags: getCommunityFitFlags(row.reasonToJoin),
    memberStatus: classification.bucket,
    currentMemberStatus: classification.currentMemberStatus,
    moderationStatus: row.moderationStatus ?? null,
    membershipDeactivatedAt: row.membershipDeactivatedAt ?? null,
    missingRequiredFields: classification.missingRequiredFields,
    approvable: classification.approvable,
    canApprove,
    reasonLabel: getVerificationReasonLabel(row, classification),
    nextAction: row.membershipDeactivatedAt
      ? "Keanggotaan website dinonaktifkan. Aktifkan kembali melalui tindakan admin untuk memulihkan akses."
      : classification.approvable && !canApprove && !hasVerifiedEligibilityAttestation(row)
        ? "Konfirmasi eligibility member melalui formulir sebelum Manual Approve."
        : classification.approvable && !canApprove && row.moderationStatus === "security_review"
          ? "Manual Approve ditahan selama security review."
          : getVerificationNextAction(classification),
    submittedAt: row.submittedAt ?? row.createdAt ?? null,
    updatedAt: row.updatedAt ?? row.createdAt ?? null,
    approvedAt: row.approvedAt ?? null,
    rejectedAt: row.rejectedAt ?? null,
    bannedAt: row.bannedAt ?? null,
    needsReviewReason: row.needsReviewReason ?? null,
    rejectedReason: row.rejectedReason ?? null,
    bannedReason: row.bannedReason ?? null,
  };
}

export function publicSafeProfileUpdateRequest(
  request: ProfileUpdateRequestDoc,
  profile: ProfileDoc,
): MemberVerificationProfileUpdateRequest {
  const classification = classifyMemberVerificationRow(profile);
  return {
    requestId: request._id,
    profileId: request.profileId,
    profile: publicSafeMemberVerificationProfile(profile, classification),
    currentSnapshot: request.currentSnapshot ?? {},
    proposedChanges: request.proposedChanges ?? {},
    changedFields: Array.isArray(request.changedFields) ? request.changedFields : [],
    status: request.status,
    submittedAt: request.submittedAt,
    reviewedAt: request.reviewedAt ?? null,
    reviewedBy: request.reviewedBy ?? null,
    rejectionReason: request.rejectionReason ?? null,
  };
}

export function buildMemberVerificationDashboard(
  rows: ProfileDoc[],
  options: {
    search?: string;
    limit?: number;
    signedUsers?: SignedUserDoc[];
    profileUpdateRequests?: ProfileUpdateRequestDoc[];
  } = {},
): MemberVerificationDashboard {
  const search = (options.search ?? "").trim().toLowerCase();
  const limit = Math.min(Math.max(options.limit ?? 1000, 1), 2000);
  const activeRows = rows.filter((row) => !row.membershipDeletedAt);
  const filtered = activeRows.filter((row) => matchesVerificationSearch(row, search)).slice(0, limit);
  const dashboard: MemberVerificationDashboard = {
    counts: {
      needsUpdate: 0,
      pendingReview: 0,
      profileUpdates: 0,
      needsReview: 0,
      verified: 0,
      rejected: 0,
      banned: 0,
    },
    needsUpdate: [],
    pendingReview: [],
    profileUpdates: [],
    needsReview: [],
    verified: [],
    rejected: [],
    banned: [],
    rolloutReport: getExistingUserImpact(activeRows),
    diagnostics: buildMemberVerificationDiagnostics(activeRows, options.signedUsers ?? []),
  };

  for (const row of filtered) {
    const classification = classifyMemberVerificationRow(row);
    const profile = publicSafeMemberVerificationProfile(row, classification);
    if (classification.bucket === "banned") {
      dashboard.banned.push(profile);
      continue;
    }
    if (classification.bucket === "rejected") {
      dashboard.rejected.push(profile);
      continue;
    }
    if (classification.bucket === "verified_member") {
      dashboard.verified.push(profile);
      continue;
    }
    if (classification.bucket === "needs_review") {
      dashboard.needsReview.push(profile);
      continue;
    }
    if (classification.bucket === "pending_review") {
      dashboard.pendingReview.push(profile);
      continue;
    }
    if (classification.bucket === "needs_update") {
      dashboard.needsUpdate.push(profile);
      continue;
    }
  }

  const rowsById = new Map(activeRows.map((row) => [String(row._id), row]));
  for (const request of options.profileUpdateRequests ?? []) {
    if (request.status !== "pending") continue;
    const profile = rowsById.get(String(request.profileId));
    if (!profile) continue;
    if (search && !matchesProfileUpdateSearch(profile, search)) continue;
    if (storedMemberStatus(profile) !== "verified_member") continue;
    if (profile.moderationStatus === "blocked") continue;
    dashboard.profileUpdates.push(publicSafeProfileUpdateRequest(request, profile));
  }

  dashboard.counts.needsUpdate = dashboard.needsUpdate.length;
  dashboard.counts.pendingReview = dashboard.pendingReview.length;
  dashboard.counts.profileUpdates = dashboard.profileUpdates.length;
  dashboard.counts.needsReview = dashboard.needsReview.length;
  dashboard.counts.verified = dashboard.verified.length;
  dashboard.counts.rejected = dashboard.rejected.length;
  dashboard.counts.banned = dashboard.banned.length;
  dashboard.diagnostics = buildMemberVerificationDiagnostics(
    activeRows,
    options.signedUsers ?? [],
    dashboard,
  );
  const legacy = dashboard.needsUpdate.filter((profile) => profile.currentMemberStatus === null);
  return {
    ...dashboard,
    counts: {
      ...dashboard.counts,
      legacyWithoutStatus: legacy.length,
    },
    legacy: legacy.map((profile) => ({
      ...profile,
      bucket: "legacy_without_status",
      memberStatus: "legacy_without_status",
    })),
  };
}

export function buildMemberVerificationDiagnostics(
  rows: ProfileDoc[],
  signedUsers: SignedUserDoc[],
  dashboard?: Pick<
    MemberVerificationDashboard,
    | "needsUpdate"
    | "pendingReview"
    | "profileUpdates"
    | "needsReview"
    | "verified"
    | "rejected"
    | "banned"
  >,
): MemberVerificationDiagnostics {
  const profileIds = new Set(rows.map((row) => String(row._id)));
  const signedClerkIds = new Set(signedUsers.map((row) => row.clerkUserId));
  const signedUsersWithProfile = signedUsers.filter(
    (row) => row.profileId && profileIds.has(String(row.profileId)),
  ).length;
  const profilesNotInSignedUsers = rows.filter(
    (row) => !signedClerkIds.has(row.clerkUserId),
  ).length;
  const bucketedIds = dashboard
    ? [
        ...dashboard.needsUpdate,
        ...dashboard.pendingReview,
        ...dashboard.needsReview,
        ...dashboard.verified,
        ...dashboard.rejected,
        ...dashboard.banned,
      ].map((row) => String(row.profileId))
    : [];
  const duplicateProfileBucketCount = bucketedIds.length - new Set(bucketedIds).size;

  return {
    sources: {
      dashboardSignedInUsers: "communityStats.getAdminDashboardStats -> signedUsers.length",
      dashboardPendingApproval:
        "communityStats.getAdminDashboardStats -> publicReviews status pending",
      memberVerification:
        "profiles.listMemberVerificationProfiles -> profiles grouped by memberStatus/update bucket",
    },
    totalProfiles: rows.length,
    totalSignedUsers: signedUsers.length,
    profilesWithMemberStatus: rows.filter((row) => storedMemberStatus(row)).length,
    profilesWithoutMemberStatus: rows.filter((row) => !storedMemberStatus(row)).length,
    signedUsersWithProfile,
    signedUsersWithoutProfile: signedUsers.length - signedUsersWithProfile,
    profilesNotInSignedUsers,
    bucketSum: bucketedIds.length,
    duplicateProfileBucketCount,
    overlapCount: duplicateProfileBucketCount,
  };
}
