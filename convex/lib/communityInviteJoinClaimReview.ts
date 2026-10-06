import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { evaluateCommunityInviteRecipient } from "../communityInvites";
import { canReceiveVerificationNotification, createNotification } from "../notifications";

export type Claim = Doc<"communityInviteJoinClaims">;

export function safeReviewNote(value: string) {
  const clean = value.trim();
  if (
    clean.length < 5 ||
    clean.length > 300 ||
    /<\/?[a-z][^>]*>/i.test(clean) ||
    /\b(?:https?:\/\/|www\.)/i.test(clean)
  ) {
    throw new ConvexError("Catatan review tidak valid.");
  }
  return clean;
}

export function memberBlocksApproval(profile: Doc<"profiles">) {
  return (
    profile.memberStatus === "banned" ||
    profile.memberStatus === "rejected" ||
    profile.moderationStatus === "blocked" ||
    profile.moderationStatus === "security_review" ||
    profile.participationStatus !== "active"
  );
}

export async function reviewableClaimContext(ctx: MutationCtx, claimId: Id<"communityInviteJoinClaims">) {
  const claim = await ctx.db.get(claimId);
  if (!claim) throw new ConvexError("Klaim tidak tersedia.");
  const [recipient, profile] = await Promise.all([
    ctx.db.get(claim.campaignRecipientId),
    claim.profileId ? ctx.db.get(claim.profileId) : null,
  ]);
  if (
    !recipient ||
    !profile ||
    recipient.campaignId !== claim.campaignId ||
    recipient.profileId !== profile._id ||
    recipient.recipientClerkUserId !== claim.recipientClerkUserId ||
    profile.clerkUserId !== claim.recipientClerkUserId
  ) {
    throw new ConvexError("Klaim tidak tersedia.");
  }
  return { claim, recipient, profile };
}

export function assertReviewEligible(profile: Doc<"profiles">) {
  if (evaluateCommunityInviteRecipient(profile).status !== "eligible") {
    throw new ConvexError("Member tidak lagi memenuhi syarat untuk dikonfirmasi.");
  }
}

export async function notifyDecision(
  ctx: MutationCtx,
  claim: Claim,
  decision: "confirmed" | "rejected",
  profile: Doc<"profiles">,
) {
  if (!canReceiveVerificationNotification(profile)) return null;
  const confirmed = decision === "confirmed";
  return await createNotification(ctx, {
    recipientClerkUserId: claim.recipientClerkUserId,
    type: "verification",
    title: confirmed ? "Keanggotaan Grup Dikonfirmasi" : "Klaim Bergabung Belum Dikonfirmasi",
    body: confirmed
      ? "Admin telah mengonfirmasi bahwa kamu sudah bergabung ke grup Pak Login Pak. Proses status member akan dilanjutkan pada tahap berikutnya."
      : "Admin belum dapat mengonfirmasi keanggotaanmu di grup Pak Login Pak. Buka Inbox untuk melihat status klaimmu.",
    priority: "high",
    actionType: "open_inbox",
    sourceType: "join_claim",
    sourceReference: String(claim._id),
    dedupeKey: `join-claim:${claim._id}:attempt:${claim.attemptCount}:${decision}`,
  });
}

export async function approvalAuditForClaim(ctx: QueryCtx | MutationCtx, claimId: Id<"communityInviteJoinClaims">) {
  return await ctx.db
    .query("profileVerificationAuditLogs")
    .withIndex("by_approvalSource", (q) =>
      q
        .eq("approvalSourceType", "community_invite_join_claim")
        .eq("approvalSourceId", String(claimId)),
    )
    .first();
}
