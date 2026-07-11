"use node";

// Phase 5 — Native Web Push (Node action layer).
//
// Uses the `web-push` npm package to send actual notifications via
// VAPID-authenticated POST to each subscriber's push service URL.
// Convex isolates Node-only modules into action runtime — that's why
// this lives in a separate file with the "use node" directive.
//
// Failure handling:
//   - 404 / 410 → subscription is dead, delete from DB
//   - other errors → counted as failure but kept (transient network)

import { ConvexError, v } from "convex/values";
import webpush from "web-push";
import { action } from "./_generated/server";
import { internal } from "./_generated/api";
import { requireCurrentClerkUserId } from "./authz";
import { mapWebPushError } from "../src/lib/push-error-reason";
import type { Id } from "./_generated/dataModel";
import {
  PLP_ANDROID_NOTIFICATION_DEFAULTS,
  buildAndroidNotificationPayload,
  buildIosNotificationPayload,
  isIosLike,
  isValidNotificationImageUrl,
  pickNotificationImageUrl,
  type PlpNotificationPayload,
} from "../src/lib/plp-notifications";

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
  reason?: "not_configured";
};

type PushSelfResult = PushDeliverySummary & {
  recipients: number;
  success: number;
  failure: number;
};

type BroadcastResult = PushSelfResult & {
  pushRecipients: number;
};

type AnnouncementAudienceStats = {
  targetMembers: number;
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

function buildAnnouncementPayload(args: {
  announcementId: string;
  title: string;
  body: string;
  link?: string;
  imageUrl?: string;
  target?: RawPushSubscription;
}): PushPayload {
  const targetUrl = args.link || "/member/home";
  return withPlpDefaults(
    buildAndroidNotificationPayload({
      type: "announcement",
      title: args.title,
      body: args.body,
      targetUrl,
      imageUrl: args.imageUrl,
      tagId: args.announcementId,
    }),
    args.target,
  );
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
    clerkUserId: v.string(),
  },
  handler: async (ctx, { adminToken, clerkUserId }): Promise<PushSelfResult> => {
    await ctx.runQuery(internal.push._internalValidateAdminToken, {
      adminToken,
    });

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

    const basePayload = {
      title: "Pak, Ada Info Baru Buat Mabar",
      body: "Kalau notif ini rapi tanpa frame putih kosong, berarti iOS aman.",
      icon: "/icons/plp-icon-192-v3.png",
      badge: "/icons/plp-badge-96.png",
      tag: "plp-test-notification",
      renotify: true,
      requireInteraction: true,
      vibrate: [200, 100, 200],
      data: {
        url: "/member/home",
        targetUrl: "/member/home",
      },
    } satisfies PushPayload;

    let success = 0;
    let failure = 0;
    let removedOrInactive = 0;
    for (const sub of subs) {
      const payload = withPlpDefaults(basePayload, sub);
      const result = await sendOne(sub.endpoint, sub.p256dh, sub.auth, payload);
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
  },
  handler: async (ctx, { adminToken, title, body, link, imageUrl }): Promise<BroadcastResult> => {
    // Validate admin via internal query (actions can't call requireAdmin
    // directly because requireAdmin needs ctx.db).
    await ctx.runQuery(internal.push._internalValidateAdminToken, {
      adminToken,
    });

    if (!title.trim()) throw new ConvexError("Judul kosong.");
    if (!body.trim()) throw new ConvexError("Pesan kosong.");
    if (title.length > 100) throw new ConvexError("Judul max 100 karakter.");
    if (body.length > 300) throw new ConvexError("Pesan max 300 karakter.");
    const cleanImageUrl = imageUrl?.trim();
    if (cleanImageUrl && !isValidNotificationImageUrl(cleanImageUrl)) {
      throw new ConvexError("URL gambar harus berupa https://... atau path publik /images/...");
    }

    const allSubs = (await ctx.runQuery(
      internal.push._internalListAllSubscriptions,
      {},
    )) as RawPushSubscription[];
    const audience = (await ctx.runQuery(
      internal.push._internalGetAnnouncementAudienceStats,
      {},
    )) as AnnouncementAudienceStats;
    const config = getPushConfig();

    const announcementId = (await ctx.runMutation(internal.push._internalLogAnnouncement, {
      title,
      body,
      link,
      imageUrl: cleanImageUrl || undefined,
      sentBy: undefined,
      recipientCount: audience.targetMembers,
      successCount: 0,
      failureCount: 0,
    })) as Id<"pushAnnouncements">;

    let success = 0;
    let failure = 0;
    let removedOrInactive = 0;
    if (config.configured && allSubs.length > 0) {
      configureVapid(config);
      for (const sub of allSubs) {
        const payload = buildAnnouncementPayload({
          announcementId,
          title,
          body,
          link,
          imageUrl: cleanImageUrl,
          target: sub,
        });
        const result = await sendOne(sub.endpoint, sub.p256dh, sub.auth, payload);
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
        // Per-recipient audit log — admin sees who failed and why.
        // Endpoint URL is fingerprinted (last 8 chars) so a device-
        // identifying push URL never lands in user-visible logs.
        const fingerprint = sub.endpoint.slice(-8);
        if (result.ok) {
          await ctx.runMutation(internal.push._internalLogDelivery, {
            announcementId,
            clerkUserId: sub.clerkUserId,
            memberName: sub.memberName,
            deviceLabel: sub.deviceLabel,
            endpointFingerprint: fingerprint,
            status: "delivered",
          });
        } else {
          const verdict = mapWebPushError(
            result.statusCode,
            result.errorMessage ?? "",
          );
          await ctx.runMutation(internal.push._internalLogDelivery, {
            announcementId,
            clerkUserId: sub.clerkUserId,
            memberName: sub.memberName,
            deviceLabel: sub.deviceLabel,
            endpointFingerprint: fingerprint,
            status: "failed",
            errorCode: verdict.errorCode,
            errorMessage: verdict.reason,
          });
        }
      }
    }

    await ctx.runMutation(internal.push._internalUpdateAnnouncementDelivery, {
      announcementId,
      successCount: success,
      failureCount: failure,
    });

    return {
      configured: config.configured,
      reason: config.configured ? undefined : config.reason,
      recipients: audience.targetMembers,
      pushRecipients: allSubs.length,
      attempted: config.configured ? allSubs.length : 0,
      sent: success,
      failed: failure,
      removedOrInactive,
      success,
      failure,
    };
  },
});
