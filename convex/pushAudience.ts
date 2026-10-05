import type { QueryCtx } from "./_generated/server";
import { canReceiveAnnouncementNotification } from "./notifications";
import { getPushConfigStatus, isActiveSubscription } from "./pushSubscriptionModel";

type ProfileAudienceRow = {
  clerkUserId: string;
  participationStatus?: string;
  allowNotifications?: boolean;
  memberStatus?: string;
  moderationStatus?: string;
};

type PushSubscriptionAudienceRow = {
  clerkUserId: string;
  endpoint: string;
  isActive?: boolean;
  vapidKeyVersion?: string;
  inactiveReason?: string;
  lastSuccessfulPushAt?: number;
  lastSuccessAt?: number;
};

function isValidActivePushSubscription(row: PushSubscriptionAudienceRow) {
  return (
    isActiveSubscription(row) && row.endpoint.trim().length > 0 && row.clerkUserId.trim().length > 0
  );
}

export function computeAnnouncementAudienceStats(input: {
  profiles: ProfileAudienceRow[];
  subscriptions: PushSubscriptionAudienceRow[];
  currentVapidKeyVersion?: string | null;
}) {
  const activeProfiles = input.profiles.filter((profile) =>
    canReceiveAnnouncementNotification(profile),
  );
  const notificationProfiles = activeProfiles;
  const eligibleClerkUserIds = new Set(activeProfiles.map((profile) => profile.clerkUserId));
  const activePushMembers = new Set<string>();
  const uniqueActiveEndpoints = new Set<string>();

  for (const subscription of input.subscriptions) {
    if (!isValidActivePushSubscription(subscription)) continue;
    const clerkUserId = subscription.clerkUserId.trim();
    if (!eligibleClerkUserIds.has(clerkUserId)) continue;
    activePushMembers.add(clerkUserId);
    uniqueActiveEndpoints.add(subscription.endpoint.trim());
  }

  return {
    totalProfiles: input.profiles.length,
    activeMembers: activeProfiles.length,
    notificationMembers: notificationProfiles.length,
    pushActiveMembers: activePushMembers.size,
    activePushDevices: uniqueActiveEndpoints.size,
    inactivePushDevices: input.subscriptions.filter((row) => row.isActive === false).length,
    vapidMismatchDevices: input.subscriptions.filter(
      (row) =>
        row.isActive !== false &&
        input.currentVapidKeyVersion &&
        row.vapidKeyVersion !== input.currentVapidKeyVersion,
    ).length,
    expiredEndpoints: input.subscriptions.filter((row) => row.inactiveReason === "endpoint_expired")
      .length,
    lastSuccessfulPushAt:
      input.subscriptions.reduce(
        (latest, row) => Math.max(latest, row.lastSuccessfulPushAt ?? row.lastSuccessAt ?? 0),
        0,
      ) || null,
    inboxEligibleProfiles: activeProfiles.length,
    // Backward-compatible names for existing callers.
    pushSubscribers: uniqueActiveEndpoints.size,
    pushUsers: activePushMembers.size,
    targetMembers: input.profiles.length,
  };
}

export async function getAudienceStats(ctx: QueryCtx) {
  const [profiles, subscriptions] = (await Promise.all([
    ctx.db.query("profiles").collect(),
    ctx.db.query("pushSubscriptions").collect(),
  ])) as [ProfileAudienceRow[], PushSubscriptionAudienceRow[]];
  return computeAnnouncementAudienceStats({
    profiles,
    subscriptions,
    currentVapidKeyVersion: getPushConfigStatus().vapidKeyVersion,
  });
}

