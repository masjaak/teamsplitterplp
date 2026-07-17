import { ConvexError, v } from "convex/values";
import { mutation, query, type QueryCtx, type MutationCtx } from "./_generated/server";
import { requireAdmin } from "./admin_auth";
import { toAdminDistributionSnapshot, toPublicDistributionSnapshot } from "./dataStrip";
import { getCanonicalMemberDistribution } from "./memberDistributionProjection";

type SnapshotRow = Record<string, unknown> & {
  _id: import("./_generated/dataModel").Id<"distributionSnapshots">;
  status: string;
  uploadedAt: number;
  generatedAt?: number;
  publishedAt?: number;
  sourceMemberCount?: number;
  sourceUpdatedAt?: number;
};

async function activeRows(ctx: QueryCtx | MutationCtx) {
  return await ctx.db
    .query("distributionSnapshots")
    .withIndex("by_status", (q) => q.eq("status", "active"))
    .collect();
}

function sortTime(row: SnapshotRow) {
  return row.publishedAt ?? row.generatedAt ?? row.uploadedAt;
}

function freshnessStatus(
  row: SnapshotRow,
  live: { totalMembers: number; latestSourceUpdatedAt: number },
) {
  // Explicit rule: a generated snapshot is outdated when either the canonical
  // population differs or a canonical source row changed after generation.
  // Legacy rows lack source metadata and therefore report "unknown".
  if (row.sourceMemberCount === undefined || row.sourceUpdatedAt === undefined) return "unknown";
  return row.sourceMemberCount === live.totalMembers &&
    row.sourceUpdatedAt >= live.latestSourceUpdatedAt
    ? "fresh"
    : "outdated";
}

function canonicalSnapshotData(
  distribution: Awaited<ReturnType<typeof getCanonicalMemberDistribution>>,
) {
  return JSON.stringify({
    cities: distribution.provinces.flatMap((province) =>
      province.cities.map((city) => ({
        city: city.city,
        province: province.province,
        count: city.count,
      })),
    ),
    provinces: distribution.provinces.map((province) => ({
      province: province.province,
      count: province.count,
    })),
  });
}

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const getActive = query({
  args: {},
  handler: async (ctx) => {
    const rows = (await activeRows(ctx)) as SnapshotRow[];
    rows.sort((a, b) => sortTime(b) - sortTime(a));
    if (!rows[0]) return null;
    const live = await getCanonicalMemberDistribution(ctx);
    return {
      ...toPublicDistributionSnapshot(rows[0]),
      freshnessStatus: freshnessStatus(rows[0], live),
    };
  },
});

export const listAll = query({
  args: {},
  handler: async (ctx) => {
    const rows = ((await ctx.db.query("distributionSnapshots").collect()) as SnapshotRow[]).filter(
      (row) => row.status !== "draft",
    );
    rows.sort((a, b) => sortTime(b) - sortTime(a));
    return rows.map(toPublicDistributionSnapshot);
  },
});

export const listAdmin = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const [rows, live] = await Promise.all([
      ctx.db.query("distributionSnapshots").collect() as Promise<SnapshotRow[]>,
      getCanonicalMemberDistribution(ctx),
    ]);
    rows.sort((a, b) => sortTime(b) - sortTime(a));
    return rows.map((row) => ({
      ...toAdminDistributionSnapshot(row),
      liveTotalMembers: live.totalMembers,
      deltaMembers: live.totalMembers - (row.sourceMemberCount ?? row.totalMembers as number),
      freshnessStatus: freshnessStatus(row, live),
    }));
  },
});

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export const generate = mutation({
  args: {
    adminToken: v.string(),
    name: v.string(),
    uploadedBy: v.string(),
  },
  handler: async (ctx, { adminToken, name, uploadedBy }) => {
    await requireAdmin(ctx, adminToken);
    const now = Date.now();
    const distribution = await getCanonicalMemberDistribution(ctx, now);
    return await ctx.db.insert("distributionSnapshots", {
      name: name.trim() || "Canonical Member Distribution",
      status: "draft",
      uploadedBy,
      uploadedAt: now,
      totalMembers: distribution.totalMembers,
      totalCities: distribution.totalCities,
      totalProvinces: distribution.totalProvinces,
      coverage: distribution.coverage,
      data: canonicalSnapshotData(distribution),
      generatedAt: now,
      sourceMemberCount: distribution.totalMembers,
      sourceUpdatedAt: distribution.latestSourceUpdatedAt,
      unknownLocationCount: distribution.unknownLocationCount,
      sourceDiagnostics: JSON.stringify({
        totalClaimed: distribution.totalClaimed,
        totalUnclaimed: distribution.totalUnclaimed,
        profileLocations: distribution.resolvedProfileLocationCount,
        importedLocations: distribution.importedLocationCount,
        ambiguousLinks: distribution.ambiguousLinkCount,
        duplicatesSuppressed: distribution.duplicateSuppressedCount,
        capped: distribution.capped,
      }),
      createdAt: now,
    });
  },
});

export const publishGenerated = mutation({
  args: { adminToken: v.string(), id: v.id("distributionSnapshots") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdmin(ctx, adminToken);
    const target = await ctx.db.get(id);
    if (!target || target.status !== "draft") {
      throw new ConvexError("Snapshot draft tidak ditemukan.");
    }
    for (const row of await activeRows(ctx)) {
      await ctx.db.patch(row._id, { status: "archived" });
    }
    await ctx.db.patch(id, { status: "active", publishedAt: Date.now() });
    return null;
  },
});

// Deprecated compatibility endpoint for the previous frontend. New admin
// clients use generate + publishGenerated so client-supplied member rows are
// never the canonical snapshot source.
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
    await ctx.db.patch(id, { status: "active", publishedAt: Date.now() });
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
