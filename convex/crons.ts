// Cron registrations are deployment-time configuration. Only an explicitly
// verified production binding may register the recurring jobs. Runtime
// handlers check the same contract because old scheduled work can still run.

import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";
import { isCronRegistrationEnabled } from "./lib/runtimeEnvironment";

const crons = cronJobs();

if (isCronRegistrationEnabled()) {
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

  // 03:00 WIB = 20:00 UTC, a quiet hour.
  crons.daily(
    "purge-old-logs",
    { hourUTC: 20, minuteUTC: 0 },
    internal.logRetention.purgeOldLogs,
  );
}

export default crons;
