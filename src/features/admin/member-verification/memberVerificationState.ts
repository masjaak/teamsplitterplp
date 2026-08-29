export const MEMBER_VERIFICATION_ERROR_MESSAGE =
  "Data verifikasi member gagal dimuat. Cek console atau refresh.";

export type VerificationStatus =
  | "pending_review"
  | "verified_member"
  | "needs_review"
  | "rejected"
  | "banned"
  | "needs_update";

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
  missingRequiredFields: string[];
  approvable: boolean;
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
  | "update"
  | "pending"
  | "updates"
  | "needs"
  | "verified"
  | "rejected"
  | "banned"
  | "diagnostics";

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

export function memberVerificationPageSignature(page: MemberVerificationProfilesPage): string {
  return [
    page.nextCursor ?? "",
    page.totalMatched,
    page.rows.map(memberVerificationRowIdentity).join(","),
  ].join("|");
}

export type MemberVerificationLifecycle = {
  counts: "loading_counts" | "ready" | "counts_error";
  rows:
    | "loading_rows"
    | "rows_ready"
    | "rows_empty"
    | "debouncing_search"
    | "loading_search"
    | "search_results"
    | "no_results"
    | "rows_error"
    | "search_error"
    | "loading_more";
};

export function resolveMemberVerificationLifecycle({
  countsStatus,
  rowsStatus,
  search,
  debouncedSearch,
  rowCount,
  loadingMore,
}: {
  countsStatus: "pending" | "success" | "error";
  rowsStatus: "pending" | "success" | "error";
  search: string;
  debouncedSearch: string;
  rowCount: number;
  loadingMore: boolean;
}): MemberVerificationLifecycle {
  const counts =
    countsStatus === "pending"
      ? "loading_counts"
      : countsStatus === "error"
        ? "counts_error"
        : "ready";
  if (loadingMore) return { counts, rows: "loading_more" };
  if (rowsStatus === "error") {
    return { counts, rows: search ? "search_error" : "rows_error" };
  }
  if (search) {
    if (search !== debouncedSearch) return { counts, rows: "debouncing_search" };
    if (rowsStatus === "pending") return { counts, rows: "loading_search" };
    return { counts, rows: rowCount > 0 ? "search_results" : "no_results" };
  }
  if (rowsStatus === "pending") return { counts, rows: "loading_rows" };
  // Counts and rows are independent reactive snapshots; only the rows query
  // decides whether this section is renderable or empty.
  return { counts, rows: rowCount > 0 ? "rows_ready" : "rows_empty" };
}

export function mergeMemberVerificationRows(current: unknown[], incoming: unknown[]): unknown[] {
  const seen = new Set(current.map(memberVerificationRowIdentity).filter(Boolean));
  return [
    ...current,
    ...incoming.filter((row) => {
      const identity = memberVerificationRowIdentity(row);
      if (!identity) return true;
      if (seen.has(identity)) return false;
      seen.add(identity);
      return true;
    }),
  ];
}

function memberVerificationRowIdentity(row: unknown): string | null {
  if (!isRecord(row)) return null;
  const profileId = stringValue(row.profileId);
  if (profileId) return `profile:${profileId}`;
  const requestId = stringValue(row.requestId);
  return requestId ? `request:${requestId}` : null;
}

export function isMemberVerificationProfilesPage(
  input: unknown,
): input is MemberVerificationProfilesPage {
  return (
    isRecord(input) &&
    Array.isArray(input.rows) &&
    (typeof input.nextCursor === "string" || input.nextCursor === null) &&
    typeof input.hasMore === "boolean" &&
    typeof input.totalMatched === "number" &&
    Number.isSafeInteger(input.totalMatched) &&
    input.totalMatched >= 0 &&
    typeof input.scannedCount === "number" &&
    Number.isSafeInteger(input.scannedCount) &&
    input.scannedCount >= 0 &&
    typeof input.isDone === "boolean" &&
    typeof input.capped === "boolean" &&
    (input.hasMore ? input.nextCursor !== null : input.nextCursor === null)
  );
}

export function buildMemberVerificationPageDashboard({
  counts,
  page,
  section,
}: {
  counts: VerificationDashboard["counts"];
  page: MemberVerificationProfilesPage;
  section: Exclude<SectionId, "diagnostics">;
}): VerificationDashboard {
  const profiles = normalizeProfileArray(page.rows);
  const profileUpdates = normalizeProfileUpdateArray(page.rows);
  return {
    counts,
    needsUpdate: section === "update" ? profiles : [],
    pendingReview: section === "pending" ? profiles : [],
    profileUpdates: section === "updates" ? profileUpdates : [],
    needsReview: section === "needs" ? profiles : [],
    verified: section === "verified" ? profiles : [],
    rejected: section === "rejected" ? profiles : [],
    banned: section === "banned" ? profiles : [],
    rolloutReport: null,
    diagnostics: null,
  };
}

const VERIFICATION_STATUSES = new Set<VerificationStatus>([
  "pending_review",
  "verified_member",
  "needs_review",
  "rejected",
  "banned",
  "needs_update",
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
  if ("rows" in input && !("counts" in input)) return null;

  const needsUpdate = dedupeProfilesById([
    ...normalizeProfileArray(input.needsUpdate ?? input.legacy),
    ...normalizeProfileArray(input.needsCompletion),
  ]);
  const pendingReview = normalizeProfileArray(input.pendingReview);
  const profileUpdates = normalizeProfileUpdateArray(input.profileUpdates);
  const needsReview = normalizeProfileArray(input.needsReview);
  const verified = normalizeProfileArray(input.verified);
  const rejected = normalizeProfileArray(input.rejected);
  const banned = normalizeProfileArray(input.banned);
  const inputCounts = isRecord(input.counts) ? input.counts : {};

  return {
    counts: {
      needsUpdate: needsUpdate.length,
      pendingReview: pendingReview.length,
      profileUpdates: profileUpdates.length,
      needsReview: needsReview.length,
      verified: verified.length,
      rejected: rejected.length,
      banned: banned.length,
      legacyWithoutStatus: numberOrZero(inputCounts.legacyWithoutStatus),
    },
    needsUpdate,
    pendingReview,
    profileUpdates,
    needsReview,
    verified,
    rejected,
    banned,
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
  if (section === "update") return result.needsUpdate;
  if (section === "pending") return result.pendingReview;
  if (section === "updates") return result.profileUpdates;
  if (section === "needs") return result.needsReview;
  if (section === "verified") return result.verified;
  if (section === "rejected") return result.rejected;
  if (section === "banned") return result.banned;
  return [];
}

function normalizeProfileUpdateArray(input: unknown): VerificationProfileUpdateRequest[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((item) => {
    const request = normalizeProfileUpdate(item);
    return request ? [request] : [];
  });
}

function normalizeProfileArray(input: unknown): VerificationProfile[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((item) => {
    const profile = normalizeProfile(item);
    return profile ? [profile] : [];
  });
}

function normalizeProfileUpdate(input: unknown): VerificationProfileUpdateRequest | null {
  if (!isRecord(input)) return null;
  const requestId = stringValue(input.requestId ?? input._id);
  const profile = normalizeProfile(input.profile);
  if (!requestId || !profile) return null;
  return {
    requestId,
    profileId: stringValue(input.profileId) || profile.profileId,
    profile,
    currentSnapshot: isRecord(input.currentSnapshot) ? input.currentSnapshot : {},
    proposedChanges: isRecord(input.proposedChanges) ? input.proposedChanges : {},
    changedFields: Array.isArray(input.changedFields)
      ? input.changedFields.map(stringValue).filter(Boolean)
      : [],
    status:
      input.status === "approved" || input.status === "rejected" || input.status === "pending"
        ? input.status
        : "pending",
    submittedAt: numberOrNull(input.submittedAt),
    reviewedAt: numberOrNull(input.reviewedAt),
    reviewedBy: stringOrNull(input.reviewedBy),
    rejectionReason: stringOrNull(input.rejectionReason),
  };
}

function normalizeProfile(input: unknown): VerificationProfile | null {
  if (!isRecord(input)) return null;
  const profileId = stringValue(input.profileId ?? input._id);
  if (!profileId) return null;

  return {
    profileId,
    bucket: normalizeStatus(input.bucket ?? input.memberStatus),
    displayName: stringOrNull(input.displayName),
    plpUsername: stringOrNull(input.plpUsername),
    discordUsername: stringOrNull(input.discordUsername),
    whatsappDisplayName: stringOrNull(input.whatsappDisplayName),
    mlbbNickname: stringOrNull(input.mlbbNickname),
    mlbbIdMasked: stringValue(input.mlbbIdMasked ?? input.mlbbId) || "-",
    mlbbServer: stringOrNull(input.mlbbServerId ?? input.mlbbServer),
    mlbbServerId: stringOrNull(input.mlbbServerId ?? input.mlbbServer),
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
    communityRulesAcceptedAt: numberOrNull(input.communityRulesAcceptedAt),
    notificationConsentAt: numberOrNull(input.notificationConsentAt),
    maritalStatus: stringOrNull(input.maritalStatus),
    eligibilityAttestedAt: numberOrNull(input.eligibilityAttestedAt),
    hasChildren: typeof input.hasChildren === "boolean" ? input.hasChildren : null,
    discoverySource: stringOrNull(input.discoverySource),
    communityFitFlags: Array.isArray(input.communityFitFlags)
      ? input.communityFitFlags.map(stringValue).filter(Boolean)
      : [],
    memberStatus: normalizeStatus(input.memberStatus),
    currentMemberStatus: normalizeCurrentMemberStatus(input.currentMemberStatus),
    moderationStatus: stringOrNull(input.moderationStatus),
    missingRequiredFields: Array.isArray(input.missingRequiredFields)
      ? input.missingRequiredFields.map(stringValue).filter(Boolean)
      : [],
    approvable: input.approvable === true,
    reasonLabel: stringValue(input.reasonLabel),
    nextAction: stringValue(input.nextAction),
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
  if (input === "needs_completion") {
    return "needs_update";
  }
  if (typeof input === "string" && VERIFICATION_STATUSES.has(input as VerificationStatus)) {
    return input as VerificationStatus;
  }
  return "needs_update";
}

function normalizeCurrentMemberStatus(
  input: unknown,
): Exclude<VerificationStatus, "needs_update"> | null {
  if (
    input === "pending_review" ||
    input === "verified_member" ||
    input === "needs_review" ||
    input === "rejected" ||
    input === "banned"
  ) {
    return input;
  }
  return null;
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

function dedupeProfilesById(input: VerificationProfile[]): VerificationProfile[] {
  const seen = new Set<string>();
  return input.filter((profile) => {
    if (seen.has(profile.profileId)) return false;
    seen.add(profile.profileId);
    return true;
  });
}
