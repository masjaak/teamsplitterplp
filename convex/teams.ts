import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./admin_auth";

// Singleton settings for the global team catalog. The 20 branded teams live
// in code (src/lib/branded-teams.ts); this only records which CODES are
// disabled so they're hidden from the registration picker. Reactive.
export const getTeamCatalogSettings = query({
  args: {},
  handler: async (ctx) => {
    const doc = await ctx.db.query("teamCatalogSettings").first();
    return { disabledCodes: doc?.disabledCodes ?? [] };
  },
});

export const setTeamDisabled = mutation({
  args: { adminToken: v.string(), code: v.string(), disabled: v.boolean() },
  handler: async (ctx, { adminToken, code, disabled }) => {
    await requireAdmin(ctx, adminToken);
    const c = code.trim().toUpperCase();
    if (!c) return { disabledCodes: [] };
    const doc = await ctx.db.query("teamCatalogSettings").first();
    const set = new Set(doc?.disabledCodes ?? []);
    if (disabled) set.add(c);
    else set.delete(c);
    const disabledCodes = [...set];
    const now = Date.now();
    if (doc) await ctx.db.patch(doc._id, { disabledCodes, updatedAt: now });
    else await ctx.db.insert("teamCatalogSettings", { disabledCodes, updatedAt: now });
    return { disabledCodes };
  },
});
