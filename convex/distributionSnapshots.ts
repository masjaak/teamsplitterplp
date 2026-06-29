import { v } from "convex/values";
import { mutation, query, type QueryCtx, type MutationCtx } from "./_generated/server";
import { requireAdmin } from "./admin_auth";
import { toAdminDistributionSnapshot, toPublicDistributionSnapshot } from "./dataStrip";

async function activeRows(ctx: QueryCtx | MutationCtx) {
  return await ctx.db
    .query("distributionSnapshots")
    .withIndex("by_status", (q) => q.eq("status", "active"))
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
    return rows[0] ? toPublicDistributionSnapshot(rows[0]) : null;
  },
});

export const listAll = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("distributionSnapshots").collect();
    rows.sort((a, b) => b.uploadedAt - a.uploadedAt);
    return rows.map(toPublicDistributionSnapshot);
  },
});

export const listAdmin = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const rows = await ctx.db.query("distributionSnapshots").collect();
    rows.sort((a, b) => b.uploadedAt - a.uploadedAt);
    return rows.map(toAdminDistributionSnapshot);
  },
});

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export const publish = mutation({
  args: {
    adminToken: v.string(),
    name: v.string(),
    uploadedBy: v.string(),
    totalMembers: v.number(),
    totalCities: v.number(),
    totalProvinces: v.number(),
    coverage: v.number(),
    data: v.string(),
    // Optional raw members JSON. New uploads from the admin form
    // always include this; older callers (pre-refactor) can still
    // call the mutation without it for backward compat. When set,
    // the public dashboard re-aggregates from this field so alias
    // / parser improvements apply without a re-upload.
    members: v.optional(v.string()),
  },
  handler: async (ctx, a) => {
    await requireAdmin(ctx, a.adminToken);
    // Strip out the auth arg before persistence — only the snapshot
    // payload belongs in the row.
    const { adminToken: _adminToken, ...rest } = a;
    void _adminToken;
    // Only one active snapshot — archive any currently active ones first.
    for (const r of await activeRows(ctx)) await ctx.db.patch(r._id, { status: "archived" });
    const now = Date.now();
    return await ctx.db.insert("distributionSnapshots", {
      ...rest,
      status: "active",
      uploadedAt: now,
      createdAt: now,
    });
  },
});

export const archive = mutation({
  args: { adminToken: v.string(), id: v.id("distributionSnapshots") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdmin(ctx, adminToken);
    await ctx.db.patch(id, { status: "archived" });
    return null;
  },
});

export const setActive = mutation({
  args: { adminToken: v.string(), id: v.id("distributionSnapshots") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdmin(ctx, adminToken);
    for (const r of await activeRows(ctx)) await ctx.db.patch(r._id, { status: "archived" });
    await ctx.db.patch(id, { status: "active" });
    return null;
  },
});

export const remove = mutation({
  args: { adminToken: v.string(), id: v.id("distributionSnapshots") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdmin(ctx, adminToken);
    await ctx.db.delete(id);
    return null;
  },
});
