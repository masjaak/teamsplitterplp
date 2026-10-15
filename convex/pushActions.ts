"use node";

// Phase 5 — Native Web Push (Node action layer).
//
// Uses the `web-push` npm package to send actual notifications via
// VAPID-authenticated POST to each subscriber's push service URL.
// Convex isolates Node-only modules into action runtime — that's why
// this lives in a separate file with the "use node" directive.
//
// Failure handling:
//   - 404 / 410 → subscription is dead, mark inactive in DB
//   - other errors → counted as failure but kept (transient network)

import { ConvexError, v } from "convex/values";
import webpush from "web-push";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { requireCurrentClerkUserId } from "./authz";
import {
  PLP_ANDROID_NOTIFICATION_DEFAULTS,
  buildIosNotificationPayload,
  isIosLike,
  pickNotificationImageUrl,
  type PlpNotificationPayload,
} from "../src/lib/plp-notifications";
import {
  isTrustedAnnouncementImageUrl,
  validateAnnouncementImageFile,
} from "../src/lib/announcement-image";
import {
  isExternalSideEffectsEnabled,
  isNotificationOperationEnabled,
} from "./lib/runtimeEnvironment";

type PushConfig =
  | {
      configured: true;
      publicKey: string;
      privateKey: string;
      subject: string;
    }
  | { configured: false; reason: "not_configured" };

function getPushConfig(): PushConfig {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) {
    return { configured: false, reason: "not_configured" };
  }
  return { configured: true, publicKey, privateKey, subject };
}

function configureVapid(config: Extract<PushConfig, { configured: true }>) {
  webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
}

function legacyIdempotencyKey(prefix: string) {
  return `${prefix}:${Date.now()}:${Math.random().toString(36).slice(2)}`;
}

type PushPayload = PlpNotificationPayload;

type RawPushSubscription = {
  endpoint: string;
  p256dh: string;
  auth: string;
  userAgent?: string;
  platform?: string;
  // Identity for delivery audit log (Phase: per-recipient report).
  // Optional because legacy rows + `getMySubscriptions` flow don't
  // populate them; the broadcast loop just falls back to "unknown".
  clerkUserId?: string;
  deviceLabel?: string;
  memberName?: string;
};

type PushDeliverySummary = {
  configured: boolean;
  attempted: number;
  sent: number;
  failed: number;
  removedOrInactive: number;
  reason?: "not_configured" | "environment_blocked";
};

type PushSelfResult = PushDeliverySummary & {
  recipients: number;
  success: number;
  failure: number;
};

type BroadcastResult = PushSelfResult & {
  pushRecipients: number;
  inboxCreated: number;
  pushQueued: number;
  subscriptionsFound: number;
};

type PersistentTestResult = PushSelfResult & {
  notificationId: Id<"userNotifications">;
  inboxCreated: boolean;
  pushQueued: boolean;
  subscriptionsFound: number;
};

type AdminTestCreation = {
  notificationId: Id<"userNotifications">;
  inboxCreated: boolean;
  pushQueued: boolean;
  subscriptionsFound: number;
};

async function resolveAnnouncementImage(
  storage: {
    get: (storageId: Id<"_storage">) => Promise<Blob | null>;
    getUrl: (storageId: Id<"_storage">) => Promise<string | null>;
  },
  storageId?: Id<"_storage">,
  legacyImageUrl?: string,
) {
  if (!storageId) {
    return isTrustedAnnouncementImageUrl(legacyImageUrl) ? legacyImageUrl.trim() : undefined;
  }
  const blob = await storage.get(storageId);
  if (
    !blob ||
    !validateAnnouncementImageFile({
      contentType: blob.type,
      size: blob.size,
      bytes: new Uint8Array(await blob.arrayBuffer()),
    })
  ) {
    throw new ConvexError("Gambar announcement tidak valid.");
  }
  const url = await storage.getUrl(storageId);
  if (!isTrustedAnnouncementImageUrl(url)) {
    throw new ConvexError("URL gambar announcement tidak valid.");
  }
  return url;
}

type AnnouncementCreation = {
  announcementId: Id<"pushAnnouncements">;
  recipientCount: number;
  inboxCreated: number;
  pushQueued: number;
  notificationIds: Id<"userNotifications">[];
  pushReadyMemberCount: number;
  activeDeviceCount: number;
  noSubscriptionCount: number;
};

type NotificationDeliveryResult = {
  subscriptionsFound: number;
  sent: number;
  failed: number;
};

function withPlpDefaults(payload: PushPayload, target?: RawPushSubscription): PushPayload {
  const targetUrl =
    payload.data?.targetUrl ??
    payload.data?.url ??
    payload.targetUrl ??
    payload.url ??
    payload.link ??
    PLP_ANDROID_NOTIFICATION_DEFAULTS.data.url;
  const ios = isIosLike(target?.userAgent, target?.platform);
  const androidPayload = {
    ...PLP_ANDROID_NOTIFICATION_DEFAULTS,
    ...payload,
    icon: payload.icon || PLP_ANDROID_NOTIFICATION_DEFAULTS.icon,
    badge: payload.badge || PLP_ANDROID_NOTIFICATION_DEFAULTS.badge,
    image: pickNotificationImageUrl(payload.image),
    data: {
      ...PLP_ANDROID_NOTIFICATION_DEFAULTS.data,
      ...payload.data,
      url: targetUrl,
      targetUrl,
    },
  };
  if (ios) {
    return buildIosNotificationPayload(androidPayload);
  }
  return androidPayload;
}

async function sendOne(
  endpoint: string,
  p256dh: string,
  auth: string,
  payload: PushPayload,
): Promise<{
  ok: boolean;
  gone: boolean;
  statusCode?: number;
  errorMessage?: string;
  error?: string;
}> {
  if (!isExternalSideEffectsEnabled()) {
    return {
      ok: false,
      gone: false,
      errorMessage: "external-delivery-disabled",
      error: "environment_blocked",
    };
  }
  try {
    await webpush.sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(payload), {
      TTL: 60 * 60 * 24,
    });
    return { ok: true, gone: false };
  } catch (err: unknown) {
    const error = err as { statusCode?: number; message?: string };
    const code = error.statusCode ?? 0;
    const message = error.message ?? "send-failed";
    const gone = code === 404 || code === 410;
    return {
      ok: false,
      gone,
      statusCode: code,
      errorMessage: message,
      // Backward-compat composite string for the existing
      // `_internalMarkSubscriptionDelivery` failureReason field.
      error: `${code} ${message}`,
    };
  }
}

// ---------------------------------------------------------------------------
// Member sends a test push to themselves
// ---------------------------------------------------------------------------

export const sendPushToSelf = action({
  args: {
    clerkUserId: v.string(),
    title: v.string(),
    body: v.string(),
    link: v.optional(v.string()),
  },
  handler: async (ctx, { title, body, link }): Promise<PushSelfResult> => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    if (!isExternalSideEffectsEnabled()) {
      return {
        configured: false,
        reason: "environment_blocked",
        recipients: 0,
        attempted: 0,
        sent: 0,
        failed: 0,
        removedOrInactive: 0,
        success: 0,
        failure: 0,
      };
    }
    const subs = (await ctx.runQuery(internal.push._internalGetMySubscriptions, {
      clerkUserId,
    })) as RawPushSubscription[];
    const config = getPushConfig();
    if (!config.configured) {
      return {
        configured: false,
        reason: config.reason,
        recipients: subs.length,
        attempted: 0,
        sent: 0,
        failed: 0,
        removedOrInactive: 0,
        success: 0,
        failure: 0,
      };
    }

    configureVapid(config);

    let success = 0;
    let failure = 0;
    let removedOrInactive = 0;
    for (const sub of subs) {
      const result = await sendOne(sub.endpoint, sub.p256dh, sub.auth, {
        ...withPlpDefaults(
          {
            title: title || "Pak, Ada Info Baru Buat Mabar",
            body: body || "Kalau notif ini rapi tanpa frame putih kosong, berarti iOS aman.",
            link: link || "/member/home",
            tag: "plp-test-notification",
            data: {
              url: link || "/member/home",
              targetUrl: link || "/member/home",
            },
            actions: [{ action: "open_home", title: "Buka PLP" }],
          },
          sub,
        ),
      });
      if (result.ok) success += 1;
      else {
        failure += 1;
        if (result.gone) removedOrInactive += 1;
      }
      await ctx.runMutation(internal.push._internalMarkSubscriptionDelivery, {
        endpoint: sub.endpoint,
        ok: result.ok,
        gone: result.gone,
        failureReason: result.error,
      });
    }
    return {
      configured: true,
      recipients: subs.length,
      attempted: subs.length,
      sent: success,
      failed: failure,
      removedOrInactive,
      success,
      failure,
    };
  },
});

export const sendAdminTestPushToSelf = action({
  args: {
    adminToken: v.string(),
    clerkUserId: v.optional(v.string()),
    currentDeviceEndpoint: v.optional(v.string()),
    idempotencyKey: v.optional(v.string()),
    title: v.optional(v.string()),
    body: v.optional(v.string()),
    imageStorageId: v.optional(v.id("_storage")),
  },
  handler: async (
    ctx,
    { adminToken, currentDeviceEndpoint, idempotencyKey, title, body, imageStorageId },
  ): Promise<PersistentTestResult> => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    if (!isNotificationOperationEnabled()) {
      throw new ConvexError("Push delivery is disabled in this environment.");
    }
    const imageUrl = await resolveAnnouncementImage(ctx.storage, imageStorageId);
    const result = (await ctx.runMutation(
      internal.notifications._internalCreateAdminTestNotification,
      {
        adminToken,
        recipientClerkUserId: clerkUserId,
        idempotencyKey: idempotencyKey ?? legacyIdempotencyKey("admin-test"),
        title,
        body,
        imageUrl,
        imageStorageId,
      },
    )) as AdminTestCreation;
    const delivery = (await ctx.runAction(internal.notificationActions.deliverNotification, {
      notificationId: result.notificationId,
      currentDeviceEndpoint,
      currentDeviceOnly: true,
    })) as NotificationDeliveryResult;
    const config = getPushConfig();
    return {
      configured: config.configured,
      reason: config.configured ? undefined : config.reason,
      recipients: delivery.subscriptionsFound,
      attempted: delivery.subscriptionsFound,
      sent: delivery.sent,
      failed: delivery.failed,
      removedOrInactive: 0,
      success: delivery.sent,
      failure: delivery.failed,
      ...result,
    };
  },
});

// ---------------------------------------------------------------------------
// Admin broadcast
// ---------------------------------------------------------------------------

export const sendPushToAllMembers = action({
  args: {
    adminToken: v.string(),
    title: v.string(),
    body: v.string(),
    link: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    imageStorageId: v.optional(v.id("_storage")),
    idempotencyKey: v.optional(v.string()),
  },
  handler: async (
    ctx,
    { adminToken, title, body, link, imageUrl, imageStorageId, idempotencyKey },
  ): Promise<BroadcastResult> => {
    if (!isNotificationOperationEnabled()) {
      throw new ConvexError("Member-wide notifications are disabled in this environment.");
    }
    if (!title.trim()) throw new ConvexError("Judul kosong.");
    if (!body.trim()) throw new ConvexError("Pesan kosong.");
    if (title.length > 100) throw new ConvexError("Judul max 100 karakter.");
    if (body.length > 300) throw new ConvexError("Pesan max 300 karakter.");
    const cleanImageUrl = await resolveAnnouncementImage(ctx.storage, imageStorageId, imageUrl);

    const created = (await ctx.runMutation(internal.notifications._internalCreateAnnouncement, {
      adminToken,
      title,
      body,
      link,
      imageUrl: cleanImageUrl || undefined,
      imageStorageId,
      idempotencyKey: idempotencyKey ?? legacyIdempotencyKey("announcement"),
    })) as AnnouncementCreation;
    const config = getPushConfig();

    return {
      configured: config.configured,
      reason: config.configured ? undefined : config.reason,
      recipients: created.recipientCount,
      pushRecipients: created.activeDeviceCount,
      attempted: 0,
      sent: 0,
      failed: 0,
      removedOrInactive: 0,
      success: 0,
      failure: 0,
      inboxCreated: created.inboxCreated,
      pushQueued: created.pushQueued,
      subscriptionsFound: created.activeDeviceCount,
    };
  },
});
