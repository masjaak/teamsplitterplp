import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { hygieneCaseValidator } from "./lib/hermesHygieneContract";

export const syncCases = internalMutation({
  args: { groupId: v.string(), cases: v.array(hygieneCaseValidator) },
  handler: async (ctx, args) => {
    let synced = 0;
    for (const item of args.cases) {
      const existing = await ctx.db.query("hermesMembershipHygieneCases")
        .withIndex("by_group_phone", (q) => q.eq("groupId", args.groupId).eq("normalizedPhone", item.normalizedPhone))
        .unique();
      if (existing && existing.record.updatedAt >= item.updatedAt) continue;
      if (existing) await ctx.db.patch(existing._id, { record: item });
      else await ctx.db.insert("hermesMembershipHygieneCases", { groupId: args.groupId, normalizedPhone: item.normalizedPhone, record: item });
      synced += 1;
    }
    return { synced };
  },
});

export const listCases = internalQuery({
  args: { groupId: v.string() },
  handler: async (ctx, args) => {
    const rows = await ctx.db.query("hermesMembershipHygieneCases")
      .withIndex("by_group_phone", (q) => q.eq("groupId", args.groupId)).take(201);
    if (rows.length > 200) return { complete: false, cases: [] };
    return { complete: true, cases: rows.map((row) => row.record) };
  },
});
