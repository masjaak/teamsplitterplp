import { ConvexError } from "convex/values";
import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { validateCreateProfileInput, validateNewApplicantEligibility } from "../profileValidation";
import type { ProfileDoc } from "./profileModel";
import { storedMemberStatus } from "./profileMembershipPolicy";
import { notifyAdminPendingReview, waitingReconciliationPatch } from "./profileMemberWorkflow";
import { createOrReplacePendingProfileUpdateRequest } from "./profileUpdateReview";
import { toIndexedPhoneField } from "./phoneIdentity";
import type { CreateProfileInput } from "../profileValidation";
type ProfileOnboardingInput = CreateProfileInput & { notificationConsent?: boolean; allowNotifications?: boolean };

export async function createProfileImpl(ctx: MutationCtx, args: ProfileOnboardingInput, clerkUserId: string) {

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
    whatsappPhoneNormalized: toIndexedPhoneField(profileInput.whatsappName),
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
}

export async function submitOnboardingImpl(ctx: MutationCtx, args: ProfileOnboardingInput, clerkUserId: string) {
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
      whatsappPhoneNormalized: toIndexedPhoneField(profileInput.whatsappName),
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
    whatsappPhoneNormalized: toIndexedPhoneField(profileInput.whatsappName),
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
    whatsappPhoneNormalized: toIndexedPhoneField(profileInput.whatsappName),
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
}
