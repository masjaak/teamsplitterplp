import { ConvexError } from "convex/values";
import type { MutationCtx } from "../_generated/server";
import { type Id } from "../_generated/dataModel";
import { resolveMemberReviewNotifications } from "../notifications";
import { validateMemberStatus, type MemberStatus } from "../profileValidation";
import { type ProfileDoc, type AdminVerificationStatus } from "./profileModel";
import { storedMemberStatus, hasVerifiedMembershipProof, hasVerifiedEligibilityAttestation, hasCompleteVerificationSubmission, isTrustedExistingMemberProfile, classifyMemberVerificationRow, getExistingUserImpact, canManuallyApproveMemberProfile } from "./profileMembershipPolicy";
import { notifyAdminPendingReview, isPrivilegedClerkUser, assertMemberAutomationTarget } from "./profileMemberWorkflow";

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
  args: { profileId: Id<"profiles">; expectedUpdatedAt?: number },
  nextStatus: MemberStatus,
  admin: { label?: string; adminId?: Id<"admins"> },
  approval?:
    | {
        sourceType: "community_invite_join_claim";
        sourceId: string;
        campaignRecipientId: Id<"notificationCampaignRecipients">;
        idempotencyKey: string;
      }
    | {
        sourceType: "MANUAL_ADMIN_APPROVAL";
        sourceId: string;
        idempotencyKey: string;
        reason: string;
      },
) {
  const row = (await ctx.db.get(args.profileId)) as ProfileDoc | null;
  if (!row) throw new ConvexError("Profil tidak ditemukan.");
  await assertMemberAutomationTarget(ctx, row);
  if (nextStatus === "verified_member" && row.membershipDeactivatedAt) {
    throw new ConvexError("Keanggotaan dinonaktifkan. Aktifkan kembali sebelum approval.");
  }
  const manualApproval = approval?.sourceType === "MANUAL_ADMIN_APPROVAL" ? approval : undefined;
  if (manualApproval) {
    if (args.expectedUpdatedAt === undefined || row.updatedAt !== args.expectedUpdatedAt) {
      throw new ConvexError("Data member telah berubah. Tinjau kembali sebelum melanjutkan.");
    }
    if (!manualApproval.reason.trim() || manualApproval.reason.length > 500) {
      throw new ConvexError("Alasan Manual Approve wajib diisi (maksimal 500 karakter).");
    }
    if (!hasVerifiedEligibilityAttestation(row)) {
      throw new ConvexError("Eligibility member belum dikonfirmasi melalui formulir.");
    }
    if (!canManuallyApproveMemberProfile(row)) {
      throw new ConvexError("Profil belum memenuhi syarat Manual Approve.");
    }
  }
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
  if (nextStatus === "verified_member" && !manualApproval && !hasVerifiedMembershipProof(row)) {
    throw new ConvexError("Keanggotaan WhatsApp belum dibuktikan Hermes.");
  }
  if (nextStatus === "verified_member" && !hasVerifiedEligibilityAttestation(row)) {
    throw new ConvexError("Eligibility member belum dikonfirmasi melalui formulir.");
  }

  const now = Date.now();
  const patch: Record<string, unknown> = {
    ...buildMemberVerificationPatch({
    beforeStatus,
    nextStatus,
    adminLabel: admin.label,
    now,
    moderationStatus: row.moderationStatus,
    }),
    ...(manualApproval ? { approvalSourceType: "MANUAL_ADMIN_APPROVAL" as const } : {}),
  };
  await ctx.db.patch(args.profileId, patch);
  const auditId = await ctx.db.insert("profileVerificationAuditLogs", {
    profileId: args.profileId,
    action: "member_status_changed",
    actorLabel: admin.label ?? "Admin PLP",
    actorAdminId: admin.adminId,
    beforeStatus,
    afterStatus: nextStatus,
    reason: manualApproval
      ? manualApproval.reason.trim()
      : typeof patch.needsReviewReason === "string"
        ? patch.needsReviewReason
        : typeof patch.rejectedReason === "string"
          ? patch.rejectedReason
          : typeof patch.bannedReason === "string"
            ? patch.bannedReason
            : undefined,
    approvalSourceType: approval?.sourceType,
    approvalSourceId: approval?.sourceId,
    campaignRecipientId: approval?.sourceType === "community_invite_join_claim" ? approval.campaignRecipientId : undefined,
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

export async function updateMemberVerificationStatusImpl(ctx: MutationCtx, args: { profileId: Id<"profiles">; status: MemberStatus; reason?: string }, admin: { label?: string }) {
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
}

export async function bulkVerifyExistingProfilesImpl(ctx: MutationCtx, args: { dryRun?: boolean; limit?: number }, admin: { label?: string }) {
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

  if (args.dryRun === false) {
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
}
