import { v } from "convex/values";
import { mutation, query } from "./_generated/server";

const TABLE = "distributionSnapshots" as const;

async function activeRows(ctx: { db: { query: (t: typeof TABLE) => any } }) {
  return await ctx.db
    .query(TABLE)
    .withIndex("by_status", (q: any) => q.eq("status", "active"))
    .collect();
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const getActive = query({
  args: {},
  handler: async (ctx) => {
    const rows = await activeRows(ctx);
    rows.sort((a, b) => b.uploadedAt - a.uploadedAt);
    return rows[0] ?? null;
  },
});

export const listAll = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query(TABLE).collect();
    rows.sort((a, b) => b.uploadedAt - a.uploadedAt);
    return rows;
  },
});

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export const publish = mutation({
  args: {
    name: v.string(),
    uploadedBy: v.string(),
    totalMembers: v.number(),
    totalCities: v.number(),
    totalProvinces: v.number(),
    coverage: v.number(),
    data: v.string(),
  },
  handler: async (ctx, a) => {
    // Only one active snapshot — archive any currently active ones first.
    for (const r of await activeRows(ctx)) await ctx.db.patch(r._id, { status: "archived" });
    const now = Date.now();
    return await ctx.db.insert(TABLE, { ...a, status: "active", uploadedAt: now, createdAt: now });
  },
});

export const archive = mutation({
  args: { id: v.id(TABLE) },
  handler: async (ctx, { id }) => {
    await ctx.db.patch(id, { status: "archived" });
    return null;
  },
});

export const setActive = mutation({
  args: { id: v.id(TABLE) },
  handler: async (ctx, { id }) => {
    for (const r of await activeRows(ctx)) await ctx.db.patch(r._id, { status: "archived" });
    await ctx.db.patch(id, { status: "active" });
    return null;
  },
});

export const remove = mutation({
  args: { id: v.id(TABLE) },
  handler: async (ctx, { id }) => {
    await ctx.db.delete(id);
    return null;
  },
});
