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
import { mutation, query } from "./_generated/server";
import { requireCurrentClerkUserId } from "./authz";
import { requireAdmin } from "./admin_auth";
import {
  MEMBER_STATUSES,
  PROFILE_RANKS,
  PROFILE_REGISTRATION_MODES,
  PROFILE_ROLES,
  assertDistinctRoles,
  validateMemberStatus,
  validateCreateProfileInput,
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
  memberStatus?: MemberStatus;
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

type SignedUserDoc = {
  _id: unknown;
  clerkUserId: string;
  profileId?: unknown;
  profileStatus?: string;
};

type AdminVerificationStatus = MemberStatus | "needs_completion" | "legacy_without_status";

export type MemberVerificationAdminProfile = {
  profileId: unknown;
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
  memberStatus: AdminVerificationStatus;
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

export type MemberVerificationCounts = {
  needsCompletion: number;
  pendingReview: number;
  needsReview: number;
  verified: number;
  rejected: number;
  banned: number;
  legacyWithoutStatus: number;
};

type MemberVerificationDashboard = {
  counts: MemberVerificationCounts;
  needsCompletion: MemberVerificationAdminProfile[];
  pendingReview: MemberVerificationAdminProfile[];
  needsReview: MemberVerificationAdminProfile[];
  verified: MemberVerificationAdminProfile[];
  rejected: MemberVerificationAdminProfile[];
  banned: MemberVerificationAdminProfile[];
  legacy: MemberVerificationAdminProfile[];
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

function canonicalMemberStatus(row: { memberStatus?: string | null }): MemberStatus {
  if (row.memberStatus && (MEMBER_STATUSES as readonly string[]).includes(row.memberStatus)) {
    return row.memberStatus as MemberStatus;
  }
  return "pending_review";
}

function storedMemberStatus(row: { memberStatus?: string | null }): MemberStatus | null {
  if (row.memberStatus && (MEMBER_STATUSES as readonly string[]).includes(row.memberStatus)) {
    return row.memberStatus as MemberStatus;
  }
  return null;
}

function hasText(value: string | null | undefined): boolean {
  return typeof value === "string" && value.trim().length > 0;
}

export function hasCompleteVerificationSubmission(row: {
  displayName?: string | null;
  plpUsername?: string | null;
  whatsappName?: string | null;
  ingameNickname?: string | null;
  ingameNicknameDisplay?: string | null;
  mobileLegendId?: string | null;
  mlbbServer?: string | null;
  mainRole?: string | null;
  currentRank?: string | null;
  province?: string | null;
  cityOrRegency?: string | null;
  reasonToJoin?: string | null;
  cultureConsent?: boolean | null;
}): boolean {
  return (
    hasText(row.displayName) &&
    (hasText(row.plpUsername) ||
      hasText(row.whatsappName) ||
      hasText(row.ingameNicknameDisplay) ||
      hasText(row.ingameNickname)) &&
    (hasText(row.ingameNicknameDisplay) || hasText(row.ingameNickname)) &&
    hasText(row.mobileLegendId) &&
    hasText(row.mlbbServer) &&
    hasText(row.mainRole) &&
    hasText(row.currentRank) &&
    hasText(row.province) &&
    hasText(row.cityOrRegency) &&
    hasText(row.reasonToJoin) &&
    row.cultureConsent === true
  );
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
      const status = canonicalMemberStatus(row);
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
    usersThatWouldBecomePendingReview: profilesWithoutMemberStatus,
    safeBulkVerifyEligible,
    missingStatusBlockedByModeration,
    missingStatusIncompleteOrUnknown,
    eligibleForBulkVerify: safeBulkVerifyEligible,
    excludedBlocked: missingStatusBlockedByModeration,
    excludedIncomplete: missingStatusIncompleteOrUnknown,
    alreadyVerified: counts.verified_member,
    alreadyRejectedBannedNeedsReview,
    adminLockoutRisk: "none_admin_routes_are_not_member_gated",
    legacyFallbackActive: true,
  };
}

function publicSafeAdminProfile(row: ProfileDoc) {
  return {
    _id: row._id,
    displayName: row.displayName ?? row.whatsappName ?? null,
    plpUsername: row.plpUsername ?? null,
    discordUsername: row.discordUsername ?? null,
    whatsappName: row.whatsappName ?? null,
    mlbbNickname: row.ingameNicknameDisplay ?? row.ingameNickname ?? null,
    mlbbId: row.mobileLegendId ?? null,
    mlbbServer: row.mlbbServer ?? null,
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
    memberStatus: canonicalMemberStatus(row),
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

function maskMlbbId(value: string | null | undefined): string {
  if (!value) return "-";
  if (value.length <= 4) return "***";
  return `${value.slice(0, 3)}***${value.slice(-2)}`;
}

function publicSafeMemberVerificationProfile(
  row: ProfileDoc,
  memberStatus: AdminVerificationStatus,
): MemberVerificationAdminProfile {
  return {
    profileId: row._id,
    displayName: row.displayName ?? row.whatsappName ?? null,
    plpUsername: row.plpUsername ?? null,
    discordUsername: row.discordUsername ?? null,
    whatsappDisplayName: row.whatsappName ?? null,
    mlbbNickname: row.ingameNicknameDisplay ?? row.ingameNickname ?? null,
    mlbbIdMasked: maskMlbbId(row.mobileLegendId),
    mlbbServer: row.mlbbServer ?? null,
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
    memberStatus,
    moderationStatus: row.moderationStatus ?? null,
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

function matchesVerificationSearch(row: ProfileDoc, search: string): boolean {
  if (!search) return true;
  return [
    row.displayName,
    row.plpUsername,
    row.discordUsername,
    row.whatsappName,
    row.ingameNicknameDisplay,
    row.ingameNickname,
    row.mobileLegendId,
    row.mlbbServer,
    row.mainRole,
    row.currentRank,
    row.usualPlayTime,
    row.province,
    row.cityOrRegency,
    row.district,
    row.referralName,
    row.reasonToJoin,
  ]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .join(" ")
    .toLowerCase()
    .includes(search);
}

export function buildMemberVerificationDashboard(
  rows: ProfileDoc[],
  options: { search?: string; limit?: number; signedUsers?: SignedUserDoc[] } = {},
): MemberVerificationDashboard {
  const search = (options.search ?? "").trim().toLowerCase();
  const limit = Math.min(Math.max(options.limit ?? 1000, 1), 2000);
  const filtered = rows.filter((row) => matchesVerificationSearch(row, search)).slice(0, limit);
  const dashboard: MemberVerificationDashboard = {
    counts: {
      needsCompletion: 0,
      pendingReview: 0,
      needsReview: 0,
      verified: 0,
      rejected: 0,
      banned: 0,
      legacyWithoutStatus: 0,
    },
    needsCompletion: [],
    pendingReview: [],
    needsReview: [],
    verified: [],
    rejected: [],
    banned: [],
    legacy: [],
    rolloutReport: getExistingUserImpact(rows),
    diagnostics: buildMemberVerificationDiagnostics(rows, options.signedUsers ?? []),
  };

  for (const row of filtered) {
    const status = storedMemberStatus(row);
    if (row.moderationStatus === "blocked" || status === "banned") {
      const profile = publicSafeMemberVerificationProfile(row, "banned");
      dashboard.banned.push(profile);
      continue;
    }
    if (status === "rejected") {
      dashboard.rejected.push(publicSafeMemberVerificationProfile(row, "rejected"));
      continue;
    }
    if (status === "verified_member") {
      dashboard.verified.push(publicSafeMemberVerificationProfile(row, "verified_member"));
      continue;
    }
    if (status === "needs_review") {
      dashboard.needsReview.push(publicSafeMemberVerificationProfile(row, "needs_review"));
      continue;
    }
    if (status === "pending_review" && hasCompleteVerificationSubmission(row)) {
      const profile = publicSafeMemberVerificationProfile(row, "pending_review");
      dashboard.pendingReview.push(profile);
      continue;
    }
    if (status === "pending_review") {
      dashboard.needsCompletion.push(publicSafeMemberVerificationProfile(row, "needs_completion"));
      continue;
    }
    if (!status && isTrustedExistingMemberProfile(row)) {
      dashboard.legacy.push(publicSafeMemberVerificationProfile(row, "legacy_without_status"));
      continue;
    }
    if (!status) {
      dashboard.needsCompletion.push(publicSafeMemberVerificationProfile(row, "needs_completion"));
    }
  }

  dashboard.counts.needsCompletion = dashboard.needsCompletion.length;
  dashboard.counts.pendingReview = dashboard.pendingReview.length;
  dashboard.counts.needsReview = dashboard.needsReview.length;
  dashboard.counts.verified = dashboard.verified.length;
  dashboard.counts.rejected = dashboard.rejected.length;
  dashboard.counts.banned = dashboard.banned.length;
  dashboard.counts.legacyWithoutStatus = dashboard.legacy.length;
  dashboard.diagnostics = buildMemberVerificationDiagnostics(
    rows,
    options.signedUsers ?? [],
    dashboard,
  );
  return dashboard;
}

function buildMemberVerificationDiagnostics(
  rows: ProfileDoc[],
  signedUsers: SignedUserDoc[],
  dashboard?: Pick<
    MemberVerificationDashboard,
    | "needsCompletion"
    | "pendingReview"
    | "needsReview"
    | "verified"
    | "rejected"
    | "banned"
    | "legacy"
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
        ...dashboard.needsCompletion,
        ...dashboard.pendingReview,
        ...dashboard.needsReview,
        ...dashboard.verified,
        ...dashboard.rejected,
        ...dashboard.banned,
        ...dashboard.legacy,
      ].map((row) => String(row.profileId))
    : [];
  const duplicateProfileBucketCount = bucketedIds.length - new Set(bucketedIds).size;

  return {
    sources: {
      dashboardSignedInUsers: "communityStats.getAdminDashboardStats -> signedUsers.length",
      dashboardPendingApproval:
        "communityStats.getAdminDashboardStats -> publicReviews status pending",
      memberVerification:
        "profiles.listMemberVerificationProfiles -> profiles grouped by memberStatus/completion",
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

export const listMemberVerificationProfiles = query({
  args: {
    adminToken: v.string(),
    search: v.optional(v.string()),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const allRows = (await ctx.db.query("profiles").collect()) as ProfileDoc[];
    const signedUsers = (await ctx.db.query("signedUsers").collect()) as SignedUserDoc[];
    return buildMemberVerificationDashboard(allRows, {
      search: args.search,
      limit: args.limit,
      signedUsers,
    });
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
      const status = canonicalMemberStatus(row);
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
        displayName: row.displayName ?? row.whatsappName ?? "",
        plpUsername: row.plpUsername ?? "",
        mlbbNickname: row.ingameNicknameDisplay ?? row.ingameNickname ?? "",
        mainRole: row.mainRole ?? "",
        currentRank: row.currentRank ?? "",
        province: row.province ?? "",
        cityOrRegency: row.cityOrRegency ?? "",
        memberStatus: canonicalMemberStatus(row),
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
    plpUsername: v.string(),
    discordUsername: v.optional(v.string()),
    whatsappName: v.string(),
    ingameNickname: v.string(),
    mobileLegendId: v.string(),
    mlbbServer: v.string(),
    mainRole: v.string(),
    secondaryRole: v.optional(v.string()),
    currentRank: v.string(),
    currentRankStars: v.optional(v.number()),
    usualPlayTime: v.string(),
    province: v.string(),
    cityOrRegency: v.string(),
    district: v.optional(v.string()),
    alreadyJoinedCommunityGroup: v.string(),
    referralName: v.optional(v.string()),
    reasonToJoin: v.string(),
    cultureConsent: v.boolean(),
    registrationMode: v.string(),
    allowNotifications: v.optional(v.boolean()),
    avatar: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);

    // Dedupe — one profile per Clerk user.
    const existing = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .unique();
    if (existing) {
      throw new ConvexError("Profil sudah ada. Pakai update aja.");
    }

    const profileInput = validateCreateProfileInput(args);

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
      mlbbServer: profileInput.mlbbServer,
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
      memberStatus: "pending_review",
      submittedAt: now,
      participationStatus: "active",
      allowNotifications: args.allowNotifications ?? true,
      calendarConnected: false,
      registrationMode: profileInput.registrationMode,
      avatar: profileInput.avatar,
      createdAt: now,
      updatedAt: now,
    });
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
    plpUsername: v.string(),
    discordUsername: v.optional(v.string()),
    whatsappName: v.string(),
    ingameNickname: v.string(),
    mobileLegendId: v.string(),
    mlbbServer: v.string(),
    mainRole: v.string(),
    secondaryRole: v.optional(v.string()),
    currentRank: v.string(),
    currentRankStars: v.optional(v.number()),
    usualPlayTime: v.string(),
    province: v.string(),
    cityOrRegency: v.string(),
    district: v.optional(v.string()),
    alreadyJoinedCommunityGroup: v.string(),
    referralName: v.optional(v.string()),
    reasonToJoin: v.string(),
    cultureConsent: v.boolean(),
    registrationMode: v.string(),
    allowNotifications: v.optional(v.boolean()),
    avatar: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    const row = (await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .unique()) as ProfileDoc | null;

    const profileInput = validateCreateProfileInput(args);
    if (!row) {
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
        memberStatus: "pending_review",
        submittedAt: now,
        participationStatus: "active",
        allowNotifications: args.allowNotifications ?? true,
        calendarConnected: false,
        registrationMode: profileInput.registrationMode,
        avatar: profileInput.avatar,
        createdAt: now,
        updatedAt: now,
      });
      return { ok: true, memberStatus: "pending_review", profileId: id };
    }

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
    const currentStatus = canonicalMemberStatus(row);
    const nextStatus = currentStatus === "verified_member" ? "verified_member" : "pending_review";
    await ctx.db.patch(row._id as never, {
      displayName: profileInput.displayName,
      plpUsername: profileInput.plpUsername,
      discordUsername: profileInput.discordUsername,
      whatsappName: profileInput.whatsappName,
      ingameNickname: profileInput.ingameNickname,
      ingameNicknameDisplay: profileInput.ingameNicknameDisplay,
      mobileLegendId: profileInput.mobileLegendId,
      mlbbServer: profileInput.mlbbServer,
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
      memberStatus: nextStatus,
      submittedAt: row.submittedAt ?? now,
      needsReviewReason: undefined,
      rejectedReason: undefined,
      bannedReason: undefined,
      participationStatus: row.participationStatus ?? "active",
      allowNotifications: args.allowNotifications ?? row.allowNotifications ?? true,
      calendarConnected: row.calendarConnected ?? false,
      registrationMode: profileInput.registrationMode,
      avatar: profileInput.avatar ?? row.avatar,
      updatedAt: now,
    });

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
      mlbbServer: v.optional(v.string()),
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

    const row = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .unique();
    if (!row) throw new ConvexError("Profil belum dibuat.");

    const cleanPatch = validateProfilePatch({
      ...patch,
      currentRank:
        patch.currentRank ?? (patch.currentRankStars !== undefined ? row.currentRank : undefined),
    });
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
      updates.whatsappName = cleanPatch.whatsappName ?? cleanPatch.displayName ?? row.displayName;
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
    if (patch.mobileLegendId !== undefined) {
      updates.mobileLegendId = cleanPatch.mobileLegendId;
    }
    if (patch.mlbbServer !== undefined) {
      updates.mlbbServer = cleanPatch.mlbbServer;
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
      updates.alreadyJoinedCommunityGroup = cleanPatch.alreadyJoinedCommunityGroup;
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

    updates.updatedAt = Date.now();
    await ctx.db.patch(row._id, updates);
    return { id: row._id, memberStatus: updates.memberStatus ?? row.memberStatus };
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
    const admin = await requireAdmin(ctx, args.adminToken);
    const row = (await ctx.db.get(args.profileId)) as ProfileDoc | null;
    if (!row) throw new ConvexError("Profil tidak ditemukan.");
    const nextStatus = validateMemberStatus(args.status);
    const beforeStatus = canonicalMemberStatus(row);
    if (beforeStatus === nextStatus) {
      throw new ConvexError("Status member tidak berubah.");
    }

    const now = Date.now();
    const reason = args.reason?.trim() ? args.reason.trim().slice(0, 500) : undefined;
    const patch: Record<string, unknown> = {
      memberStatus: nextStatus,
      updatedAt: now,
    };
    if (nextStatus === "verified_member") {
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
    await ctx.db.insert("profileVerificationAuditLogs", {
      profileId: args.profileId,
      action: "member_status_changed",
      actorLabel: admin.label ?? "Admin PLP",
      beforeStatus,
      afterStatus: nextStatus,
      reason,
      createdAt: now,
    });

    return { memberStatus: nextStatus };
  },
});

function verificationReason(defaultReason: string): string {
  return defaultReason.slice(0, 500);
}

export function buildMemberVerificationPatch(input: {
  beforeStatus: MemberStatus;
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

async function applyMemberVerificationAction(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: any,
  args: { adminToken: string; profileId: never },
  nextStatus: MemberStatus,
  admin: { label?: string },
) {
  const row = (await ctx.db.get(args.profileId)) as ProfileDoc | null;
  if (!row) throw new ConvexError("Profil tidak ditemukan.");
  const beforeStatus = canonicalMemberStatus(row);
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

  const now = Date.now();
  const patch = buildMemberVerificationPatch({
    beforeStatus,
    nextStatus,
    adminLabel: admin.label,
    now,
    moderationStatus: row.moderationStatus,
  });
  await ctx.db.patch(args.profileId, patch);
  await ctx.db.insert("profileVerificationAuditLogs", {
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
    createdAt: now,
  });
  return { ok: true, profileId: args.profileId, memberStatus: nextStatus };
}

export const approveMemberVerificationProfile = mutation({
  args: {
    adminToken: v.string(),
    profileId: v.id("profiles"),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    return applyMemberVerificationAction(ctx, args as never, "verified_member", admin);
  },
});

export const markMemberVerificationNeedsReview = mutation({
  args: {
    adminToken: v.string(),
    profileId: v.id("profiles"),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    return applyMemberVerificationAction(ctx, args as never, "needs_review", admin);
  },
});

export const rejectMemberVerificationProfile = mutation({
  args: {
    adminToken: v.string(),
    profileId: v.id("profiles"),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    return applyMemberVerificationAction(ctx, args as never, "rejected", admin);
  },
});

export const banMemberVerificationProfile = mutation({
  args: {
    adminToken: v.string(),
    profileId: v.id("profiles"),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    return applyMemberVerificationAction(ctx, args as never, "banned", admin);
  },
});

export const restoreMemberVerificationPending = mutation({
  args: {
    adminToken: v.string(),
    profileId: v.id("profiles"),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdmin(ctx, args.adminToken);
    return applyMemberVerificationAction(ctx, args as never, "pending_review", admin);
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

    for (const row of rows) {
      if (row.memberStatus) {
        skippedAlreadyStatusedCount += 1;
      } else if (row.moderationStatus === "blocked") {
        skippedBlockedCount += 1;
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
          beforeStatus: "pending_review",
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
