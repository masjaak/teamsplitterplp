import { ConvexError } from "convex/values";
import type { MutationCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import type { MemberStatus } from "../profileValidation";
import type { ProfileDoc, AdminVerificationStatus } from "./profileModel";
import { classifyMemberVerificationRow, storedMemberStatus, hasCompleteVerificationSubmission, hasVerifiedMembershipProof } from "./profileMembershipPolicy";
import { assertMemberAutomationTarget, notifyAdminPendingReview } from "./profileMemberWorkflow";
import { resolveMemberReviewNotifications } from "../notifications";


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
