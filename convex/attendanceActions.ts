// Phase 8 — Match attendance reminder notification producer.
//
// Cron-driven: every 15 minutes, find rooms whose `matchAt` is within
// the (now+15min, now+45min) window AND haven't had their reminder
// sent yet. For each such room, fan-out push notifications to every
// eligible member who RSVP'd "yes". Inbox creation schedules push after
// the persistent write commits. `reminderSentAt` keeps the room trigger
// idempotent while the per-recipient dedupe key protects retries.

import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { isAutomationExecutionEnabled } from "./lib/runtimeEnvironment";

export const sendMatchReminders = internalAction({
  args: {},
  handler: async (ctx) => {
    if (!isAutomationExecutionEnabled()) {
      return {
        roomsProcessed: 0,
        subscribersTargeted: 0,
        pushSuccess: 0,
        pushFailed: 0,
        recipientsTargeted: 0,
        inboxCreated: 0,
        pushQueued: 0,
        skipped: true,
      };
    }
    const upcoming = await ctx.runQuery(
      internal.attendance._internalFindUpcomingRoomsNeedingReminder,
      {},
    );
    let totalRooms = 0;
    let totalRecipients = 0;
    let inboxCreated = 0;

    for (const room of upcoming) {
      const recipients = await ctx.runQuery(internal.attendance._internalGetRsvpYesRecipients, {
        roomId: room._id,
      });
      totalRooms += 1;
      totalRecipients += recipients.length;

      for (const recipientClerkUserId of recipients) {
        const result = await ctx.runMutation(internal.notifications._internalCreate, {
          recipientClerkUserId,
          type: "room",
          title: "Pak, 30 Menit Lagi Match",
          body: "Siapin draft, sinyal, dan mental. Jangan AFK dulu.",
          priority: "high",
          actionType: "open_room",
          actionReference: room.roomCode,
          sourceType: "room_reminder",
          sourceReference: String(room._id),
          dedupeKey: `room-reminder:${room._id}:${room.matchAt}`,
        });
        if (result.created) inboxCreated += 1;
      }

      // Mark only after every Inbox write completed. A failed write leaves
      // the room eligible for cron retry; successful rows dedupe on retry.
      await ctx.runMutation(internal.attendance._internalMarkReminderSent, {
        roomId: room._id,
      });
    }

    return {
      roomsProcessed: totalRooms,
      subscribersTargeted: totalRecipients,
      pushSuccess: 0,
      pushFailed: 0,
      recipientsTargeted: totalRecipients,
      inboxCreated,
      pushQueued: inboxCreated,
    };
  },
});
