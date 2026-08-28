// Convex cron schedule.
//
// Runs every 15 minutes:
//   - sendMatchReminders → push notif T-30min before scheduled match.
//
// To disable a cron without redeploying, set the action to early-exit
// based on an env flag. Currently no such flag — cron is on by default.

import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval(
  "match-reminders-T-30min",
  { minutes: 15 },
  internal.attendanceActions.sendMatchReminders,
);

crons.interval(
  "purge-expired-inbox-notifications",
  { hours: 1 },
  internal.notifications._internalPurgeExpired,
);

crons.interval(
  "auto-close-room-registration",
  { minutes: 1 },
  internal.rooms.autoCloseRegistrations,
);

// Asia/Jakarta is UTC+7 year-round: 12:00 WIB = 05:00 UTC.
crons.daily(
  "plp-web-community-invitation-noon-wib",
  { hourUTC: 5, minuteUTC: 0 },
  internal.communityInviteCampaigns.runNoonInvitationJob,
);

export default crons;
