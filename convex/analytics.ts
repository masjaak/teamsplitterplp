import { mutation } from "./_generated/server";
import { v } from "convex/values";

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
  },
  handler: async (ctx, args) => {
    await ctx.db.insert("analyticsEvents", {
      eventType: args.eventType,
      path: cleanText(args.path, 120) || "/",
      referrer: cleanText(args.referrer, 160) || undefined,
      anonymousSessionId: cleanText(args.anonymousSessionId, 80) || undefined,
      clerkUserId: cleanText(args.clerkUserId, 96) || undefined,
      createdAt: Date.now(),
    });
    return { ok: true };
  },
});
