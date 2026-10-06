import { ConvexError } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { canReceiveVerificationNotification, createNotification, resolveCanonicalNotificationOwner } from "../notifications";
import { HARD_RECIPIENT_LIMIT, plainText, operationKey } from "./communityInviteCampaignCore";

export type ReviewNotificationSkipReason =
  | "missing_profile"
  | "missing_identity"
  | "not_needs_review"
  | "unavailable"
  | "ambiguous_identity";

export async function buildReviewNotificationPreview(
  ctx: QueryCtx | MutationCtx,
  profileIds: Id<"profiles">[],
) {
  const selectedProfileIds = [...new Set(profileIds.map(String))];
  if (selectedProfileIds.length > HARD_RECIPIENT_LIMIT) {
    throw new ConvexError("Pilihan penerima notifikasi melebihi batas teknis 500.");
  }
  const resolved = await Promise.all(
    selectedProfileIds.map(async (profileId) => {
      const profile = await ctx.db.get(profileId as Id<"profiles">);
      let reason: ReviewNotificationSkipReason | null = null;
      if (!profile) reason = "missing_profile";
      else if (profile.memberStatus !== "needs_review") reason = "not_needs_review";
      else if (!canReceiveVerificationNotification(profile)) reason = "unavailable";
      else {
        const owner = await resolveCanonicalNotificationOwner(ctx, profile);
        if (!profile.clerkUserId.trim()) reason = "missing_identity";
        else if (!owner) reason = "ambiguous_identity";
      }
      if (reason || !profile) {
        return {
          profile: null,
          profileId,
          reason: reason ?? "missing_profile",
          push: false,
        };
      }
      const subscriptions = await ctx.db
        .query("pushSubscriptions")
        .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", profile.clerkUserId.trim()))
        .take(50);
      return {
        profile,
        profileId,
        reason: null,
        push: subscriptions.some((subscription) => subscription.isActive !== false),
      };
    }),
  );
  const eligible = resolved.flatMap((result) => (result.profile ? [result.profile] : []));
  const skipped = resolved.filter(
    (result): result is typeof result & { reason: ReviewNotificationSkipReason } =>
      result.reason !== null,
  );
  const skippedByReason = skipped.reduce<Record<string, number>>((counts, result) => {
    counts[result.reason] = (counts[result.reason] ?? 0) + 1;
    return counts;
  }, {});
  const activePushRecipients = resolved.filter((result) => result.profile && result.push).length;
  return {
    selectedCount: selectedProfileIds.length,
    eligibleCount: eligible.length,
    skippedCount: skipped.length,
    skippedByReason,
    activePushRecipients,
    withoutPushRecipients: eligible.length - activePushRecipients,
    allowed: eligible.length > 0,
    blockedReason: eligible.length > 0 ? null : "Tidak ada penerima yang masih memenuhi syarat.",
    eligible,
  };
}

export async function previewReviewNotificationImpl(ctx: QueryCtx, args: { profileIds: Id<"profiles">[] }) {
  const { eligible: _eligible, ...preview } = await buildReviewNotificationPreview(
    ctx,
    args.profileIds,
  );
  return preview;
}

export async function sendReviewNotificationImpl(ctx: MutationCtx, args: { profileIds: Id<"profiles">[]; title: string; message: string; actionType: "open_inbox" | "open_profile"; operationId: string }) {
  const title = plainText(args.title, "Judul notifikasi", 100);
  const message = plainText(args.message, "Pesan notifikasi", 2_000);
  const operationId = operationKey(args.operationId, "Operation ID notification review", 80);
  const preview = await buildReviewNotificationPreview(ctx, args.profileIds);
  if (!preview.allowed) {
    throw new ConvexError("Tidak ada penerima yang masih memenuhi syarat.");
  }
  let inboxCreated = 0;
  let duplicateCount = 0;
  for (const profile of preview.eligible) {
    const created = await createNotification(ctx, {
      recipientClerkUserId: profile.clerkUserId.trim(),
      type: "verification",
      title,
      body: message,
      priority: "normal",
      actionType: args.actionType,
      sourceType: "member_review",
      sourceReference: operationId,
      dedupeKey: `member-review:${operationId}:${profile._id}`,
    });
    if (created.created) inboxCreated += 1;
    else duplicateCount += 1;
  }
  return {
    selectedCount: preview.selectedCount,
    eligibleCount: preview.eligibleCount,
    skippedCount: preview.skippedCount,
    activePushRecipients: preview.activePushRecipients,
    withoutPushRecipients: preview.withoutPushRecipients,
    inboxCreated,
    duplicateCount,
  };
}
