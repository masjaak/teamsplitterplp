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
import type { Id } from "./_generated/dataModel";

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

type PushPayload = {
  title: string;
  body: string;
  link?: string;
  url?: string;
  targetUrl?: string;
  icon?: string;
  badge?: string;
  image?: string;
  tag?: string;
  renotify?: boolean;
  requireInteraction?: boolean;
  vibrate?: number[];
  actions?: Array<{ action: string; title: string }>;
  data?: {
    url?: string;
    targetUrl?: string;
  };
};

type RawPushSubscription = {
  endpoint: string;
  p256dh: string;
  auth: string;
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

const PLP_NOTIFICATION_DEFAULTS = {
  title: "Pak Login Pak",
  body: "Ada update baru dari PLP.",
  icon: "/icons/plp-icon-192.png",
  badge: "/icons/plp-badge-96.png",
  tag: "plp-announcement",
  renotify: true,
  requireInteraction: true,
  vibrate: [200, 100, 200, 100, 300],
  data: {
    url: "/",
  },
} satisfies PushPayload;

function trimForNotification(value: string, max: number): string {
  const clean = value.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(0, max - 1)).trim()}…`;
}

function withPlpDefaults(payload: PushPayload): PushPayload {
  const targetUrl =
    payload.data?.targetUrl ??
    payload.data?.url ??
    payload.targetUrl ??
    payload.url ??
    payload.link ??
    PLP_NOTIFICATION_DEFAULTS.data.url;
  return {
    ...PLP_NOTIFICATION_DEFAULTS,
    ...payload,
    icon: payload.icon || PLP_NOTIFICATION_DEFAULTS.icon,
    badge: payload.badge || PLP_NOTIFICATION_DEFAULTS.badge,
    data: {
      ...PLP_NOTIFICATION_DEFAULTS.data,
      ...payload.data,
      url: targetUrl,
      targetUrl,
    },
  };
}

function buildAnnouncementPayload(args: {
  announcementId: string;
  title: string;
  body: string;
  link?: string;
}): PushPayload {
  const targetUrl = args.link || "/member/home";
  return withPlpDefaults({
    title: "Info Baru dari PakLoginPak",
    body: trimForNotification(args.title || args.body, 120),
    link: targetUrl,
    tag: `plp-announcement-${args.announcementId}`,
    data: {
      url: targetUrl,
      targetUrl,
    },
    actions: [{ action: "open_announcement", title: "Baca Info" }],
  });
}

async function sendOne(
  endpoint: string,
  p256dh: string,
  auth: string,
  payload: PushPayload,
): Promise<{ ok: boolean; gone: boolean; error?: string }> {
  try {
    await webpush.sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify(payload), {
      TTL: 60 * 60 * 24,
    });
    return { ok: true, gone: false };
  } catch (err: unknown) {
    const error = err as { statusCode?: number; message?: string };
    const code = error.statusCode ?? 0;
    const gone = code === 404 || code === 410;
    return {
      ok: false,
      gone,
      error: `${code} ${error.message ?? "send-failed"}`,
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
  handler: async (ctx, { clerkUserId, title, body, link }): Promise<PushSelfResult> => {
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
        ...withPlpDefaults({
          title: title || "Test Notif PakLoginPak",
          body: body || "Kalau icon kiri udah muncul, berarti bapak-bapak aman buat push.",
          link: link || "/member/home",
          tag: "plp-test-notification",
          data: {
            url: link || "/member/home",
            targetUrl: link || "/member/home",
          },
          actions: [{ action: "open_home", title: "Buka PLP" }],
        }),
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

    const payload = withPlpDefaults({
      title: "Test Notif PakLoginPak",
      body: "Kalau icon kiri udah muncul, berarti bapak-bapak aman buat push.",
      icon: "/icons/plp-icon-192.png",
      badge: "/icons/plp-badge-96.png",
      tag: "plp-test-notification",
      renotify: true,
      requireInteraction: true,
      vibrate: [200, 100, 200],
      data: {
        url: "/member/home",
        targetUrl: "/member/home",
      },
    });

    let success = 0;
    let failure = 0;
    let removedOrInactive = 0;
    for (const sub of subs) {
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
  },
  handler: async (ctx, { adminToken, title, body, link }): Promise<BroadcastResult> => {
    // Validate admin via internal query (actions can't call requireAdmin
    // directly because requireAdmin needs ctx.db).
    await ctx.runQuery(internal.push._internalValidateAdminToken, {
      adminToken,
    });

    if (!title.trim()) throw new ConvexError("Judul kosong.");
    if (!body.trim()) throw new ConvexError("Pesan kosong.");
    if (title.length > 100) throw new ConvexError("Judul max 100 karakter.");
    if (body.length > 300) throw new ConvexError("Pesan max 300 karakter.");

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
      const payload = buildAnnouncementPayload({
        announcementId,
        title,
        body,
        link,
      });
      for (const sub of allSubs) {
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
