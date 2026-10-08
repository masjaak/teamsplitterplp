import type { MutationCtx, QueryCtx } from "./_generated/server";
import { HERMES_AGENT_ID } from "./hermesOpsModel";
import { formatOpsReport, readOpsAnalytics, reportPeriod } from "./hermesOpsAnalytics";
import { newestByUpdatedAt, writeEvent } from "./hermesOpsUtils";

type ReportType = "midday" | "daily" | "weekly";

export async function getHermesOpsReport(ctx: QueryCtx, args: { reportType: ReportType }) {
  const now = Date.now();
  const period = reportPeriod(now, args.reportType);
  const analytics = await readOpsAnalytics(ctx, HERMES_AGENT_ID, now);
  const report = analytics.reportWindow(period.start, period.end);
  return {
    reportType: args.reportType,
    period,
    message: formatOpsReport(args.reportType, period, report),
    metrics: report,
  };
}

export async function recordHermesOpsReportDelivery(
  ctx: MutationCtx,
  args: { reportType: ReportType; deliveredAt?: number },
) {
  const rows = await ctx.db
    .query("hermesAgents")
    .withIndex("by_agentId", (q) => q.eq("agentId", HERMES_AGENT_ID))
    .take(20);
  const current = newestByUpdatedAt(rows);
  const deliveredAt = args.deliveredAt ?? Date.now();
  if (current) {
    const opsHealth = { ...(current.opsHealth ?? {}), convexReachable: true };
    if (args.reportType === "midday") opsHealth.lastOpsDigestAt = deliveredAt;
    if (args.reportType === "daily") opsHealth.lastDailyOpsAt = deliveredAt;
    await ctx.db.patch(current._id, { opsHealth, updatedAt: deliveredAt });
  }
  await writeEvent(ctx, {
    agentId: HERMES_AGENT_ID,
    eventType: `${args.reportType}_ops_report_delivered`,
    category: "reporting",
    status: "success",
    targetType: "admin_group",
    message: "PakLoginPakIntern Ops report delivered.",
    createdAt: deliveredAt,
    processedAt: deliveredAt,
  });
  return { ok: true, deliveredAt };
}
