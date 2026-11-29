import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import {
  canReceiveAnnouncementNotification,
  createNotification,
  notificationExpiryAt,
  requiredText,
} from "./notificationModel";
import { resolveAnnouncementAction } from "./notificationAdminOps";
import { isNotificationOperationEnabled } from "./lib/runtimeEnvironment";

type CreateAnnouncementNotificationArgs = {
  adminToken: string;
  title: string;
  body: string;
  link?: string;
  imageUrl?: string;
  imageStorageId?: Id<"_storage">;
  idempotencyKey: string;
};

export async function createAnnouncementNotifications(
  ctx: MutationCtx,
  args: CreateAnnouncementNotificationArgs,
) {
  await requireAdminCapability(ctx, args.adminToken, "announcements");
  // Inbox writes are notification operations, not cron automation (PLP_CRON_MODE stays off).
  if (!isNotificationOperationEnabled()) {
    throw new ConvexError("Member-wide notifications are disabled in this environment.");
  }
  const idempotencyKey = requiredText(args.idempotencyKey, "Idempotency key", 120);
  const existing = await ctx.db
    .query("pushAnnouncements")
    .withIndex("by_idempotencyKey", (q) => q.eq("idempotencyKey", idempotencyKey))
    .first();
  if (existing) {
    return {
      announcementId: existing._id,
      recipientCount: existing.recipientCount,
      inboxCreated: 0,
      pushQueued: 0,
      notificationIds: [] as Id<"userNotifications">[],
    };
  }

  const title = requiredText(args.title, "Judul", 100);
  const body = requiredText(args.body, "Isi", 300);
  const action = resolveAnnouncementAction(args.link);
  const profiles = await ctx.db.query("profiles").collect();
  const subscriptions = await ctx.db.query("pushSubscriptions").collect();
  const eligibleClerkUserIds = [
    ...new Set(
      profiles
        .filter((profile) => canReceiveAnnouncementNotification(profile))
        .map((profile) => profile.clerkUserId),
    ),
  ];
  // An ambiguous owner (duplicate profiles for one clerkUserId) cannot open an Inbox; skip it
  // instead of letting createNotification throw and abort delivery to every other member.
  // Same rule as resolveCanonicalNotificationOwner (exactly one profile for the trimmed key),
  // computed from the profiles already in memory instead of one query per member.
  const profilesPerOwner = new Map<string, number>();
  for (const profile of profiles) {
    profilesPerOwner.set(profile.clerkUserId, (profilesPerOwner.get(profile.clerkUserId) ?? 0) + 1);
  }
  const recipientClerkUserIds = eligibleClerkUserIds.filter((clerkUserId) => {
    const key = clerkUserId.trim();
    return key !== "" && profilesPerOwner.get(key) === 1;
  });
  const activeSubscriptions = subscriptions.filter(
    (row) => row.isActive !== false && recipientClerkUserIds.includes(row.clerkUserId),
  );
  const pushReadyMembers = new Set(activeSubscriptions.map((row) => row.clerkUserId));
  const announcementId = await ctx.db.insert("pushAnnouncements", {
    title,
    body,
    link: action.link,
    imageUrl: args.imageUrl,
    imageStorageId: args.imageStorageId,
    recipientCount: recipientClerkUserIds.length,
    successCount: 0,
    failureCount: 0,
    inboxRecipientCount: recipientClerkUserIds.length,
    pushReadyMemberCount: pushReadyMembers.size,
    deviceAttemptCount: 0,
    noSubscriptionCount: recipientClerkUserIds.length - pushReadyMembers.size,
    invalidEndpointCount: 0,
    temporaryFailureCount: 0,
    configIncidentCount: 0,
    permanentFailureCount: 0,
    retryCount: 0,
    operationState: "queued",
    idempotencyKey,
    sentAt: Date.now(),
  });
  let inboxCreated = 0;
  const notificationIds: Id<"userNotifications">[] = [];
  for (const recipientClerkUserId of recipientClerkUserIds) {
    const created = await createNotification(ctx, {
      recipientClerkUserId,
      type: "announcement",
      title,
      body,
      priority: "normal",
      actionType: action.actionType,
      actionReference: action.actionReference,
      action: action.action,
      imageUrl: args.imageUrl,
      imageStorageId: args.imageStorageId,
      sourceType: "announcement",
      sourceReference: String(announcementId),
      dedupeKey: `announcement:${announcementId}`,
    });
    if (created.created) inboxCreated += 1;
    if (created.created) notificationIds.push(created.notificationId);
  }
  return {
    announcementId,
    recipientCount: recipientClerkUserIds.length,
    inboxCreated,
    pushQueued: inboxCreated,
    notificationIds,
    pushReadyMemberCount: pushReadyMembers.size,
    activeDeviceCount: activeSubscriptions.length,
    noSubscriptionCount: recipientClerkUserIds.length - pushReadyMembers.size,
  };
}
