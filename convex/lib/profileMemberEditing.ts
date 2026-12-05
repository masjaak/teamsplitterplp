import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { assertDistinctRoles, validateProfilePatch } from "../profileValidation";
import type { ProfileDoc, ProfileUpdateRequestDoc } from "./profileModel";
import { storedMemberStatus, hasCompleteVerificationSubmission } from "./profileMembershipPolicy";
import { notifyAdminPendingReview, waitingReconciliationPatch } from "./profileMemberWorkflow";
import { createOrReplacePendingProfileUpdateRequest } from "./profileUpdateReview";
import { toIndexedPhoneField } from "./phoneIdentity";
import type { ProfilePatchInput } from "../profileValidation";
type ProfileMemberPatch = ProfilePatchInput & { allowNotifications?: boolean; calendarConnected?: boolean };

export async function getMyProfileImpl(ctx: QueryCtx, clerkUserId: string) {
  const row = await ctx.db
    .query("profiles")
    .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
    .unique();
  return row;
}

export async function checkNicknameAvailableImpl(ctx: QueryCtx, ingameNickname: string, excludeClerkUserId?: string) {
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
}

export async function updateProfileImpl(ctx: MutationCtx, patch: ProfileMemberPatch, clerkUserId: string) {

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
    updates.whatsappPhoneNormalized = toIndexedPhoneField(cleanPatch.whatsappName);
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
}

export async function getMyPendingProfileUpdateImpl(ctx: QueryCtx, clerkUserId: string) {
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
}
