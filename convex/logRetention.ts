// Daily retention for high-volume log tables. Admin readers only look back
// 30 days (Hermes ops) or 7 days (dashboard analytics); all-time analytics
// totals live in analyticsCounters, so older rows are dead weight.
import { internal } from "./_generated/api";
import { internalMutation } from "./_generated/server";
import { HERMES_AGENT_ID } from "./hermesOpsModel";
import { isAutomationExecutionEnabled } from "./lib/runtimeEnvironment";

export const LOG_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
// Small batches keep each transaction short so normal traffic is never blocked.
export const LOG_RETENTION_BATCH_SIZE = 500;

export const purgeOldLogs = internalMutation({
  args: {},
  handler: async (ctx) => {
    if (!isAutomationExecutionEnabled()) {
      return { deletedAnalyticsEvents: 0, deletedHermesEvents: 0, scheduledNextBatch: false, skipped: true };
    }
    const cutoff = Date.now() - LOG_RETENTION_MS;

    const analytics = await ctx.db
      .query("analyticsEvents")
      .withIndex("by_createdAt", (q) => q.lt("createdAt", cutoff))
      .take(LOG_RETENTION_BATCH_SIZE);
    for (const row of analytics) await ctx.db.delete(row._id);

    // Rows with a dedupeKey are idempotency records for member actions; keep them.
    const hermes = await ctx.db
      .query("hermesEventLog")
      .withIndex("by_agentId_createdAt", (q) => q.eq("agentId", HERMES_AGENT_ID).lt("createdAt", cutoff))
      .filter((q) => q.eq(q.field("dedupeKey"), undefined))
      .take(LOG_RETENTION_BATCH_SIZE);
    for (const row of hermes) await ctx.db.delete(row._id);

    const scheduledNextBatch =
      analytics.length === LOG_RETENTION_BATCH_SIZE || hermes.length === LOG_RETENTION_BATCH_SIZE;
    if (scheduledNextBatch) await ctx.scheduler.runAfter(0, internal.logRetention.purgeOldLogs, {});
    return {
      deletedAnalyticsEvents: analytics.length,
      deletedHermesEvents: hermes.length,
      scheduledNextBatch,
    };
  },
});
