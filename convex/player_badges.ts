import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { ConvexError } from "convex/values";
import { requireAdmin } from "./admin_auth";

function normalizeNick(s: string): string {
  return s.trim().toLowerCase();
}

const TIERS = ["legendary", "champion", "mvp"];

/** All admin-managed player badges (merged with the code seed on the client). */
export const listPlayerBadges = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("playerBadges").collect();
  },
});

export const addPlayerBadge = mutation({
  args: {
    adminToken: v.string(),
    nickname: v.string(),
    displayName: v.optional(v.string()),
    label: v.string(),
    tier: v.string(),
    season: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const nicknameNorm = normalizeNick(args.nickname);
    if (!nicknameNorm) throw new ConvexError("Nickname belum diisi.");
    if (!args.label.trim()) throw new ConvexError("Label badge belum diisi.");
    if (!TIERS.includes(args.tier)) throw new ConvexError("Tier tidak valid.");
    const id = await ctx.db.insert("playerBadges", {
      nicknameNorm,
      displayName: args.displayName?.trim() || undefined,
      label: args.label.trim(),
      tier: args.tier,
      season: args.season,
      createdAt: Date.now(),
    });
    return { id };
  },
});

export const removePlayerBadge = mutation({
  args: { adminToken: v.string(), id: v.id("playerBadges") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdmin(ctx, adminToken);
    await ctx.db.delete(id);
    return null;
  },
});
