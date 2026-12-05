import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./admin_auth";
import { requireCurrentClerkUserId } from "./authz";

const MAX_EXPORT = 20000;

function cleanText(value: string | undefined, maxLength: number) {
  return (value ?? "").replace(/\s+/g, " ").trim().slice(0, maxLength);
}

export const upsertCurrentUserSeen = mutation({
  args: {
    displayName: v.optional(v.string()),
    username: v.optional(v.string()),
    email: v.optional(v.string()),
    imageUrl: v.optional(v.string()),
    path: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    const now = Date.now();
    const profile = await ctx.db
      .query("profiles")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .unique();
    const review = await ctx.db
      .query("publicReviews")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .order("desc")
      .first();
    const existing = await ctx.db
      .query("signedUsers")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .unique();

    const patch = {
      displayName: cleanText(args.displayName, 120) || undefined,
      username: cleanText(args.username, 80) || undefined,
      email: cleanText(args.email, 160) || undefined,
      imageUrl: cleanText(args.imageUrl, 300) || undefined,
      profileId: profile?._id,
      profileStatus: profile ? profile.participationStatus : "missing_profile",
      reviewConsent: review?.consentPublic,
      reviewStatus: review?.status,
    };

    if (existing) {
      const changed = (Object.keys(patch) as Array<keyof typeof patch>).some(
        (key) => existing[key] !== patch[key],
      );
      // Presence is approximate within 15 minutes; identity and review changes still persist immediately.
      if (!changed && now - existing.lastSeenAt < 15 * 60_000) {
        return { id: existing._id, created: false };
      }
      await ctx.db.patch(existing._id, { ...patch, updatedAt: now, lastSeenAt: now, appLastOpenedAt: now });
      return { id: existing._id, created: false };
    }

    const id = await ctx.db.insert("signedUsers", {
      clerkUserId,
      ...patch,
      updatedAt: now,
      lastSeenAt: now,
      appLastOpenedAt: now,
      createdAt: now,
    });
    return { id, created: true };
  },
});

export const listForAdmin = query({
  args: { adminToken: v.string(), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const limit = Math.min(Math.max(args.limit ?? MAX_EXPORT, 1), MAX_EXPORT);
    return await ctx.db.query("signedUsers").withIndex("by_createdAt").order("desc").take(limit);
  },
});
