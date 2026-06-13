"use node";

// Phase 8 — Match attendance reminder push (Node action runtime).
//
// Cron-driven: every 15 minutes, find rooms whose `matchAt` is within
// the (now+45min, now+75min) window AND haven't had their reminder
// sent yet. For each such room, fan-out push notifications to every
// member who RSVP'd "yes". Marks `reminderSentAt` on the room so we
// never double-send.

import webpush from "web-push";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";

function configureVapid() {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  if (!publicKey || !privateKey || !subject) {
    return false;
  }
  webpush.setVapidDetails(subject, publicKey, privateKey);
  return true;
}

function buildMatchReminderPayload(room: {
  _id: string;
  roomCode: string;
  title: string;
}) {
  const targetUrl = `/room/${room.roomCode}`;
  return JSON.stringify({
    title: "Pak, 1 Jam Lagi Match",
    body: "Siapin draft, sinyal, dan mental. Jangan AFK dulu.",
    icon: "/icons/plp-icon-192.png",
    badge: "/icons/plp-badge-72.png",
    tag: `plp-match-reminder-${room._id}`,
    renotify: true,
    requireInteraction: true,
    vibrate: [200, 100, 200, 100, 300],
    data: {
      url: targetUrl,
      targetUrl,
    },
    actions: [
      { action: "open_schedule", title: "Cek Jadwal" },
      { action: "open_home", title: "Buka PLP" },
    ],
  });
}

export const sendMatchReminders = internalAction({
  args: {},
  handler: async (ctx) => {
    const upcoming = await ctx.runQuery(
      internal.attendance._internalFindUpcomingRoomsNeedingReminder,
      {},
    );
    const pushConfigured = configureVapid();

    let totalRooms = 0;
    let totalSubs = 0;
    let totalSuccess = 0;
    let totalFailed = 0;

    for (const room of upcoming) {
      const subs = await ctx.runQuery(
        internal.attendance._internalGetRsvpYesSubscribers,
        { roomId: room._id },
      );
      totalRooms += 1;
      totalSubs += subs.length;

      if (subs.length === 0 || !pushConfigured) {
        // No one RSVP'd yes — still mark sent so we don't keep
        // checking this room every 15 min.
        await ctx.runMutation(internal.attendance._internalMarkReminderSent, {
          roomId: room._id,
        });
        continue;
      }

      const payload = buildMatchReminderPayload(room);

      for (const s of subs) {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            payload,
            { TTL: 60 * 60 },
          );
          totalSuccess += 1;
          await ctx.runMutation(
            internal.push._internalMarkSubscriptionDelivery,
            {
              endpoint: s.endpoint,
              ok: true,
            },
          );
        } catch (err: unknown) {
          totalFailed += 1;
          const error = err as { statusCode?: number; message?: string };
          if (error.statusCode === 404 || error.statusCode === 410) {
            await ctx.runMutation(
              internal.push._internalMarkSubscriptionDelivery,
              {
                endpoint: s.endpoint,
                ok: false,
                gone: true,
                failureReason: `${error.statusCode} ${error.message ?? "send-failed"}`,
              },
            );
          }
        }
      }

      await ctx.runMutation(internal.attendance._internalMarkReminderSent, {
        roomId: room._id,
      });
    }

    return {
      roomsProcessed: totalRooms,
      subscribersTargeted: totalSubs,
      pushSuccess: totalSuccess,
      pushFailed: totalFailed,
    };
  },
});
