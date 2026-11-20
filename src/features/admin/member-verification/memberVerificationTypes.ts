export type VerificationStatus =
  "pending_review" | "verified_member" | "needs_review" | "rejected" | "banned" | "needs_update";

export type VerificationProfile = {
  profileId: string;
  bucket: VerificationStatus;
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
  maritalStatus: string | null;
  eligibilityAttestedAt: number | null;
  hasChildren: boolean | null;
  discoverySource: string | null;
  communityFitFlags: string[];
  memberStatus: VerificationStatus;
  currentMemberStatus: Exclude<VerificationStatus, "needs_update"> | null;
  moderationStatus: string | null;
  membershipDeactivatedAt?: number | null;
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

export type VerificationProfileUpdateRequest = {
  requestId: string;
  profileId: string;
  profile: VerificationProfile;
  currentSnapshot: Record<string, unknown>;
  proposedChanges: Record<string, unknown>;
  changedFields: string[];
  status: "pending" | "approved" | "rejected";
  submittedAt: number | null;
  reviewedAt: number | null;
  reviewedBy: string | null;
  rejectionReason: string | null;
};

export type ProfileUpdateReviewSummary = Pick<
  VerificationProfile,
  | "profileId"
  | "displayName"
  | "plpUsername"
  | "discordUsername"
  | "whatsappDisplayName"
  | "mlbbNickname"
  | "mlbbIdMasked"
  | "mlbbServerId"
  | "memberStatus"
  | "updatedAt"
>;

export type ProfileUpdateReviewRequest = Omit<VerificationProfileUpdateRequest, "profile"> & {
  profile: ProfileUpdateReviewSummary;
};

export type RolloutReport = {
  totalProfiles: number;
  profilesWithMemberStatus: number;
  profilesWithoutMemberStatus: number;
  eligibleForBulkVerify: number;
  excludedBlocked: number;
  excludedIncomplete: number;
  alreadyVerified: number;
  alreadyRejectedBannedNeedsReview: number;
  legacyFallbackActive: boolean;
};

export type VerificationDashboard = {
  counts: {
    needsUpdate: number;
    pendingReview: number;
    profileUpdates: number;
    needsReview: number;
    verified: number;
    rejected: number;
    banned: number;
    legacyWithoutStatus?: number;
  };
  needsUpdate: VerificationProfile[];
  pendingReview: VerificationProfile[];
  profileUpdates: VerificationProfileUpdateRequest[];
  needsReview: VerificationProfile[];
  verified: VerificationProfile[];
  rejected: VerificationProfile[];
  banned: VerificationProfile[];
  rolloutReport: RolloutReport | null;
  diagnostics: VerificationDiagnostics | null;
};

export type VerificationDiagnostics = {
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

export type SectionId =
  "update" | "pending" | "updates" | "needs" | "verified" | "rejected" | "banned" | "diagnostics";

export type MemberVerificationDebugState = {
  functionName: "profiles.listMemberVerificationProfiles";
  queryState: "auth-loading" | "query-loading" | "refetching" | "ready";
  hasDashboard: boolean;
  counts: VerificationDashboard["counts"] | null;
  section: SectionId;
  searchState: "empty" | "set";
};

export type MemberVerificationProfilesPage = {
  rows: unknown[];
  nextCursor: string | null;
  hasMore: boolean;
  totalMatched: number;
  scannedCount: number;
  isDone: boolean;
  capped: boolean;
};
