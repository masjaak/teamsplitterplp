import { ConvexError, v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { HYGIENE_STATES, hygieneCaseValidator } from "./lib/hermesHygieneContract";

function isHygieneCaseRecord(value: unknown): value is { normalizedPhone: string; state: string; updatedAt: number } {
  if (!value || typeof value !== "object") return false;
  const record = value as Record<string, unknown>;
  return typeof record.normalizedPhone === "string"
    && typeof record.state === "string"
    && HYGIENE_STATES.has(record.state)
    && typeof record.updatedAt === "number"
    && Number.isFinite(record.updatedAt);
}

export const syncCases = internalMutation({
  args: { groupId: v.string(), cases: v.array(hygieneCaseValidator) },
  handler: async (ctx, args) => {
    let synced = 0;
    for (const item of args.cases) {
      const existing = await ctx.db.query("hermesMembershipHygieneCases")
        .withIndex("by_group_phone", (q) => q.eq("groupId", args.groupId).eq("normalizedPhone", item.normalizedPhone))
        .unique();
      if (existing && !isHygieneCaseRecord(existing.record)) {
        throw new ConvexError("Legacy hygiene row is not group-scoped and cannot be overwritten.");
      }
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
    const rows = await ctx.db.query("hermesMembershipHygieneCases").take(2_001);
    if (rows.length > 2_000) return { complete: false, cases: [], legacyUnscopedPhones: [] };
    const scoped = rows.filter((row) => row.groupId === args.groupId);
    if (scoped.length > 200 || scoped.some((row) => !isHygieneCaseRecord(row.record))) {
      return { complete: false, cases: [], legacyUnscopedPhones: [] };
    }
    const legacyUnscopedPhones = [...new Set(rows
      .filter((row) => typeof row.groupId !== "string" && typeof row.normalizedPhone === "string" && /^\d{10,15}$/.test(row.normalizedPhone))
      .map((row) => row.normalizedPhone))];
    return { complete: true, cases: scoped.map((row) => row.record), legacyUnscopedPhones };
  },
});
