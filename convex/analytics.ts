import { mutation } from "./_generated/server";
import { v } from "convex/values";
import { requireAdmin, requireAdminCapability } from "./admin_auth";

const COUNTER_KEY = "global";

function cleanText(value: string | undefined, maxLength: number) {
  return (value ?? "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

export const recordEvent = mutation({
  args: {
    eventType: v.union(v.literal("landing_view"), v.literal("app_open"), v.literal("sign_in_seen")),
    path: v.string(),
    referrer: v.optional(v.string()),
    anonymousSessionId: v.optional(v.string()),
    clerkUserId: v.optional(v.string()),
    eventId: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    const clerkUserId = cleanText(identity?.subject, 96) || undefined;
    const eventId = cleanText(args.eventId, 240) || undefined;
    if (eventId) {
      const existing = await ctx.db
        .query("analyticsEvents")
        .withIndex("by_eventId", (q) => q.eq("eventId", eventId))
        .unique();
      if (existing) return { ok: true, duplicate: true };
    }
    const now = Date.now();
    await ctx.db.insert("analyticsEvents", {
      eventType: args.eventType,
      path: cleanText(args.path, 120) || "/",
      referrer: cleanText(args.referrer, 160) || undefined,
      anonymousSessionId: cleanText(args.anonymousSessionId, 80) || undefined,
      clerkUserId,
      eventId,
      createdAt: now,
    });
    const counter = await ctx.db
      .query("analyticsCounters")
      .withIndex("by_key", (q) => q.eq("key", COUNTER_KEY))
      .unique();
    const increments = {
      landingViews: args.eventType === "landing_view" ? 1 : 0,
      appOpens: args.eventType === "app_open" ? 1 : 0,
      signIns: args.eventType === "sign_in_seen" ? 1 : 0,
    };
    if (counter) {
      await ctx.db.patch(counter._id, {
        landingViews: counter.landingViews + increments.landingViews,
        appOpens: counter.appOpens + increments.appOpens,
        signIns: counter.signIns + increments.signIns,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("analyticsCounters", {
        key: COUNTER_KEY,
        ...increments,
        updatedAt: now,
      });
    }
    return { ok: true, duplicate: false };
  },
});

/** Explicit one-time production reconciliation. It is never invoked by a
 * page render and performs no event rewrites or deletions. */
export const backfillCounters = mutation({
  args: { adminToken: v.string(), dryRun: v.optional(v.boolean()) },
  handler: async (ctx, { adminToken, dryRun = true }) => {
    await requireAdmin(ctx, adminToken);
    const rows = await ctx.db.query("analyticsEvents").collect();
    const counts = {
      landingViews: rows.filter((row) => row.eventType === "landing_view").length,
      appOpens: rows.filter((row) => row.eventType === "app_open").length,
      signIns: rows.filter((row) => row.eventType === "sign_in_seen").length,
    };
    if (dryRun) return { ...counts, dryRun: true, scanned: rows.length };
    const now = Date.now();
    const counter = await ctx.db
      .query("analyticsCounters")
      .withIndex("by_key", (q) => q.eq("key", COUNTER_KEY))
      .unique();
    if (counter) {
      await ctx.db.patch(counter._id, { ...counts, backfilledAt: now, updatedAt: now });
    } else {
      await ctx.db.insert("analyticsCounters", {
        key: COUNTER_KEY,
        ...counts,
        backfilledAt: now,
        updatedAt: now,
      });
    }
    return { ...counts, dryRun: false, scanned: rows.length };
  },
});
