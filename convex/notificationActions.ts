"use node";

import { v } from "convex/values";
import webpush from "web-push";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction } from "./_generated/server";
import { mapWebPushError, type PushErrorCode } from "../src/lib/push-error-reason";
import { PLP_NOTIFICATION_ASSETS, trimForNotification } from "../src/lib/plp-notifications";

function configureVapid() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return false;
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return true;
}

function failureCategory(code: PushErrorCode) {
  if (code === "subscription_expired") return "subscription_expired" as const;
  if (code === "invalid_subscription") return "invalid_subscription" as const;
  if (code === "push_service_rejected") return "vapid_auth" as const;
  if (
    code === "network_error" ||
    code === "push_service_unavailable" ||
    code === "rate_limited"
  ) {
    return "network_provider" as const;
  }
  return "unknown_retryable" as const;
}

type DeliveryResult = { subscriptionsFound: number; sent: number; failed: number };
type NotificationForDelivery = {
  notificationId: Id<"userNotifications">;
  recipientClerkUserId: string;
  type: string;
  title: string;
  body: string;
};
type SubscriptionForDelivery = {
  subscriptionId: Id<"pushSubscriptions">;
  endpoint: string;
  p256dh: string;
  auth: string;
};

export const deliverNotification = internalAction({
  args: { notificationId: v.id("userNotifications") },
  handler: async (ctx, { notificationId }): Promise<DeliveryResult> => {
    const notification = (await ctx.runQuery(
      internal.notifications._internalGetForDelivery,
      { notificationId },
    )) as NotificationForDelivery | null;
    if (!notification) return { subscriptionsFound: 0, sent: 0, failed: 0 };
    const subscriptions = (await ctx.runQuery(
      internal.notifications._internalGetSubscriptionsForRecipient,
      { recipientClerkUserId: notification.recipientClerkUserId },
    )) as SubscriptionForDelivery[];
    if (subscriptions.length === 0) {
      await ctx.runMutation(internal.notifications._internalRefreshDispatchSummary, {
        notificationId,
        noSubscription: true,
      });
      return { subscriptionsFound: 0, sent: 0, failed: 0 };
    }

    const configured = configureVapid();
    let sent = 0;
    let failed = 0;
    for (const subscription of subscriptions) {
      const attempt = await ctx.runMutation(internal.notifications._internalBeginDelivery, {
        notificationId,
        subscriptionId: subscription.subscriptionId,
      });
      if (!attempt.shouldSend) continue;
      if (!configured) {
        failed += 1;
        await ctx.runMutation(internal.notifications._internalCompleteDelivery, {
          notificationId,
          subscriptionId: subscription.subscriptionId,
          status: "failed",
          failureCategory: "vapid_auth",
        });
        continue;
      }

      try {
        const targetUrl = `/inbox/${notificationId}`;
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          JSON.stringify({
            title: trimForNotification(notification.title, 100),
            body: trimForNotification(notification.body, 160),
            icon: PLP_NOTIFICATION_ASSETS.icon,
            badge: PLP_NOTIFICATION_ASSETS.badge,
            tag: `plp-notification:${notificationId}`,
            data: {
              notificationId,
              url: targetUrl,
              targetUrl,
            },
          }),
          { TTL: 60 * 60 * 24 },
        );
        sent += 1;
        await ctx.runMutation(internal.notifications._internalCompleteDelivery, {
          notificationId,
          subscriptionId: subscription.subscriptionId,
          status: "sent",
        });
        await ctx.runMutation(internal.push._internalMarkSubscriptionDelivery, {
          endpoint: subscription.endpoint,
          ok: true,
        });
      } catch (error: unknown) {
        failed += 1;
        const pushError = error as { statusCode?: number; message?: string };
        const verdict = mapWebPushError(pushError.statusCode, pushError.message ?? "");
        await ctx.runMutation(internal.notifications._internalCompleteDelivery, {
          notificationId,
          subscriptionId: subscription.subscriptionId,
          status: verdict.shouldRemove ? "subscription_expired" : "failed",
          failureCategory: failureCategory(verdict.errorCode),
        });
        await ctx.runMutation(internal.push._internalMarkSubscriptionDelivery, {
          endpoint: subscription.endpoint,
          ok: false,
          gone: verdict.shouldRemove,
          failureReason: verdict.errorCode,
        });
      }
    }
    await ctx.runMutation(internal.notifications._internalRefreshDispatchSummary, {
      notificationId,
    });
    return { subscriptionsFound: subscriptions.length, sent, failed };
  },
});
