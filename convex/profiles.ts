// Registered profile API boundary. Member ownership comes from server-derived
// Clerk identity; caller-supplied clerkUserId remains only for API compatibility.
// Internal workflows are plain functions; registrations and guards stay here.
import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireCurrentClerkUserId } from "./authz";
import { requireAdmin, requireAdminCapability } from "./admin_auth";
import { MEMBER_STATUSES, PROFILE_RANKS, PROFILE_REGISTRATION_MODES, PROFILE_ROLES } from "./profileValidation";
import { isPrivilegedClerkUser } from "./lib/profileMemberWorkflow";
import { applyMemberVerificationAction } from "./lib/profileVerificationActions";
import { approveProfileUpdateRequestImpl, rejectProfileUpdateRequestImpl } from "./lib/profileUpdateReview";
import { getMyProfileImpl, checkNicknameAvailableImpl, updateProfileImpl, getMyPendingProfileUpdateImpl } from "./lib/profileMemberEditing";
import { listMemberVerificationProfilesImpl, getMemberVerificationCountsImpl, getExistingUserImpactReportImpl } from "./lib/profileVerificationQueries";
import { listMapAggregateExportRowsImpl, listMemberDetailExportRowsImpl, listPublicMapAggregateImpl } from "./lib/profileMapExports";
import { createProfileImpl, submitOnboardingImpl } from "./lib/profileOnboarding";
import { updateMemberVerificationStatusImpl, bulkVerifyExistingProfilesImpl } from "./lib/profileVerificationActions";
import { setMemberDeactivationImpl } from "./lib/profileMembershipLifecycle";
import { deleteMemberImpl, getMemberDeletionPreviewImpl } from "./lib/profileDeletion";

export type { MemberVerificationAdminProfile, MemberVerificationProfileUpdateRequest, MemberVerificationCounts } from "./lib/profileVerificationProjection";
export { buildMemberVerificationDashboard } from "./lib/profileVerificationProjection";
export { buildProfileUpdateReviewRequest, buildProfileUpdateApprovalPatch } from "./lib/profileUpdateReview";
export { buildMemberVerificationPatch, applyMemberVerificationAction } from "./lib/profileVerificationActions";
export { getMissingVerificationFields, hasCompleteVerificationSubmission, isTrustedExistingMemberProfile, classifyMemberVerificationRow, getExistingUserImpact } from "./lib/profileMembershipPolicy";
export { enqueueWhatsAppReconciliation, isPrivilegedClerkUser } from "./lib/profileMemberWorkflow";
export { findMemberVerificationSearchMatch } from "./lib/profileVerificationSearch";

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
    return getMyProfileImpl(ctx, clerkUserId);
  },
});

const reviewStatusValidator = v.union(
  v.literal("pending_review"),
  v.literal("verified_member"),
  v.literal("needs_review"),
  v.literal("rejected"),
  v.literal("banned"),
);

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
    await requireAdminCapability(ctx, args.adminToken, "member_review");
    return listMemberVerificationProfilesImpl(ctx, args);
  },
});

export const getMemberVerificationCounts = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdminCapability(ctx, adminToken, "member_review");
    return getMemberVerificationCountsImpl(ctx);
  },
});

export const getExistingUserImpactReport = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    return getExistingUserImpactReportImpl(ctx);
  },
});

export const listMapAggregateExportRows = query({
  args: {
    adminToken: v.string(),
    includePending: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    return listMapAggregateExportRowsImpl(ctx, args);
  },
});

export const listMemberDetailExportRows = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    return listMemberDetailExportRowsImpl(ctx);
  },
});

export const listPublicMapAggregate = query({
  args: {},
  handler: async (ctx) => {
    return listPublicMapAggregateImpl(ctx);
  },
});

/**
 * Lookup by ingame nickname — used to dedupe before creating a new
 * profile so two users can't claim the same MLBB nickname.
 */
export const checkNicknameAvailable = query({
  args: { ingameNickname: v.string(), excludeClerkUserId: v.optional(v.string()) },
  handler: async (ctx, { ingameNickname, excludeClerkUserId }) => {
    return checkNicknameAvailableImpl(ctx, ingameNickname, excludeClerkUserId);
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
    return createProfileImpl(ctx, args, clerkUserId);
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
    return submitOnboardingImpl(ctx, args, clerkUserId);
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
    return updateProfileImpl(ctx, patch, clerkUserId);
  },
});

export const getMyPendingProfileUpdate = query({
  args: { clerkUserId: v.string() },
  handler: async (ctx) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    return getMyPendingProfileUpdateImpl(ctx, clerkUserId);
  },
});

export const approveProfileUpdateRequest = mutation({
  args: {
    adminToken: v.string(),
    requestId: v.id("profileUpdateRequests"),
  },
  handler: async (ctx, args) => {
    const admin = (await requireAdminCapability(ctx, args.adminToken, "member_review")).session;
    return approveProfileUpdateRequestImpl(ctx, args, admin);
  },
});

export const rejectProfileUpdateRequest = mutation({
  args: {
    adminToken: v.string(),
    requestId: v.id("profileUpdateRequests"),
    reason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const admin = (await requireAdminCapability(ctx, args.adminToken, "member_review")).session;
    return rejectProfileUpdateRequestImpl(ctx, args, admin);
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
    return updateMemberVerificationStatusImpl(ctx, args, admin);
  },
});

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

export const manualApproveMemberVerificationProfile = mutation({
  args: {
    adminToken: v.string(),
    profileId: v.id("profiles"),
    expectedUpdatedAt: v.number(),
    reason: v.string(),
    confirmed: v.literal(true),
  },
  handler: async (ctx, args) => {
    const admin = (await requireAdminCapability(ctx, args.adminToken, "member_review")).session;
    const reason = args.reason.trim();
    if (!reason || reason.length > 500) {
      throw new ConvexError("Alasan Manual Approve wajib diisi (maksimal 500 karakter).");
    }
    return applyMemberVerificationAction(ctx, {
      profileId: args.profileId,
      expectedUpdatedAt: args.expectedUpdatedAt,
    }, "verified_member", admin, {
      sourceType: "MANUAL_ADMIN_APPROVAL",
      sourceId: `${String(args.profileId)}:${args.expectedUpdatedAt}`,
      idempotencyKey: `manual-admin-approval:${String(args.profileId)}:${args.expectedUpdatedAt}`,
      reason,
    });
  },
});

export const setMemberDeactivation = mutation({
  args: { adminToken: v.string(), profileId: v.id("profiles"), expectedUpdatedAt: v.number(), deactivated: v.boolean(), reason: v.string() },
  handler: async (ctx, args) => {
    const admin = await requireAdminCapability(ctx, args.adminToken, "member_review");
    return setMemberDeactivationImpl(ctx, args, { adminId: admin.adminId, label: admin.session.label });
  },
});

export const previewMemberDeletion = query({
  args: { adminToken: v.string(), profileId: v.id("profiles") },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "member_delete");
    return getMemberDeletionPreviewImpl(ctx, args.profileId);
  },
});

export const deleteMember = mutation({
  args: {
    adminToken: v.string(),
    profileId: v.id("profiles"),
    expectedUpdatedAt: v.number(),
    previewToken: v.string(),
    reason: v.string(),
    confirmationPhrase: v.string(),
  },
  handler: async (ctx, args) => {
    const admin = await requireAdminCapability(ctx, args.adminToken, "member_delete");
    return deleteMemberImpl(ctx, args, { adminId: admin.adminId, label: admin.session.label });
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
    const admin = (await requireAdminCapability(ctx, args.adminToken, "member_review")).session;
    return bulkVerifyExistingProfilesImpl(ctx, args, admin);
  },
});

// Re-export enums for the frontend so the form picker matches the
// server-side validator exactly. Avoids drift.
export { MEMBER_STATUSES, PROFILE_RANKS, PROFILE_REGISTRATION_MODES, PROFILE_ROLES };
