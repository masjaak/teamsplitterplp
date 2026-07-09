export const MEMBER_VERIFICATION_ERROR_MESSAGE =
  "Data verifikasi member gagal dimuat. Cek console atau refresh.";

export type VerificationStatus =
  | "pending_review"
  | "verified_member"
  | "needs_review"
  | "rejected"
  | "banned"
  | "needs_completion"
  | "legacy_without_status";

export type VerificationProfile = {
  profileId: string;
  displayName: string | null;
  plpUsername: string | null;
  discordUsername: string | null;
  whatsappDisplayName: string | null;
  mlbbNickname: string | null;
  mlbbIdMasked: string;
  mlbbServer: string | null;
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
  memberStatus: VerificationStatus;
  moderationStatus: string | null;
  submittedAt: number | null;
  updatedAt: number | null;
  approvedAt: number | null;
  rejectedAt: number | null;
  bannedAt: number | null;
  needsReviewReason: string | null;
  rejectedReason: string | null;
  bannedReason: string | null;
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
    needsCompletion: number;
    pendingReview: number;
    needsReview: number;
    verified: number;
    rejected: number;
    banned: number;
    legacyWithoutStatus: number;
  };
  needsCompletion: VerificationProfile[];
  pendingReview: VerificationProfile[];
  needsReview: VerificationProfile[];
  verified: VerificationProfile[];
  rejected: VerificationProfile[];
  banned: VerificationProfile[];
  legacy: VerificationProfile[];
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
  | "completion"
  | "pending"
  | "needs"
  | "verified"
  | "rejected"
  | "banned"
  | "legacy";

export type MemberVerificationDebugState = {
  functionName: "profiles.listMemberVerificationProfiles";
  queryState: "auth-loading" | "query-loading" | "refetching" | "ready";
  hasDashboard: boolean;
  counts: VerificationDashboard["counts"] | null;
  section: SectionId;
  searchState: "empty" | "set";
};

const VERIFICATION_STATUSES = new Set<VerificationStatus>([
  "pending_review",
  "verified_member",
  "needs_review",
  "rejected",
  "banned",
  "needs_completion",
  "legacy_without_status",
]);

let latestDebugState: MemberVerificationDebugState = {
  functionName: "profiles.listMemberVerificationProfiles",
  queryState: "query-loading",
  hasDashboard: false,
  counts: null,
  section: "pending",
  searchState: "empty",
};

export function setLatestMemberVerificationDebugState(state: MemberVerificationDebugState) {
  latestDebugState = state;
}

export function getLatestMemberVerificationDebugState() {
  return latestDebugState;
}

export function normalizeVerificationDashboard(input: unknown): VerificationDashboard | null {
  if (!isRecord(input)) return null;

  const needsCompletion = normalizeProfileArray(input.needsCompletion);
  const pendingReview = normalizeProfileArray(input.pendingReview);
  const needsReview = normalizeProfileArray(input.needsReview);
  const verified = normalizeProfileArray(input.verified);
  const rejected = normalizeProfileArray(input.rejected);
  const banned = normalizeProfileArray(input.banned);
  const legacy = normalizeProfileArray(input.legacy);
  const inputCounts = isRecord(input.counts) ? input.counts : {};

  return {
    counts: {
      needsCompletion: needsCompletion.length,
      pendingReview: pendingReview.length,
      needsReview: needsReview.length,
      verified: verified.length,
      rejected: rejected.length,
      banned: banned.length,
      legacyWithoutStatus: legacy.length || numberOrZero(inputCounts.legacyWithoutStatus),
    },
    needsCompletion,
    pendingReview,
    needsReview,
    verified,
    rejected,
    banned,
    legacy,
    rolloutReport: normalizeRolloutReport(input.rolloutReport),
    diagnostics: normalizeDiagnostics(input.diagnostics),
  };
}

export function resolveVerificationDashboardView({
  adminToken,
  queryResult,
  lastGoodDashboard,
}: {
  adminToken: string | null;
  queryResult: unknown;
  lastGoodDashboard: VerificationDashboard | null;
}) {
  const normalizedQueryResult = normalizeVerificationDashboard(queryResult);
  const dashboard = normalizedQueryResult ?? lastGoodDashboard;
  const queryIsLoading = queryResult === undefined;

  return {
    dashboard,
    authLoading: adminToken === null,
    initialLoading: queryIsLoading && dashboard === null,
    refetching: queryIsLoading && dashboard !== null,
    queryReady: normalizedQueryResult !== null,
  };
}

export function getSectionRows(result: VerificationDashboard | null, section: SectionId) {
  if (!result) return [];
  if (section === "completion") return result.needsCompletion;
  if (section === "pending") return result.pendingReview;
  if (section === "needs") return result.needsReview;
  if (section === "verified") return result.verified;
  if (section === "rejected") return result.rejected;
  if (section === "banned") return result.banned;
  return result.legacy;
}

function normalizeProfileArray(input: unknown): VerificationProfile[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((item) => {
    const profile = normalizeProfile(item);
    return profile ? [profile] : [];
  });
}

function normalizeProfile(input: unknown): VerificationProfile | null {
  if (!isRecord(input)) return null;
  const profileId = stringValue(input.profileId ?? input._id);
  if (!profileId) return null;

  return {
    profileId,
    displayName: stringOrNull(input.displayName),
    plpUsername: stringOrNull(input.plpUsername),
    discordUsername: stringOrNull(input.discordUsername),
    whatsappDisplayName: stringOrNull(input.whatsappDisplayName),
    mlbbNickname: stringOrNull(input.mlbbNickname),
    mlbbIdMasked: stringValue(input.mlbbIdMasked) || "-",
    mlbbServer: stringOrNull(input.mlbbServer),
    mainRole: stringOrNull(input.mainRole),
    currentRank: stringOrNull(input.currentRank),
    usualPlayTime: stringOrNull(input.usualPlayTime),
    province: stringOrNull(input.province),
    cityOrRegency: stringOrNull(input.cityOrRegency),
    district: stringOrNull(input.district),
    alreadyJoinedCommunityGroup: stringOrNull(input.alreadyJoinedCommunityGroup),
    referralName: stringOrNull(input.referralName),
    reasonToJoin: stringOrNull(input.reasonToJoin),
    cultureConsent: input.cultureConsent === true,
    memberStatus: normalizeStatus(input.memberStatus),
    moderationStatus: stringOrNull(input.moderationStatus),
    submittedAt: numberOrNull(input.submittedAt),
    updatedAt: numberOrNull(input.updatedAt),
    approvedAt: numberOrNull(input.approvedAt),
    rejectedAt: numberOrNull(input.rejectedAt),
    bannedAt: numberOrNull(input.bannedAt),
    needsReviewReason: stringOrNull(input.needsReviewReason),
    rejectedReason: stringOrNull(input.rejectedReason),
    bannedReason: stringOrNull(input.bannedReason),
  };
}

function normalizeRolloutReport(input: unknown): RolloutReport | null {
  if (!isRecord(input)) return null;
  return {
    totalProfiles: numberOrZero(input.totalProfiles),
    profilesWithMemberStatus: numberOrZero(input.profilesWithMemberStatus),
    profilesWithoutMemberStatus: numberOrZero(input.profilesWithoutMemberStatus),
    eligibleForBulkVerify: numberOrZero(input.eligibleForBulkVerify),
    excludedBlocked: numberOrZero(input.excludedBlocked),
    excludedIncomplete: numberOrZero(input.excludedIncomplete),
    alreadyVerified: numberOrZero(input.alreadyVerified),
    alreadyRejectedBannedNeedsReview: numberOrZero(input.alreadyRejectedBannedNeedsReview),
    legacyFallbackActive: input.legacyFallbackActive === true,
  };
}

function normalizeDiagnostics(input: unknown): VerificationDiagnostics | null {
  if (!isRecord(input)) return null;
  const sources = isRecord(input.sources) ? input.sources : {};
  return {
    sources: {
      dashboardSignedInUsers: stringValue(sources.dashboardSignedInUsers),
      dashboardPendingApproval: stringValue(sources.dashboardPendingApproval),
      memberVerification: stringValue(sources.memberVerification),
    },
    totalProfiles: numberOrZero(input.totalProfiles),
    totalSignedUsers: numberOrZero(input.totalSignedUsers),
    profilesWithMemberStatus: numberOrZero(input.profilesWithMemberStatus),
    profilesWithoutMemberStatus: numberOrZero(input.profilesWithoutMemberStatus),
    signedUsersWithProfile: numberOrZero(input.signedUsersWithProfile),
    signedUsersWithoutProfile: numberOrZero(input.signedUsersWithoutProfile),
    profilesNotInSignedUsers: numberOrZero(input.profilesNotInSignedUsers),
    bucketSum: numberOrZero(input.bucketSum),
    duplicateProfileBucketCount: numberOrZero(input.duplicateProfileBucketCount),
    overlapCount: numberOrZero(input.overlapCount),
  };
}

function normalizeStatus(input: unknown): VerificationStatus {
  if (typeof input === "string" && VERIFICATION_STATUSES.has(input as VerificationStatus)) {
    return input as VerificationStatus;
  }
  return "pending_review";
}

function isRecord(input: unknown): input is Record<string, unknown> {
  return typeof input === "object" && input !== null;
}

function stringValue(input: unknown): string {
  if (typeof input === "string") return input;
  if (typeof input === "number") return String(input);
  if (typeof input === "boolean") return String(input);
  return "";
}

function stringOrNull(input: unknown): string | null {
  const value = stringValue(input).trim();
  return value ? value : null;
}

function numberOrNull(input: unknown): number | null {
  return typeof input === "number" && Number.isFinite(input) ? input : null;
}

function numberOrZero(input: unknown): number {
  return numberOrNull(input) ?? 0;
}
