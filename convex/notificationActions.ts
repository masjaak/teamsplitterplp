"use node";

import { v } from "convex/values";
import webpush from "web-push";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalAction } from "./_generated/server";
import { mapWebPushError, planPushRetry, type PushErrorCode } from "../src/lib/push-error-reason";
import { buildInboxPushPayload } from "../src/lib/plp-notifications";
import { getVapidKeyVersion } from "../src/lib/vapid-key-version";
import { isExternalSideEffectsEnabled } from "./lib/runtimeEnvironment";

function configureVapid() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) return null;
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return { vapidKeyVersion: getVapidKeyVersion(publicKey) };
}

function failureCategory(code: PushErrorCode) {
  if (code === "subscription_expired") return "subscription_expired" as const;
  if (code === "invalid_subscription") return "invalid_subscription" as const;
  if (code === "push_service_rejected") return "vapid_auth" as const;
  if (code === "network_error" || code === "push_service_unavailable" || code === "rate_limited") {
    if (code === "rate_limited") return "rate_limited" as const;
    if (code === "push_service_unavailable") return "server_error" as const;
    return "temporarily_failed" as const;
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
  imageUrl?: string;
};
type SubscriptionForDelivery = {
  subscriptionId: Id<"pushSubscriptions">;
  endpoint: string;
  p256dh: string;
  auth: string;
  vapidKeyVersion?: string;
};

function retryAfterMs(error: { headers?: Record<string, string | string[] | undefined> }) {
  const raw = error.headers?.["retry-after"];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1_000;
  const at = Date.parse(value);
  return Number.isFinite(at) ? Math.max(0, at - Date.now()) : undefined;
}

export const deliverNotification = internalAction({
  args: {
    notificationId: v.id("userNotifications"),
    currentDeviceEndpoint: v.optional(v.string()),
    currentDeviceOnly: v.optional(v.boolean()),
  },
  handler: async (
    ctx,
    { notificationId, currentDeviceEndpoint, currentDeviceOnly },
  ): Promise<DeliveryResult> => {
    if (!isExternalSideEffectsEnabled()) {
      return { subscriptionsFound: 0, sent: 0, failed: 0 };
    }
    const notification = (await ctx.runQuery(internal.notifications._internalGetForDelivery, {
      notificationId,
    })) as NotificationForDelivery | null;
    if (!notification) return { subscriptionsFound: 0, sent: 0, failed: 0 };
    const recipientSubscriptions = (await ctx.runQuery(
      internal.notifications._internalGetSubscriptionsForRecipient,
      { recipientClerkUserId: notification.recipientClerkUserId },
    )) as SubscriptionForDelivery[];
    const subscriptions = currentDeviceOnly
      ? recipientSubscriptions.filter((row) => row.endpoint === currentDeviceEndpoint)
      : recipientSubscriptions;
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
      if (
        subscription.vapidKeyVersion &&
        subscription.vapidKeyVersion !== configured.vapidKeyVersion
      ) {
        failed += 1;
        await ctx.runMutation(internal.notifications._internalCompleteDelivery, {
          notificationId,
          subscriptionId: subscription.subscriptionId,
          status: "failed",
          failureCategory: "vapid_auth",
          failureCode: "vapid_mismatch",
        });
        continue;
      }

      try {
        await webpush.sendNotification(
          {
            endpoint: subscription.endpoint,
            keys: { p256dh: subscription.p256dh, auth: subscription.auth },
          },
          JSON.stringify(
            buildInboxPushPayload({
              notificationId,
              type: notification.type,
              title: notification.title,
              body: notification.body,
              imageUrl: notification.imageUrl,
            }),
          ),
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
        const pushError = error as {
          statusCode?: number;
          message?: string;
          headers?: Record<string, string | string[] | undefined>;
        };
        const verdict = mapWebPushError(pushError.statusCode, pushError.message ?? "");
        const retry = planPushRetry(
          verdict.errorCode,
          attempt.attemptCount,
          retryAfterMs(pushError),
        );
        const nextRetryAt = retry.retry ? Date.now() + retry.delayMs : undefined;
        await ctx.runMutation(internal.notifications._internalCompleteDelivery, {
          notificationId,
          subscriptionId: subscription.subscriptionId,
          status: verdict.shouldRemove ? "subscription_expired" : "failed",
          failureCategory: failureCategory(verdict.errorCode),
          failureCode: verdict.errorCode,
          nextRetryAt,
        });
        await ctx.runMutation(internal.push._internalMarkSubscriptionDelivery, {
          endpoint: subscription.endpoint,
          ok: false,
          gone: verdict.shouldRemove,
          failureReason: verdict.errorCode,
        });
        if (retry.retry) {
          await ctx.scheduler.runAfter(
            retry.delayMs,
            internal.notificationActions.deliverNotification,
            {
              notificationId,
              currentDeviceEndpoint: subscription.endpoint,
              currentDeviceOnly: true,
            },
          );
        }
      }
    }
    await ctx.runMutation(internal.notifications._internalRefreshDispatchSummary, {
      notificationId,
    });
    return { subscriptionsFound: subscriptions.length, sent, failed };
  },
});
