// Phase 2 — Player Profile System.
//
// Each Clerk user owns exactly one profile. The profile is what
// identifies the player across tournaments (replaces the old
// per-room registration form). Lookups happen via `clerkUserId`
// (string from Clerk's user.id).
//
// Auth model:
//   - Frontend may still pass `clerkUserId` for API compatibility.
//   - Member-owned handlers ignore that value for ownership.
//   - Convex derives the current Clerk user from ctx.auth.getUserIdentity().

import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { getCommunityFitFlags, type MaritalStatus } from "../src/lib/onboarding-eligibility";
import { resolveMlbbIdentity } from "../src/lib/mlbb-identity";
import { requireCurrentClerkUserId } from "./authz";
import { requireAdmin, requireAdminCapability } from "./admin_auth";
import { enqueueHermesOperationalEvent } from "./hermesOps";
import {
  createAdminOperationalNotifications,
  resolveAdminOperationalNotifications,
  resolveMemberReviewNotifications,
} from "./notifications";
import {
  MEMBER_STATUSES,
  PROFILE_RANKS,
  PROFILE_REGISTRATION_MODES,
  PROFILE_ROLES,
  assertDistinctRoles,
  validateMemberStatus,
  validateCreateProfileInput,
  validateNewApplicantEligibility,
  validateProfilePatch,
  type MemberStatus,
} from "./profileValidation";

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

/**
 * Get the profile for a given Clerk user. Returns `null` if no
 * profile exists yet (user just signed up + needs to onboard).
 *
 * Frontend uses this on every signed-in render to decide whether to
 * show the app or redirect to /complete-profile.
 */
export const getMyProfile = query({
  args: { clerkUserId: v.string() },
  handler: async (ctx) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    const row = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .unique();
    return row;
  },
});

const reviewStatusValidator = v.union(
  v.literal("pending_review"),
  v.literal("verified_member"),
  v.literal("needs_review"),
  v.literal("rejected"),
  v.literal("banned"),
);

type ProfileDoc = {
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
  needsReviewReason?: string;
  rejectedReason?: string;
  bannedReason?: string;
  submittedAt?: number;
  approvedAt?: number;
  approvedBy?: string;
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

async function notifyAdminPendingReview(
  ctx: MutationCtx,
  profileId: Id<"profiles">,
  displayName: string | undefined,
  eventReference: string,
) {
  const cleanName = displayName?.trim();
  const safeName = cleanName && !/[<>\u0000-\u001f\u007f]/.test(cleanName) ? cleanName : "Member";
  const deepLink = "/admin/member-verification?section=pending";
  const dedupeKey = `member-pending-review:${String(profileId)}:${eventReference}`;
  const result = await createAdminOperationalNotifications(ctx, {
    title: "Member baru menunggu verifikasi",
    body: `${safeName} masuk ke Pending Review dan menunggu pemeriksaan admin.`,
    action: {
      kind: "internal_route",
      label: "Review Member",
      target: deepLink,
    },
    sourceType: "member_verification",
    sourceReference: String(profileId),
    dedupeKey,
  });
  await enqueueHermesOperationalEvent(ctx, {
    eventType: "member_pending_review",
    dedupeKey,
    displayName: safeName,
    deepLink,
  });
  return result;
}

const WAITING_WHATSAPP_RECONCILIATION = "WAITING_WHATSAPP_RECONCILIATION" as const;

function waitingReconciliationPatch(now: number, reason: string) {
  return {
    whatsappReconciliationState: WAITING_WHATSAPP_RECONCILIATION,
    whatsappReconciliationRequestedAt: now,
    whatsappReconciliationLastCheckedAt: undefined,
    whatsappReconciliationReason: reason,
    whatsappMembershipProofAt: undefined,
    whatsappMembershipProofSource: undefined,
  };
}

export async function enqueueWhatsAppReconciliation(
  ctx: MutationCtx,
  profileId: Id<"profiles">,
  reason: string,
  now = Date.now(),
) {
  await ctx.db.patch(profileId, waitingReconciliationPatch(now, reason));
}

function hasVerifiedMembershipProof(profile: ProfileDoc) {
  return (
    profile.whatsappReconciliationState === "VERIFIED" &&
    typeof profile.whatsappMembershipProofAt === "number" &&
    profile.whatsappMembershipProofSource === "hermes_group_presence"
  );
}

export async function isPrivilegedClerkUser(
  ctx: MutationCtx | QueryCtx,
  clerkUserId: string,
) {
  const cleanId = clerkUserId.trim();
  if (!cleanId) return false;
  const rows = await ctx.db
    .query("adminAccess")
    .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", cleanId))
    .collect();
  return rows.some(
    (row) => row.status === "active" && (row.role === "admin" || row.role === "superadmin"),
  );
}

async function assertMemberAutomationTarget(ctx: MutationCtx, profile: ProfileDoc) {
  if (await isPrivilegedClerkUser(ctx, profile.clerkUserId)) {
    throw new ConvexError("Akun admin tidak diproses sebagai member.");
  }
}

type SignedUserDoc = {
  _id: unknown;
  clerkUserId: string;
  username?: string;
  profileId?: unknown;
  profileStatus?: string;
};

type AdminVerificationStatus = MemberStatus | "needs_update";

type ProfileUpdateRequestStatus = "pending" | "approved" | "rejected";

type ProfileUpdateRequestDoc = {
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

type LegacyCompatibilityVerificationProfile = Omit<
  MemberVerificationAdminProfile,
  "bucket" | "memberStatus"
> & {
  bucket: "legacy_without_status";
  memberStatus: "legacy_without_status";
};

type MemberVerificationDashboard = {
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

type MemberVerificationDiagnostics = {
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

function storedMemberStatus(row: { memberStatus?: string | null }): MemberStatus | null {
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
}): boolean {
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

type MemberVerificationClassification = {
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

function publicSafeAdminProfile(row: ProfileDoc) {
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

function getVerificationBucketLabels(bucket: AdminVerificationStatus): string[] {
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

function getNeedsUpdateReasonLabel(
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

function getVerificationReasonLabel(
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

function getVerificationNextAction(classification: MemberVerificationClassification): string {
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

function publicSafeMemberVerificationProfile(
  row: ProfileDoc,
  classification: MemberVerificationClassification,
): MemberVerificationAdminProfile {
  const mlbb = resolveMlbbIdentity(row);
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
    missingRequiredFields: classification.missingRequiredFields,
    approvable: classification.approvable,
    reasonLabel: getVerificationReasonLabel(row, classification),
    nextAction: getVerificationNextAction(classification),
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

const REVIEWABLE_PROFILE_UPDATE_FIELDS = [
  "displayName",
  "discordUsername",
  "whatsappName",
  "ingameNickname",
  "ingameNicknameDisplay",
  "mobileLegendId",
  "mlbbId",
  "mlbbServer",
  "mlbbServerId",
  "mainRole",
  "secondaryRole",
  "currentRank",
  "currentRankStars",
  "usualPlayTime",
  "province",
  "provinceNormalized",
  "cityOrRegency",
  "cityOrRegencyNormalized",
  "district",
  "districtNormalized",
  "alreadyJoinedCommunityGroup",
  "referralName",
  "reasonToJoin",
  "cultureConsent",
  "maritalStatus",
  "eligibilityAttestedAt",
  "hasChildren",
  "discoverySource",
  "registrationMode",
  "allowNotifications",
  "avatar",
] as const;

type ReviewableProfileUpdateField = (typeof REVIEWABLE_PROFILE_UPDATE_FIELDS)[number];

function profileSnapshot(row: ProfileDoc): Record<ReviewableProfileUpdateField, unknown> {
  return Object.fromEntries(
    REVIEWABLE_PROFILE_UPDATE_FIELDS.map((field) => [field, row[field as keyof ProfileDoc]]),
  ) as Record<ReviewableProfileUpdateField, unknown>;
}

function valuesEqual(a: unknown, b: unknown): boolean {
  return (a ?? undefined) === (b ?? undefined);
}

function pickReviewableProposedChanges(
  row: ProfileDoc,
  proposed: Record<string, unknown>,
): {
  currentSnapshot: Record<string, unknown>;
  proposedChanges: Record<string, unknown>;
  changedFields: string[];
} {
  const currentSnapshot = profileSnapshot(row);
  const proposedChanges: Record<string, unknown> = {};
  const changedFields: string[] = [];

  for (const field of REVIEWABLE_PROFILE_UPDATE_FIELDS) {
    if (!(field in proposed)) continue;
    const next = proposed[field];
    if (valuesEqual(currentSnapshot[field], next)) continue;
    proposedChanges[field] = next;
    changedFields.push(field);
  }

  return { currentSnapshot, proposedChanges, changedFields };
}

export function buildProfileUpdateReviewRequest(input: {
  row: ProfileDoc;
  proposed: Record<string, unknown>;
}) {
  return pickReviewableProposedChanges(input.row, input.proposed);
}

export function buildProfileUpdateApprovalPatch(input: {
  request: Pick<ProfileUpdateRequestDoc, "proposedChanges">;
  now: number;
}) {
  const patch: Record<string, unknown> = { memberStatus: "verified_member", updatedAt: input.now };
  for (const field of REVIEWABLE_PROFILE_UPDATE_FIELDS) {
    if (field in input.request.proposedChanges) {
      patch[field] = input.request.proposedChanges[field];
    }
  }
  return patch;
}

function publicSafeProfileUpdateRequest(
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

async function createOrReplacePendingProfileUpdateRequest(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  row: ProfileDoc,
  proposed: Record<string, unknown>,
) {
  const payload = pickReviewableProposedChanges(row, proposed);
  if (payload.changedFields.length === 0) {
    return {
      ok: true,
      id: row._id,
      profileId: row._id,
      memberStatus: "verified_member",
      profileUpdateStatus: null,
    };
  }

  const now = Date.now();
  const existing = (await ctx.db
    .query("profileUpdateRequests")
    .withIndex("by_profileId_status", (q: any) =>
      q.eq("profileId", row._id).eq("status", "pending"),
    )
    .first()) as ProfileUpdateRequestDoc | null;

  if (existing) {
    await ctx.db.patch(existing._id, {
      currentSnapshot: payload.currentSnapshot,
      proposedChanges: payload.proposedChanges,
      changedFields: payload.changedFields,
      submittedAt: now,
      updatedAt: now,
    });
    return {
      ok: true,
      id: row._id,
      profileId: row._id,
      memberStatus: "verified_member",
      profileUpdateStatus: "pending",
      profileUpdateRequestId: existing._id,
    };
  }

  const requestId = await ctx.db.insert("profileUpdateRequests", {
    profileId: row._id,
    requestedByProfileId: row._id,
    currentSnapshot: payload.currentSnapshot,
    proposedChanges: payload.proposedChanges,
    changedFields: payload.changedFields,
    status: "pending",
    submittedAt: now,
    createdAt: now,
    updatedAt: now,
  });

  const cleanName = row.displayName?.trim();
  const safeName = cleanName && !/[<>\u0000-\u001f\u007f]/.test(cleanName) ? cleanName : "Member";
  const deepLink = "/admin/member-verification?section=updates";
  const dedupeKey = `profile-update:${String(row._id)}:${String(requestId)}`;
  await createAdminOperationalNotifications(ctx, {
    title: "Update profil menunggu review",
    body: `${safeName} mengirim perubahan profil yang membutuhkan verifikasi admin.`,
    action: {
      kind: "internal_route",
      label: "Review Profile Update",
      target: deepLink,
    },
    sourceType: "profile_update",
    sourceReference: String(requestId),
    dedupeKey,
  });
  await enqueueHermesOperationalEvent(ctx, {
    eventType: "profile_update_pending",
    dedupeKey,
    displayName: safeName,
    deepLink,
  });

  return {
    ok: true,
    id: row._id,
    profileId: row._id,
    memberStatus: "verified_member",
    profileUpdateStatus: "pending",
    profileUpdateRequestId: requestId,
  };
}

type VerificationSearchField =
  | "mlbbId"
  | "displayName"
  | "mlbbNickname"
  | "whatsappName"
  | "discordUsername"
  | "currentUsername"
  | "legacyUsername";
type VerificationSearchKind = "exact" | "prefix" | "token" | "substring";

type VerificationSearchIdentity = {
  currentUsername?: string | null;
  legacyUsername?: string | null;
};

function normalizeVerificationSearchValue(value: string) {
  return value.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ").replace(/^@/, "");
}

function normalizeMlbbId(value: string) {
  return value
    .normalize("NFKC")
    .trim()
    .replace(/[\s\-()]/g, "");
}

export function findMemberVerificationSearchMatch(
  row: ProfileDoc,
  input: string,
  identity: VerificationSearchIdentity = {},
): { field: VerificationSearchField; kind: VerificationSearchKind; score: number } | null {
  const search = normalizeVerificationSearchValue(input);
  if (!search) return null;
  const normalizedMlbbId = normalizeMlbbId(input);
  const fields: Array<[VerificationSearchField, string | undefined, number, boolean?]> = [
    ["mlbbId", row.mobileLegendId, 0, true],
    ["displayName", row.displayName, 1],
    ["mlbbNickname", row.ingameNicknameDisplay ?? row.ingameNickname, 2],
    ["whatsappName", row.whatsappName, 3],
    ["discordUsername", row.discordUsername, 4],
    ["currentUsername", identity.currentUsername ?? undefined, 5],
    ["legacyUsername", identity.legacyUsername ?? row.plpUsername, 6],
  ];
  let best: { field: VerificationSearchField; kind: VerificationSearchKind; score: number } | null =
    null;
  for (const [field, value, priority, compact] of fields) {
    if (!value) continue;
    const candidate = compact ? normalizeMlbbId(value) : normalizeVerificationSearchValue(value);
    const needle = compact ? normalizedMlbbId : search;
    const candidateTokens = candidate.split(" ");
    const needleTokens = needle.split(" ");
    const kind =
      candidate === needle
        ? "exact"
        : candidate.startsWith(needle)
          ? "prefix"
          : !compact && needleTokens.every((token) => candidateTokens.includes(token))
            ? "token"
            : candidate.includes(needle)
              ? "substring"
              : null;
    if (!kind) continue;
    const score = ({ exact: 0, prefix: 100, token: 200, substring: 300 } as const)[kind] + priority;
    if (!best || score < best.score) best = { field, kind, score };
  }
  return best;
}

function matchesVerificationSearch(row: ProfileDoc, search: string): boolean {
  return !search || findMemberVerificationSearchMatch(row, search) !== null;
}

function matchesProfileUpdateSearch(row: ProfileDoc, search: string): boolean {
  return matchesVerificationSearch(row, search);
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
  const filtered = rows.filter((row) => matchesVerificationSearch(row, search)).slice(0, limit);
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
    rolloutReport: getExistingUserImpact(rows),
    diagnostics: buildMemberVerificationDiagnostics(rows, options.signedUsers ?? []),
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

  const rowsById = new Map(rows.map((row) => [String(row._id), row]));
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
    rows,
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

function buildMemberVerificationDiagnostics(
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

const MEMBER_VERIFICATION_SCAN_LIMIT = 2_000;

type MemberVerificationSection =
  | "update"
  | "pending"
  | "updates"
  | "needs"
  | "verified"
  | "rejected"
  | "banned";

function memberVerificationEmptyPage(scannedCount = 0) {
  return {
    rows: [],
    nextCursor: null,
    hasMore: false,
    totalMatched: 0,
    scannedCount,
    isDone: true,
    capped: false,
  };
}

function memberVerificationCursor(
  section: MemberVerificationSection,
  search: string,
  offset: number,
): string {
  return `mv1:${section}:${encodeURIComponent(search)}:${offset}`;
}

function parseMemberVerificationCursor(
  cursor: string | undefined,
  section: MemberVerificationSection,
  search: string,
): number | null {
  if (!cursor) return 0;
  const match = /^mv1:([^:]+):([^:]*):(\d+)$/.exec(cursor);
  if (!match) return null;
  try {
    const offset = Number(match[3]);
    return match[1] === section &&
      decodeURIComponent(match[2]) === search &&
      Number.isSafeInteger(offset)
      ? offset
      : null;
  } catch {
    return null;
  }
}

function isVisibleProfileUpdate(profile: ProfileDoc | null): profile is ProfileDoc {
  return Boolean(
    profile &&
    storedMemberStatus(profile) === "verified_member" &&
    profile.moderationStatus !== "blocked",
  );
}

function signedUsernameByClerkId(rows: SignedUserDoc[]) {
  return new Map(
    rows.flatMap((row) => (row.username ? [[row.clerkUserId, row.username] as const] : [])),
  );
}

export const listMemberVerificationProfiles = query({
  args: {
    adminToken: v.string(),
    search: v.optional(v.string()),
    limit: v.optional(v.number()),
    section: v.optional(
      v.union(
        v.literal("update"),
        v.literal("pending"),
        v.literal("updates"),
        v.literal("needs"),
        v.literal("verified"),
        v.literal("rejected"),
        v.literal("banned"),
      ),
    ),
    cursor: v.optional(v.string()),
    pageSize: v.optional(v.number()),
    requestKey: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    if (args.section) {
      const section = args.section;
      const pageSize = Math.min(Math.max(args.pageSize ?? 25, 1), MEMBER_VERIFICATION_SCAN_LIMIT);
      const search = normalizeVerificationSearchValue(args.search ?? "");
      const offset = parseMemberVerificationCursor(args.cursor, section, search);
      if (offset === null) return memberVerificationEmptyPage();

      if (section === "updates") {
        const [requests, signedUsers] = await Promise.all([
          ctx.db
            .query("profileUpdateRequests")
            .withIndex("by_status", (q) => q.eq("status", "pending"))
            .order("desc")
            .take(MEMBER_VERIFICATION_SCAN_LIMIT),
          search
            ? ctx.db.query("signedUsers").take(MEMBER_VERIFICATION_SCAN_LIMIT)
            : Promise.resolve([]),
        ]);
        const usernames = signedUsernameByClerkId(signedUsers as SignedUserDoc[]);
        const matches = (
          await Promise.all(
            (requests as ProfileUpdateRequestDoc[]).map(async (request) => {
              const profile = (await ctx.db.get(request.profileId)) as ProfileDoc | null;
              if (!isVisibleProfileUpdate(profile)) return null;
              const match = search
                ? findMemberVerificationSearchMatch(profile, search, {
                    currentUsername: usernames.get(profile.clerkUserId),
                    legacyUsername: profile.plpUsername,
                  })
                : null;
              if (search && !match) return null;
              return {
                row: publicSafeProfileUpdateRequest(request, profile),
                score: match?.score ?? 0,
                updatedAt: request.updatedAt,
                id: String(request._id),
              };
            }),
          )
        ).filter((row): row is NonNullable<typeof row> => row !== null);
        matches.sort(
          (left, right) =>
            left.score - right.score ||
            right.updatedAt - left.updatedAt ||
            left.id.localeCompare(right.id),
        );
        const rows = matches.slice(offset, offset + pageSize).map(({ row }) => row);
        const hasMore = offset + rows.length < matches.length;
        return {
          rows,
          nextCursor: hasMore
            ? memberVerificationCursor(section, search, offset + rows.length)
            : null,
          hasMore,
          totalMatched: matches.length,
          scannedCount: requests.length,
          isDone: !hasMore,
          capped: requests.length === MEMBER_VERIFICATION_SCAN_LIMIT,
        };
      }

      const bucketBySection = {
        update: "needs_update",
        pending: "pending_review",
        needs: "needs_review",
        verified: "verified_member",
        rejected: "rejected",
        banned: "banned",
      } as const;
      const expectedBucket = bucketBySection[section];
      // ponytail: bounded O(n) classification keeps counts, rows, and ranking identical;
      // add a persisted bucket/search index only when the 2k ceiling is approached.
      const [scanned, signedUsers] = await Promise.all([
        ctx.db
          .query("profiles")
          .withIndex("by_updatedAt")
          .order("desc")
          .take(MEMBER_VERIFICATION_SCAN_LIMIT),
        search
          ? ctx.db.query("signedUsers").take(MEMBER_VERIFICATION_SCAN_LIMIT)
          : Promise.resolve([]),
      ]);
      const usernames = signedUsernameByClerkId(signedUsers as SignedUserDoc[]);
      const matches: Array<{
        profile: MemberVerificationAdminProfile;
        score: number;
        updatedAt: number;
        id: string;
      }> = [];

      for (const row of scanned as ProfileDoc[]) {
        const classification = classifyMemberVerificationRow(row);
        if (classification.bucket !== expectedBucket) continue;
        const match = search
          ? findMemberVerificationSearchMatch(row, search, {
              currentUsername: usernames.get(row.clerkUserId),
              legacyUsername: row.plpUsername,
            })
          : null;
        if (search && !match) continue;
        matches.push({
          profile: publicSafeMemberVerificationProfile(row, classification),
          score: match?.score ?? 0,
          updatedAt: row.updatedAt,
          id: String(row._id),
        });
      }
      matches.sort(
        (left, right) =>
          left.score - right.score ||
          right.updatedAt - left.updatedAt ||
          left.id.localeCompare(right.id),
      );
      const rows = matches.slice(offset, offset + pageSize).map(({ profile }) => profile);
      const hasMore = offset + rows.length < matches.length;

      return {
        rows,
        nextCursor: hasMore
          ? memberVerificationCursor(section, search, offset + rows.length)
          : null,
        hasMore,
        totalMatched: matches.length,
        scannedCount: scanned.length,
        isDone: !hasMore,
        capped: scanned.length === MEMBER_VERIFICATION_SCAN_LIMIT,
      };
    }

    // Temporary legacy response for the already-deployed frontend. Phase 4A
    // frontend calls always include `section`, so this expensive path stops
    // receiving reactive traffic after the backward-compatible rollout.
    const allRows = (await ctx.db.query("profiles").collect()) as ProfileDoc[];
    const signedUsers = (await ctx.db.query("signedUsers").collect()) as SignedUserDoc[];
    const profileUpdateRequests = (await ctx.db
      .query("profileUpdateRequests")
      .withIndex("by_status", (q) => q.eq("status", "pending"))
      .collect()) as ProfileUpdateRequestDoc[];
    return buildMemberVerificationDashboard(allRows, {
      search: args.search,
      limit: args.limit,
      signedUsers,
      profileUpdateRequests,
    });
  },
});

export const getMemberVerificationCounts = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const [rows, pendingUpdates] = await Promise.all([
      ctx.db
        .query("profiles")
        .withIndex("by_updatedAt")
        .order("desc")
        .take(MEMBER_VERIFICATION_SCAN_LIMIT),
      ctx.db
        .query("profileUpdateRequests")
        .withIndex("by_status", (q) => q.eq("status", "pending"))
        .take(MEMBER_VERIFICATION_SCAN_LIMIT),
    ]);
    const visiblePendingUpdates = (
      await Promise.all(
        (pendingUpdates as ProfileUpdateRequestDoc[]).map(async (request) =>
          isVisibleProfileUpdate((await ctx.db.get(request.profileId)) as ProfileDoc | null),
        ),
      )
    ).filter(Boolean).length;
    const counts = {
      needsUpdate: 0,
      pendingReview: 0,
      profileUpdates: visiblePendingUpdates,
      needsReview: 0,
      verified: 0,
      rejected: 0,
      banned: 0,
    };
    for (const row of rows as ProfileDoc[]) {
      const bucket = classifyMemberVerificationRow(row).bucket;
      if (bucket === "needs_update") counts.needsUpdate += 1;
      if (bucket === "pending_review") counts.pendingReview += 1;
      if (bucket === "needs_review") counts.needsReview += 1;
      if (bucket === "verified_member") counts.verified += 1;
      if (bucket === "rejected") counts.rejected += 1;
      if (bucket === "banned") counts.banned += 1;
    }
    return {
      ...counts,
      authoritative:
        rows.length < MEMBER_VERIFICATION_SCAN_LIMIT &&
        pendingUpdates.length < MEMBER_VERIFICATION_SCAN_LIMIT,
      capped:
        rows.length >= MEMBER_VERIFICATION_SCAN_LIMIT ||
        pendingUpdates.length >= MEMBER_VERIFICATION_SCAN_LIMIT,
      scanLimit: MEMBER_VERIFICATION_SCAN_LIMIT,
    };
  },
});

export const getExistingUserImpactReport = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const rows = (await ctx.db.query("profiles").collect()) as ProfileDoc[];
    return getExistingUserImpact(rows);
  },
});

export const listMapAggregateExportRows = query({
  args: {
    adminToken: v.string(),
    includePending: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const rows = (await ctx.db.query("profiles").collect()) as ProfileDoc[];
    const buckets = new Map<
      string,
      {
        province: string;
        cityOrRegency: string;
        memberCount: number;
        verifiedMemberCount: number;
        pendingCount: number;
        updatedAt: number;
      }
    >();

    for (const row of rows) {
      const status = storedMemberStatus(row);
      if (!status) continue;
      if (status !== "verified_member" && !(args.includePending && status === "pending_review")) {
        continue;
      }
      const province = row.province?.trim();
      const city = row.cityOrRegency?.trim();
      if (!province || !city) continue;
      const key = `${row.provinceNormalized || province.toLowerCase()}|${
        row.cityOrRegencyNormalized || city.toLowerCase()
      }`;
      const bucket = buckets.get(key) ?? {
        province,
        cityOrRegency: city,
        memberCount: 0,
        verifiedMemberCount: 0,
        pendingCount: 0,
        updatedAt: 0,
      };
      bucket.memberCount += 1;
      if (status === "verified_member") bucket.verifiedMemberCount += 1;
      if (status === "pending_review") bucket.pendingCount += 1;
      bucket.updatedAt = Math.max(bucket.updatedAt, row.updatedAt ?? 0);
      buckets.set(key, bucket);
    }

    return { rows: Array.from(buckets.values()).sort((a, b) => b.memberCount - a.memberCount) };
  },
});

export const listMemberDetailExportRows = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const rows = (await ctx.db.query("profiles").collect()) as ProfileDoc[];
    return {
      rows: rows.map((row) => ({
        displayName: row.displayName ?? row.ingameNicknameDisplay ?? row.ingameNickname ?? "",
        plpUsername: row.plpUsername ?? "",
        mlbbNickname: row.ingameNicknameDisplay ?? row.ingameNickname ?? "",
        mainRole: row.mainRole ?? "",
        currentRank: row.currentRank ?? "",
        province: row.province ?? "",
        cityOrRegency: row.cityOrRegency ?? "",
        memberStatus: storedMemberStatus(row) ?? "needs_update",
        submittedAt: row.submittedAt ?? row.createdAt ?? "",
        approvedAt: row.approvedAt ?? "",
      })),
    };
  },
});

export const listPublicMapAggregate = query({
  args: {},
  handler: async (ctx) => {
    const rows = (await ctx.db
      .query("profiles")
      .withIndex("by_memberStatus", (q) => q.eq("memberStatus", "verified_member"))
      .collect()) as ProfileDoc[];
    const buckets = new Map<
      string,
      { province: string; cityOrRegency: string; memberCount: number }
    >();
    for (const row of rows) {
      const province = row.province?.trim();
      const city = row.cityOrRegency?.trim();
      if (!province || !city) continue;
      const key = `${row.provinceNormalized || province.toLowerCase()}|${
        row.cityOrRegencyNormalized || city.toLowerCase()
      }`;
      const bucket = buckets.get(key) ?? { province, cityOrRegency: city, memberCount: 0 };
      bucket.memberCount += 1;
      buckets.set(key, bucket);
    }
    return Array.from(buckets.values()).sort((a, b) => b.memberCount - a.memberCount);
  },
});

/**
 * Lookup by ingame nickname — used to dedupe before creating a new
 * profile so two users can't claim the same MLBB nickname.
 */
export const checkNicknameAvailable = query({
  args: { ingameNickname: v.string(), excludeClerkUserId: v.optional(v.string()) },
  handler: async (ctx, { ingameNickname, excludeClerkUserId }) => {
    const target = ingameNickname.trim().toLowerCase();
    if (!target) return { available: false, reason: "empty" };
    const existing = await ctx.db
      .query("profiles")
      .withIndex("by_ingameNickname", (q) => q.eq("ingameNickname", target))
      .collect();
    const others = existing.filter((p) => p.clerkUserId !== excludeClerkUserId);
    return {
      available: others.length === 0,
      reason: others.length === 0 ? null : "taken",
    };
  },
});

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

/**
 * Create a profile for the current Clerk user. Called from
 * /complete-profile after onboarding form submit. Idempotent-ish:
 * throws if a profile already exists for this clerkUserId so the
 * frontend can route to /profile (edit) instead.
 */
export const createProfile = mutation({
  args: {
    clerkUserId: v.string(),
    displayName: v.string(),
    plpUsername: v.optional(v.string()),
    discordUsername: v.optional(v.string()),
    whatsappName: v.string(),
    ingameNickname: v.string(),
    mobileLegendId: v.optional(v.string()),
    mlbbId: v.optional(v.string()),
    mlbbServer: v.optional(v.string()),
    mlbbServerId: v.optional(v.string()),
    mainRole: v.string(),
    secondaryRole: v.optional(v.string()),
    currentRank: v.string(),
    currentRankStars: v.optional(v.number()),
    usualPlayTime: v.optional(v.string()),
    province: v.string(),
    cityOrRegency: v.string(),
    district: v.optional(v.string()),
    alreadyJoinedCommunityGroup: v.string(),
    referralName: v.optional(v.string()),
    reasonToJoin: v.string(),
    cultureConsent: v.boolean(),
    notificationConsent: v.optional(v.boolean()),
    registrationMode: v.string(),
    allowNotifications: v.optional(v.boolean()),
    avatar: v.optional(v.string()),
    maritalStatus: v.optional(v.string()),
    eligibilityAttested: v.optional(v.boolean()),
    hasChildren: v.optional(v.boolean()),
    discoverySource: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    if (await isPrivilegedClerkUser(ctx, clerkUserId)) {
      throw new ConvexError("Akun admin tidak diproses sebagai member.");
    }

    if (args.notificationConsent !== true) {
      throw new ConvexError("Consent notifikasi wajib dicentang.");
    }

    // Dedupe — one profile per Clerk user.
    const existing = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .unique();
    if (existing) {
      throw new ConvexError("Profil sudah ada. Pakai update aja.");
    }

    const maritalStatus = validateNewApplicantEligibility(args);
    const profileInput = validateCreateProfileInput(args);
    if (!profileInput.mlbbServerId) {
      throw new ConvexError("Server ID MLBB wajib diisi.");
    }

    // Nickname dedupe.
    const nickClash = await ctx.db
      .query("profiles")
      .withIndex("by_ingameNickname", (q) => q.eq("ingameNickname", profileInput.ingameNickname))
      .first();
    if (nickClash) {
      throw new ConvexError("Nickname in-game ini udah dipakai user lain. Pilih yang lain.");
    }

    const now = Date.now();
    const id = await ctx.db.insert("profiles", {
      clerkUserId,
      displayName: profileInput.displayName,
      plpUsername: profileInput.plpUsername,
      discordUsername: profileInput.discordUsername,
      whatsappName: profileInput.whatsappName,
      ingameNickname: profileInput.ingameNickname,
      ingameNicknameDisplay: profileInput.ingameNicknameDisplay,
      mobileLegendId: profileInput.mobileLegendId,
      mlbbId: profileInput.mlbbId,
      mlbbServer: profileInput.mlbbServer,
      mlbbServerId: profileInput.mlbbServerId,
      mainRole: profileInput.mainRole,
      secondaryRole: profileInput.secondaryRole,
      currentRank: profileInput.currentRank,
      currentRankStars: profileInput.currentRankStars,
      usualPlayTime: profileInput.usualPlayTime,
      province: profileInput.province,
      provinceNormalized: profileInput.provinceNormalized,
      cityOrRegency: profileInput.cityOrRegency,
      cityOrRegencyNormalized: profileInput.cityOrRegencyNormalized,
      district: profileInput.district,
      districtNormalized: profileInput.districtNormalized,
      alreadyJoinedCommunityGroup: profileInput.alreadyJoinedCommunityGroup,
      referralName: profileInput.referralName,
      reasonToJoin: profileInput.reasonToJoin,
      cultureConsent: profileInput.cultureConsent,
      communityRulesAcceptedAt: now,
      notificationConsentAt: now,
      maritalStatus,
      eligibilityAttestedAt: now,
      hasChildren: profileInput.hasChildren,
      discoverySource: profileInput.discoverySource,
      memberStatus: "pending_review",
      ...waitingReconciliationPatch(now, "profile_completed"),
      submittedAt: now,
      participationStatus: "active",
      allowNotifications: args.allowNotifications ?? true,
      calendarConnected: false,
      registrationMode: profileInput.registrationMode,
      avatar: profileInput.avatar,
      createdAt: now,
      updatedAt: now,
    });
    const auditId = await ctx.db.insert("profileVerificationAuditLogs", {
      profileId: id,
      action: "member_status_changed",
      actorLabel: "Member",
      afterStatus: "pending_review",
      createdAt: now,
    });
    await notifyAdminPendingReview(ctx, id, profileInput.displayName, String(auditId));
    return { id };
  },
});

/**
 * Submit or resubmit the member verification form for the current user.
 * This is the canonical onboarding upsert: one row per Clerk user, never
 * duplicates. Edits by a verified member keep `verified_member`.
 */
export const submitOnboarding = mutation({
  args: {
    clerkUserId: v.string(),
    displayName: v.string(),
    plpUsername: v.optional(v.string()),
    discordUsername: v.optional(v.string()),
    whatsappName: v.string(),
    ingameNickname: v.string(),
    mobileLegendId: v.optional(v.string()),
    mlbbId: v.optional(v.string()),
    mlbbServer: v.optional(v.string()),
    mlbbServerId: v.optional(v.string()),
    mainRole: v.string(),
    secondaryRole: v.optional(v.string()),
    currentRank: v.string(),
    currentRankStars: v.optional(v.number()),
    usualPlayTime: v.optional(v.string()),
    province: v.string(),
    cityOrRegency: v.string(),
    district: v.optional(v.string()),
    alreadyJoinedCommunityGroup: v.string(),
    referralName: v.optional(v.string()),
    reasonToJoin: v.string(),
    cultureConsent: v.boolean(),
    notificationConsent: v.optional(v.boolean()),
    registrationMode: v.string(),
    allowNotifications: v.optional(v.boolean()),
    avatar: v.optional(v.string()),
    maritalStatus: v.optional(v.string()),
    eligibilityAttested: v.optional(v.boolean()),
    hasChildren: v.optional(v.boolean()),
    discoverySource: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    if (await isPrivilegedClerkUser(ctx, clerkUserId)) {
      throw new ConvexError("Akun admin tidak diproses sebagai member.");
    }
    const row = (await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .unique()) as ProfileDoc | null;

    if (args.notificationConsent !== true) {
      throw new ConvexError("Consent notifikasi wajib dicentang.");
    }
    const newApplicantFieldsSupplied =
      args.maritalStatus !== undefined || args.eligibilityAttested !== undefined;
    if ((!row || newApplicantFieldsSupplied) && !args.mlbbId?.trim()) {
      throw new ConvexError("ID MLBB wajib diisi.");
    }
    const maritalStatus = newApplicantFieldsSupplied
      ? validateNewApplicantEligibility(args)
      : undefined;
    const profileInput = validateCreateProfileInput(args);
    if (!row) {
      if (!maritalStatus) throw new ConvexError("Status pernikahan wajib dipilih.");
      if (!profileInput.mlbbServerId) {
        throw new ConvexError("Server ID MLBB wajib diisi.");
      }
      const now = Date.now();
      const id = await ctx.db.insert("profiles", {
        clerkUserId,
        displayName: profileInput.displayName,
        plpUsername: profileInput.plpUsername,
        discordUsername: profileInput.discordUsername,
        whatsappName: profileInput.whatsappName,
        ingameNickname: profileInput.ingameNickname,
        ingameNicknameDisplay: profileInput.ingameNicknameDisplay,
        mobileLegendId: profileInput.mobileLegendId,
        mlbbServer: profileInput.mlbbServer,
        mlbbId: profileInput.mlbbId,
        mlbbServerId: profileInput.mlbbServerId,
        mainRole: profileInput.mainRole,
        secondaryRole: profileInput.secondaryRole,
        currentRank: profileInput.currentRank,
        currentRankStars: profileInput.currentRankStars,
        usualPlayTime: profileInput.usualPlayTime,
        province: profileInput.province,
        provinceNormalized: profileInput.provinceNormalized,
        cityOrRegency: profileInput.cityOrRegency,
        cityOrRegencyNormalized: profileInput.cityOrRegencyNormalized,
        district: profileInput.district,
        districtNormalized: profileInput.districtNormalized,
        alreadyJoinedCommunityGroup: profileInput.alreadyJoinedCommunityGroup,
        referralName: profileInput.referralName,
        reasonToJoin: profileInput.reasonToJoin,
        cultureConsent: profileInput.cultureConsent,
        communityRulesAcceptedAt: now,
        notificationConsentAt: now,
        maritalStatus,
        eligibilityAttestedAt: now,
        hasChildren: profileInput.hasChildren,
        discoverySource: profileInput.discoverySource,
        memberStatus: "pending_review",
        ...waitingReconciliationPatch(now, "profile_completed"),
        submittedAt: now,
        participationStatus: "active",
        allowNotifications: args.allowNotifications ?? true,
        calendarConnected: false,
        registrationMode: profileInput.registrationMode,
        avatar: profileInput.avatar,
        createdAt: now,
        updatedAt: now,
      });
      const auditId = await ctx.db.insert("profileVerificationAuditLogs", {
        profileId: id,
        action: "member_status_changed",
        actorLabel: "Member",
        afterStatus: "pending_review",
        createdAt: now,
      });
      await notifyAdminPendingReview(ctx, id, profileInput.displayName, String(auditId));
      return { ok: true, memberStatus: "pending_review", profileId: id };
    }

    const alreadyJoinedCommunityGroup = profileInput.alreadyJoinedCommunityGroup;

    if (profileInput.ingameNickname !== row.ingameNickname) {
      const clash = await ctx.db
        .query("profiles")
        .withIndex("by_ingameNickname", (q) => q.eq("ingameNickname", profileInput.ingameNickname))
        .first();
      if (clash && clash.clerkUserId !== clerkUserId) {
        throw new ConvexError("Nickname in-game ini udah dipakai user lain. Pilih yang lain.");
      }
    }

    const now = Date.now();
    const currentStatus = storedMemberStatus(row);
    if (
      currentStatus === "rejected" ||
      currentStatus === "banned" ||
      row.moderationStatus === "blocked"
    ) {
      throw new ConvexError("Status member belum bisa update profile. Hubungi admin PLP.");
    }
    const proposedProfileUpdate = {
      displayName: profileInput.displayName,
      discordUsername: profileInput.discordUsername,
      whatsappName: profileInput.whatsappName,
      ingameNickname: profileInput.ingameNickname,
      ingameNicknameDisplay: profileInput.ingameNicknameDisplay,
      mobileLegendId: profileInput.mobileLegendId,
      mlbbId: profileInput.mlbbId,
      mlbbServer: profileInput.mlbbServer,
      mlbbServerId: profileInput.mlbbServerId,
      mainRole: profileInput.mainRole,
      secondaryRole: profileInput.secondaryRole,
      currentRank: profileInput.currentRank,
      currentRankStars: profileInput.currentRankStars,
      usualPlayTime: profileInput.usualPlayTime,
      province: profileInput.province,
      provinceNormalized: profileInput.provinceNormalized,
      cityOrRegency: profileInput.cityOrRegency,
      cityOrRegencyNormalized: profileInput.cityOrRegencyNormalized,
      district: profileInput.district,
      districtNormalized: profileInput.districtNormalized,
      alreadyJoinedCommunityGroup: profileInput.alreadyJoinedCommunityGroup,
      referralName: profileInput.referralName,
      reasonToJoin: profileInput.reasonToJoin,
      cultureConsent: profileInput.cultureConsent,
      communityRulesAcceptedAt: now,
      notificationConsentAt: now,
      ...(maritalStatus ? { maritalStatus, eligibilityAttestedAt: now } : {}),
      ...(profileInput.hasChildren !== undefined ? { hasChildren: profileInput.hasChildren } : {}),
      ...(profileInput.discoverySource !== undefined
        ? { discoverySource: profileInput.discoverySource }
        : {}),
      registrationMode: profileInput.registrationMode,
      allowNotifications: args.allowNotifications ?? row.allowNotifications ?? true,
      avatar: profileInput.avatar ?? row.avatar,
    };
    if (currentStatus === "verified_member") {
      return createOrReplacePendingProfileUpdateRequest(ctx, row, proposedProfileUpdate);
    }

    const nextStatus = "pending_review";
    const patch: Record<string, unknown> = {
      displayName: profileInput.displayName,
      discordUsername: profileInput.discordUsername,
      whatsappName: profileInput.whatsappName,
      ingameNickname: profileInput.ingameNickname,
      ingameNicknameDisplay: profileInput.ingameNicknameDisplay,
      mobileLegendId: profileInput.mobileLegendId,
      mlbbId: profileInput.mlbbId,
      mlbbServer: profileInput.mlbbServer,
      mlbbServerId: profileInput.mlbbServerId,
      mainRole: profileInput.mainRole,
      secondaryRole: profileInput.secondaryRole,
      currentRank: profileInput.currentRank,
      currentRankStars: profileInput.currentRankStars,
      usualPlayTime: profileInput.usualPlayTime,
      province: profileInput.province,
      provinceNormalized: profileInput.provinceNormalized,
      cityOrRegency: profileInput.cityOrRegency,
      cityOrRegencyNormalized: profileInput.cityOrRegencyNormalized,
      district: profileInput.district,
      districtNormalized: profileInput.districtNormalized,
      alreadyJoinedCommunityGroup,
      referralName: profileInput.referralName,
      reasonToJoin: profileInput.reasonToJoin,
      cultureConsent: profileInput.cultureConsent,
      communityRulesAcceptedAt: now,
      notificationConsentAt: now,
      ...(maritalStatus ? { maritalStatus, eligibilityAttestedAt: now } : {}),
      ...(profileInput.hasChildren !== undefined ? { hasChildren: profileInput.hasChildren } : {}),
      ...(profileInput.discoverySource !== undefined
        ? { discoverySource: profileInput.discoverySource }
        : {}),
      memberStatus: nextStatus,
      ...waitingReconciliationPatch(now, "profile_updated"),
      submittedAt: now,
      needsReviewReason: undefined,
      rejectedReason: undefined,
      bannedReason: undefined,
      participationStatus: row.participationStatus ?? "active",
      allowNotifications: args.allowNotifications ?? row.allowNotifications ?? true,
      calendarConnected: row.calendarConnected ?? false,
      registrationMode: profileInput.registrationMode,
      avatar: profileInput.avatar ?? row.avatar,
      updatedAt: now,
    };
    if (profileInput.plpUsername !== undefined) patch.plpUsername = profileInput.plpUsername;
    await ctx.db.patch(row._id as never, patch);

    if (currentStatus !== "pending_review") {
      const auditId = await ctx.db.insert("profileVerificationAuditLogs", {
        profileId: row._id as Id<"profiles">,
        action: "member_status_changed",
        actorLabel: "Member",
        beforeStatus: currentStatus ?? undefined,
        afterStatus: nextStatus,
        createdAt: now,
      });
      await notifyAdminPendingReview(
        ctx,
        row._id as Id<"profiles">,
        profileInput.displayName,
        String(auditId),
      );
    }

    return { ok: true, memberStatus: nextStatus, profileId: row._id };
  },
});

/**
 * Update an existing profile. Caller must pass clerkUserId — only
 * the row owned by that user is updated. Partial updates are
 * supported via optional fields.
 */
export const updateProfile = mutation({
  args: {
    clerkUserId: v.string(),
    patch: v.object({
      displayName: v.optional(v.string()),
      plpUsername: v.optional(v.string()),
      discordUsername: v.optional(v.string()),
      whatsappName: v.optional(v.string()),
      ingameNickname: v.optional(v.string()),
      mobileLegendId: v.optional(v.string()),
      mlbbId: v.optional(v.string()),
      mlbbServer: v.optional(v.string()),
      mlbbServerId: v.optional(v.string()),
      mainRole: v.optional(v.string()),
      secondaryRole: v.optional(v.string()),
      currentRank: v.optional(v.string()),
      currentRankStars: v.optional(v.number()),
      usualPlayTime: v.optional(v.string()),
      province: v.optional(v.string()),
      cityOrRegency: v.optional(v.string()),
      district: v.optional(v.string()),
      alreadyJoinedCommunityGroup: v.optional(v.string()),
      referralName: v.optional(v.string()),
      reasonToJoin: v.optional(v.string()),
      cultureConsent: v.optional(v.boolean()),
      participationStatus: v.optional(v.string()),
      allowNotifications: v.optional(v.boolean()),
      calendarConnected: v.optional(v.boolean()),
      registrationMode: v.optional(v.string()),
      avatar: v.optional(v.string()),
    }),
  },
  handler: async (ctx, { patch }) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    if (await isPrivilegedClerkUser(ctx, clerkUserId)) {
      throw new ConvexError("Akun admin tidak diproses sebagai member.");
    }

    const row = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .unique();
    if (!row) throw new ConvexError("Profil belum dibuat.");
    const currentStatus = storedMemberStatus(row as ProfileDoc);
    const currentStoredStatus = storedMemberStatus(row as ProfileDoc);
    if (
      currentStatus === "rejected" ||
      currentStatus === "banned" ||
      row.moderationStatus === "blocked"
    ) {
      throw new ConvexError("Status member belum bisa update profile. Hubungi admin PLP.");
    }

    const cleanPatch = validateProfilePatch({
      ...patch,
      currentRank:
        patch.currentRank ?? (patch.currentRankStars !== undefined ? row.currentRank : undefined),
    });
    const alreadyJoinedCommunityGroup = cleanPatch.alreadyJoinedCommunityGroup;
    assertDistinctRoles(
      cleanPatch.mainRole ?? row.mainRole,
      patch.secondaryRole !== undefined ? cleanPatch.secondaryRole : row.secondaryRole,
    );

    const updates: Record<string, unknown> = {};

    if (patch.displayName !== undefined) {
      updates.displayName = cleanPatch.displayName;
    }
    if (patch.plpUsername !== undefined) {
      updates.plpUsername = cleanPatch.plpUsername;
    }
    if (patch.discordUsername !== undefined) {
      updates.discordUsername = cleanPatch.discordUsername;
    }
    if (patch.whatsappName !== undefined) {
      updates.whatsappName = cleanPatch.whatsappName;
    }
    if (patch.ingameNickname !== undefined) {
      const display = cleanPatch.ingameNicknameDisplay!;
      const next = cleanPatch.ingameNickname!;
      if (next !== row.ingameNickname) {
        const clash = await ctx.db
          .query("profiles")
          .withIndex("by_ingameNickname", (q) => q.eq("ingameNickname", next))
          .first();
        if (clash && clash.clerkUserId !== clerkUserId) {
          throw new ConvexError("Nickname udah dipakai user lain.");
        }
      }
      updates.ingameNickname = next;
      // Always refresh the display copy so re-saving fixes legacy
      // lowercased rows with the user's intended casing.
      updates.ingameNicknameDisplay = display;
    }
    if (patch.mobileLegendId !== undefined || patch.mlbbId !== undefined) {
      updates.mobileLegendId = cleanPatch.mobileLegendId ?? cleanPatch.mlbbId;
      updates.mlbbId = cleanPatch.mlbbId ?? cleanPatch.mobileLegendId;
    }
    if (patch.mlbbServer !== undefined || patch.mlbbServerId !== undefined) {
      updates.mlbbServer = cleanPatch.mlbbServer ?? cleanPatch.mlbbServerId;
      updates.mlbbServerId = cleanPatch.mlbbServerId ?? cleanPatch.mlbbServer;
    }
    if (patch.mainRole !== undefined) {
      updates.mainRole = cleanPatch.mainRole;
    }
    if (patch.secondaryRole !== undefined) {
      updates.secondaryRole = cleanPatch.secondaryRole;
    }
    if (patch.currentRank !== undefined) {
      updates.currentRank = cleanPatch.currentRank;
    }
    if (patch.currentRankStars !== undefined || patch.currentRank !== undefined) {
      updates.currentRankStars = cleanPatch.currentRankStars;
    }
    if (patch.usualPlayTime !== undefined) {
      updates.usualPlayTime = cleanPatch.usualPlayTime;
    }
    if (patch.province !== undefined) {
      updates.province = cleanPatch.province;
      updates.provinceNormalized = cleanPatch.provinceNormalized;
    }
    if (patch.cityOrRegency !== undefined) {
      updates.cityOrRegency = cleanPatch.cityOrRegency;
      updates.cityOrRegencyNormalized = cleanPatch.cityOrRegencyNormalized;
    }
    if (patch.district !== undefined) {
      updates.district = cleanPatch.district;
      updates.districtNormalized = cleanPatch.districtNormalized;
    }
    if (patch.alreadyJoinedCommunityGroup !== undefined) {
      updates.alreadyJoinedCommunityGroup = alreadyJoinedCommunityGroup;
    }
    if (patch.referralName !== undefined) {
      updates.referralName = cleanPatch.referralName;
    }
    if (patch.reasonToJoin !== undefined) {
      updates.reasonToJoin = cleanPatch.reasonToJoin;
    }
    if (patch.cultureConsent !== undefined) {
      updates.cultureConsent = cleanPatch.cultureConsent;
    }
    if (patch.participationStatus !== undefined) {
      updates.participationStatus = cleanPatch.participationStatus;
    }
    if (patch.allowNotifications !== undefined) {
      updates.allowNotifications = patch.allowNotifications;
    }
    if (patch.calendarConnected !== undefined) {
      updates.calendarConnected = patch.calendarConnected;
    }
    if (patch.registrationMode !== undefined) {
      updates.registrationMode = cleanPatch.registrationMode;
    }
    if (patch.avatar !== undefined) {
      updates.avatar = cleanPatch.avatar;
    }

    if (Object.keys(updates).length === 0) {
      // No-op — return existing row id without touching the DB.
      return { id: row._id };
    }

    if (currentStatus === "verified_member") {
      return createOrReplacePendingProfileUpdateRequest(ctx, row as ProfileDoc, updates);
    }

    const now = Date.now();
    const mergedRow = {
      ...(row as ProfileDoc),
      ...updates,
    };
    if (hasCompleteVerificationSubmission(mergedRow)) {
      updates.memberStatus = "pending_review";
      Object.assign(updates, waitingReconciliationPatch(now, "profile_updated"));
      updates.submittedAt = now;
      updates.needsReviewReason = undefined;
      updates.rejectedReason = undefined;
      updates.bannedReason = undefined;
    } else if (currentStoredStatus === "pending_review") {
      updates.memberStatus = "needs_update";
    }

    updates.updatedAt = now;
    await ctx.db.patch(row._id, updates);
    if (updates.memberStatus === "pending_review" && currentStatus !== "pending_review") {
      const auditId = await ctx.db.insert("profileVerificationAuditLogs", {
        profileId: row._id as Id<"profiles">,
        action: "member_status_changed",
        actorLabel: "Member",
        beforeStatus: currentStatus ?? undefined,
        afterStatus: "pending_review",
        createdAt: now,
      });
      await notifyAdminPendingReview(
        ctx,
        row._id as Id<"profiles">,
        typeof updates.displayName === "string" ? updates.displayName : row.displayName,
        String(auditId),
      );
    }
    return { id: row._id, memberStatus: updates.memberStatus ?? row.memberStatus };
  },
});

export const getMyPendingProfileUpdate = query({
  args: { clerkUserId: v.string() },
  handler: async (ctx) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    const row = (await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .unique()) as ProfileDoc | null;
    if (!row) return null;
    const request = (await ctx.db
      .query("profileUpdateRequests")
      .withIndex("by_profileId_status", (q) =>
        q.eq("profileId", row._id as never).eq("status", "pending"),
      )
      .first()) as ProfileUpdateRequestDoc | null;
    if (!request) return null;
    return {
      requestId: request._id,
      status: request.status,
      changedFields: request.changedFields,
      submittedAt: request.submittedAt,
    };
  },
});

export const approveProfileUpdateRequest = mutation({
  args: {
    adminToken: v.string(),
    requestId: v.id("profileUpdateRequests"),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    const request = (await ctx.db.get(args.requestId)) as ProfileUpdateRequestDoc | null;
    if (!request) throw new ConvexError("Request update profile tidak ditemukan.");
    if (request.status !== "pending")
      throw new ConvexError("Request update profile sudah diproses.");
    const profile = (await ctx.db.get(request.profileId as never)) as ProfileDoc | null;
    if (!profile) throw new ConvexError("Profil tidak ditemukan.");
    if (storedMemberStatus(profile) !== "verified_member") {
      throw new ConvexError("Hanya update verified member yang bisa diapprove.");
    }
    if (profile.moderationStatus === "blocked") {
      throw new ConvexError("Blocked member tidak bisa diapprove update profile.");
    }

    const now = Date.now();
    const approvalPatch = buildProfileUpdateApprovalPatch({ request, now });
    await ctx.db.patch(profile._id as never, {
      ...approvalPatch,
      ...waitingReconciliationPatch(now, "profile_update_approved"),
    });
    await ctx.db.patch(args.requestId, {
      status: "approved",
      reviewedAt: now,
      reviewedBy: admin.label ?? "Admin PLP",
      updatedAt: now,
    });
    await ctx.db.insert("profileVerificationAuditLogs", {
      profileId: profile._id as never,
      action: "profile_update_approved",
      actorLabel: admin.label ?? "Admin PLP",
      beforeStatus: "verified_member",
      afterStatus: "verified_member",
      reason: request.changedFields.join(", ").slice(0, 500),
      createdAt: now,
    });
    await resolveAdminOperationalNotifications(ctx, {
      sourceType: "profile_update",
      sourceReference: String(args.requestId),
    });
    return { ok: true, requestId: args.requestId, profileId: profile._id, status: "approved" };
  },
});

export const rejectProfileUpdateRequest = mutation({
  args: {
    adminToken: v.string(),
    requestId: v.id("profileUpdateRequests"),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    const request = (await ctx.db.get(args.requestId)) as ProfileUpdateRequestDoc | null;
    if (!request) throw new ConvexError("Request update profile tidak ditemukan.");
    if (request.status !== "pending")
      throw new ConvexError("Request update profile sudah diproses.");
    const profile = (await ctx.db.get(request.profileId as never)) as ProfileDoc | null;
    if (!profile) throw new ConvexError("Profil tidak ditemukan.");
    const now = Date.now();
    const rejectionReason = args.reason?.trim() ? args.reason.trim().slice(0, 500) : undefined;
    await ctx.db.patch(args.requestId, {
      status: "rejected",
      reviewedAt: now,
      reviewedBy: admin.label ?? "Admin PLP",
      rejectionReason,
      updatedAt: now,
    });
    await ctx.db.insert("profileVerificationAuditLogs", {
      profileId: profile._id as never,
      action: "profile_update_rejected",
      actorLabel: admin.label ?? "Admin PLP",
      beforeStatus: "verified_member",
      afterStatus: "verified_member",
      reason: rejectionReason ?? request.changedFields.join(", ").slice(0, 500),
      createdAt: now,
    });
    await resolveAdminOperationalNotifications(ctx, {
      sourceType: "profile_update",
      sourceReference: String(args.requestId),
    });
    return { ok: true, requestId: args.requestId, profileId: profile._id, status: "rejected" };
  },
});

export const updateMemberVerificationStatus = mutation({
  args: {
    adminToken: v.string(),
    profileId: v.id("profiles"),
    status: reviewStatusValidator,
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = (await requireAdminCapability(ctx, args.adminToken, "member_review")).session;
    const row = (await ctx.db.get(args.profileId)) as ProfileDoc | null;
    if (!row) throw new ConvexError("Profil tidak ditemukan.");
    await assertMemberAutomationTarget(ctx, row);
    const nextStatus = validateMemberStatus(args.status);
    const beforeStatus = classifyMemberVerificationRow(row).bucket;
    const currentStatus = storedMemberStatus(row);
    if (beforeStatus === nextStatus) {
      throw new ConvexError("Status member tidak berubah.");
    }
    if (
      nextStatus === "verified_member" &&
      currentStatus !== "pending_review" &&
      currentStatus !== "needs_review"
    ) {
      throw new ConvexError(
        "Profile harus submit form terbaru dulu sebelum bisa diapprove jadi verified member.",
      );
    }
    if (nextStatus === "pending_review" && !hasCompleteVerificationSubmission(row)) {
      throw new ConvexError("Profil belum lengkap. Lengkapi data verifikasi dulu sebelum restore.");
    }

    const now = Date.now();
    const reason = args.reason?.trim() ? args.reason.trim().slice(0, 500) : undefined;
    const patch: Record<string, unknown> = {
      memberStatus: nextStatus,
      updatedAt: now,
    };
    if (nextStatus === "verified_member") {
      if (!hasVerifiedMembershipProof(row)) {
        throw new ConvexError("Keanggotaan WhatsApp belum dibuktikan Hermes.");
      }
      patch.approvedAt = now;
      patch.approvedBy = admin.label ?? "Admin PLP";
      patch.needsReviewReason = undefined;
      patch.rejectedReason = undefined;
      patch.bannedReason = undefined;
    }
    if (nextStatus === "needs_review") {
      patch.needsReviewReason = reason;
    }
    if (nextStatus === "rejected") {
      patch.rejectedReason = reason;
      patch.rejectedAt = now;
    }
    if (nextStatus === "banned") {
      patch.bannedReason = reason;
      patch.bannedAt = now;
    }
    if (nextStatus === "pending_review") {
      patch.needsReviewReason = undefined;
      patch.rejectedReason = undefined;
      patch.bannedReason = undefined;
    }

    await ctx.db.patch(args.profileId, patch);
    const auditId = await ctx.db.insert("profileVerificationAuditLogs", {
      profileId: args.profileId,
      action: "member_status_changed",
      actorLabel: admin.label ?? "Admin PLP",
      beforeStatus,
      afterStatus: nextStatus,
      reason,
      createdAt: now,
    });
    if (beforeStatus === "pending_review" && nextStatus !== "pending_review") {
      await resolveMemberReviewNotifications(ctx, args.profileId);
    }
    if (nextStatus === "pending_review") {
      await notifyAdminPendingReview(ctx, args.profileId, row.displayName, String(auditId));
    }

    return { memberStatus: nextStatus };
  },
});

function verificationReason(defaultReason: string): string {
  return defaultReason.slice(0, 500);
}

export function buildMemberVerificationPatch(input: {
  beforeStatus: AdminVerificationStatus | null;
  nextStatus: MemberStatus;
  adminLabel?: string;
  now: number;
  moderationStatus?: string | null;
}): Record<string, unknown> {
  const patch: Record<string, unknown> = {
    memberStatus: input.nextStatus,
    updatedAt: input.now,
  };

  if (input.nextStatus === "verified_member") {
    patch.approvedAt = input.now;
    patch.approvedBy = input.adminLabel ?? "Admin PLP";
    patch.needsReviewReason = undefined;
    patch.rejectedReason = undefined;
    patch.bannedReason = undefined;
    if (input.moderationStatus === "blocked") patch.moderationStatus = "normal";
  }
  if (input.nextStatus === "needs_review") {
    patch.needsReviewReason = verificationReason("Butuh review ulang dari admin PLP.");
  }
  if (input.nextStatus === "rejected") {
    patch.rejectedReason = verificationReason("Rejected by admin PLP.");
    patch.rejectedAt = input.now;
  }
  if (input.nextStatus === "banned") {
    patch.bannedReason = verificationReason("Banned by admin PLP.");
    patch.bannedAt = input.now;
    patch.moderationStatus = "blocked";
  }
  if (input.nextStatus === "pending_review") {
    patch.needsReviewReason = undefined;
    patch.rejectedReason = undefined;
    patch.bannedReason = undefined;
    if (input.beforeStatus === "banned") patch.moderationStatus = "normal";
  }

  return patch;
}

export async function applyMemberVerificationAction(
  ctx: MutationCtx,
  args: { profileId: Id<"profiles"> },
  nextStatus: MemberStatus,
  admin: { label?: string },
  approval?: {
    sourceType: "community_invite_join_claim";
    sourceId: string;
    campaignRecipientId: Id<"notificationCampaignRecipients">;
    idempotencyKey: string;
  },
) {
  const row = (await ctx.db.get(args.profileId)) as ProfileDoc | null;
  if (!row) throw new ConvexError("Profil tidak ditemukan.");
  await assertMemberAutomationTarget(ctx, row);
  const beforeStatus = classifyMemberVerificationRow(row).bucket;
  const currentStatus = storedMemberStatus(row);
  if (beforeStatus === nextStatus) {
    throw new ConvexError("Status member tidak berubah.");
  }
  if (
    nextStatus === "pending_review" &&
    row.moderationStatus === "blocked" &&
    beforeStatus !== "banned"
  ) {
    throw new ConvexError("Blocked moderation profile tidak aman untuk restore pending.");
  }
  if (
    nextStatus === "verified_member" &&
    currentStatus !== "pending_review" &&
    currentStatus !== "needs_review"
  ) {
    throw new ConvexError(
      "Profile harus submit form terbaru dulu sebelum bisa diapprove jadi verified member.",
    );
  }
  if (nextStatus === "verified_member" && !hasCompleteVerificationSubmission(row)) {
    throw new ConvexError("Profil belum lengkap. Lengkapi data verifikasi dulu sebelum approve.");
  }
  if (nextStatus === "verified_member" && !hasVerifiedMembershipProof(row)) {
    throw new ConvexError("Keanggotaan WhatsApp belum dibuktikan Hermes.");
  }

  const now = Date.now();
  const patch = buildMemberVerificationPatch({
    beforeStatus,
    nextStatus,
    adminLabel: admin.label,
    now,
    moderationStatus: row.moderationStatus,
  });
  await ctx.db.patch(args.profileId, patch);
  const auditId = await ctx.db.insert("profileVerificationAuditLogs", {
    profileId: args.profileId,
    action: "member_status_changed",
    actorLabel: admin.label ?? "Admin PLP",
    beforeStatus,
    afterStatus: nextStatus,
    reason:
      typeof patch.needsReviewReason === "string"
        ? patch.needsReviewReason
        : typeof patch.rejectedReason === "string"
          ? patch.rejectedReason
          : typeof patch.bannedReason === "string"
            ? patch.bannedReason
            : undefined,
    approvalSourceType: approval?.sourceType,
    approvalSourceId: approval?.sourceId,
    campaignRecipientId: approval?.campaignRecipientId,
    idempotencyKey: approval?.idempotencyKey,
    createdAt: now,
  });
  if (beforeStatus === "pending_review" && nextStatus !== "pending_review") {
    await resolveMemberReviewNotifications(ctx, args.profileId);
  }
  if (nextStatus === "pending_review") {
    await notifyAdminPendingReview(ctx, args.profileId, row.displayName, String(auditId));
  }
  return {
    ok: true,
    profileId: args.profileId,
    memberStatus: nextStatus,
    transitionedAt: now,
    auditId,
  };
}

export const approveMemberVerificationProfile = mutation({
  args: {
    adminToken: v.string(),
    profileId: v.id("profiles"),
  },
  handler: async (ctx, args) => {
    const admin = (await requireAdminCapability(ctx, args.adminToken, "member_review")).session;
    return applyMemberVerificationAction(ctx, args, "verified_member", admin);
  },
});

export const markMemberVerificationNeedsReview = mutation({
  args: {
    adminToken: v.string(),
    profileId: v.id("profiles"),
  },
  handler: async (ctx, args) => {
    const admin = (await requireAdminCapability(ctx, args.adminToken, "member_review")).session;
    return applyMemberVerificationAction(ctx, args, "needs_review", admin);
  },
});

export const rejectMemberVerificationProfile = mutation({
  args: {
    adminToken: v.string(),
    profileId: v.id("profiles"),
  },
  handler: async (ctx, args) => {
    const admin = (await requireAdminCapability(ctx, args.adminToken, "member_review")).session;
    return applyMemberVerificationAction(ctx, args, "rejected", admin);
  },
});

export const banMemberVerificationProfile = mutation({
  args: {
    adminToken: v.string(),
    profileId: v.id("profiles"),
  },
  handler: async (ctx, args) => {
    const admin = (await requireAdminCapability(ctx, args.adminToken, "member_review")).session;
    return applyMemberVerificationAction(ctx, args, "banned", admin);
  },
});

export const restoreMemberVerificationPending = mutation({
  args: {
    adminToken: v.string(),
    profileId: v.id("profiles"),
  },
  handler: async (ctx, args) => {
    const admin = (await requireAdminCapability(ctx, args.adminToken, "member_review")).session;
    return applyMemberVerificationAction(ctx, args, "pending_review", admin);
  },
});

export const bulkVerifyExistingProfiles = mutation({
  args: {
    adminToken: v.string(),
    dryRun: v.optional(v.boolean()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    const rows = (await ctx.db.query("profiles").collect()) as ProfileDoc[];
    const eligible: ProfileDoc[] = [];
    let skippedBlockedCount = 0;
    let skippedIncompleteCount = 0;
    let skippedAlreadyStatusedCount = 0;
    let skippedPrivilegedCount = 0;

    for (const row of rows) {
      if (row.memberStatus) {
        skippedAlreadyStatusedCount += 1;
      } else if (row.moderationStatus === "blocked") {
        skippedBlockedCount += 1;
      } else if (await isPrivilegedClerkUser(ctx, row.clerkUserId)) {
        skippedPrivilegedCount += 1;
      } else if (isTrustedExistingMemberProfile(row)) {
        eligible.push(row);
      } else {
        skippedIncompleteCount += 1;
      }
    }

    const limit = Math.min(Math.max(args.limit ?? 500, 1), 1000);
    const selected = eligible.slice(0, limit);
    const now = Date.now();
    const affectedProfileIds: unknown[] = [];

    if (!args.dryRun) {
      for (const row of selected) {
        await ctx.db.patch(row._id as never, {
          memberStatus: "verified_member",
          approvedAt: now,
          approvedBy: admin.label ?? "Admin PLP",
          updatedAt: now,
        });
        await ctx.db.insert("profileVerificationAuditLogs", {
          profileId: row._id as never,
          action: "legacy_profile_bulk_verified",
          actorLabel: admin.label ?? "Admin PLP",
          beforeStatus: "needs_update",
          afterStatus: "verified_member",
          reason: "Verified via legacy active profile safety migration.",
          createdAt: now,
        });
        affectedProfileIds.push(row._id);
      }
    }

    return {
      ok: true,
      dryRun: args.dryRun !== false,
      verifiedCount: args.dryRun === false ? selected.length : 0,
      skippedBlockedCount,
      skippedIncompleteCount,
      skippedAlreadyStatusedCount,
      skippedPrivilegedCount,
      affectedProfileIds,
      eligible: eligible.length,
      processed: selected.length,
      remainingEligible: Math.max(eligible.length - selected.length, 0),
      impact: getExistingUserImpact(rows),
    };
  },
});

// Re-export enums for the frontend so the form picker matches the
// server-side validator exactly. Avoids drift.
export { MEMBER_STATUSES, PROFILE_RANKS, PROFILE_REGISTRATION_MODES, PROFILE_ROLES };
