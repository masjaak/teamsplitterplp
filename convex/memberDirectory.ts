// Phase 4 — member directory / map data sourced from memberDatabaseRows.
//
// Three read models:
//   - getMemberDistributionFromDatabase: PUBLIC, returns aggregate counts
//     only (no names/PII) for the community map.
//   - searchSafeMemberDatabaseRows: eligible-member directory search with
//     an explicit UI-only projection and no internal linkage/contact fields.
//   - adminSearchMemberDatabaseForAssignment: requireAdmin; safe fields +
//     matchedProfileId for the assignment picker (still no phone/rawRow).
//
// Usable statuses (claimed/unclaimed) and aggregation mirror the
// unit-tested src/lib/member-source.ts (kept inline so the Convex deploy
// bundle stays self-contained).

import { v } from "convex/values";
import { query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireAdmin } from "./admin_auth";
import { requireEligibleMemberProfile } from "./authz";

const MAX_SCAN = 5000;

type MemberStatusLiteral = "unclaimed" | "claimed" | "needs_review" | "duplicate" | "inactive";

const clean = (v: unknown): string | undefined => {
  const s = String(v ?? "").trim();
  return s ? s : undefined;
};

type RowDoc = Record<string, unknown> & {
  _id: Id<"memberDatabaseRows">;
  status: string;
};

// Usable = selectable member record. Excludes duplicate/inactive/needs_review.
function isUsable(status: string): boolean {
  return status === "unclaimed" || status === "claimed";
}

// Member projection — only fields rendered by /members.
function memberRow(row: RowDoc) {
  return {
    displayName: clean(row.displayName) ?? null,
    plpUsername: clean(row.plpUsername) ?? null,
    mlbbNickname: clean(row.mlbbNickname) ?? null,
    role: clean(row.role) ?? null,
    rank: clean(row.rank) ?? null,
    city: clean(row.city) ?? null,
    province: clean(row.province) ?? null,
    status: row.status,
  };
}

// Admin assignment needs stable row/link references, still without private contact/raw fields.
function adminRow(row: RowDoc) {
  return {
    ...memberRow(row),
    id: String(row._id),
    mlbbId: clean(row.mlbbId) ?? null,
    matchedProfileId: clean(row.matchedProfileId) ?? null,
  };
}

// ---------------------------------------------------------------------------
// Public map — aggregate counts only
// ---------------------------------------------------------------------------

export const getMemberDistributionFromDatabase = query({
  args: {},
  handler: async (ctx) => {
    // Only scan usable statuses via the by_status index (two small reads)
    // instead of the whole table.
    const unclaimed = (await ctx.db
      .query("memberDatabaseRows")
      .withIndex("by_status", (q) => q.eq("status", "unclaimed"))
      .take(MAX_SCAN)) as RowDoc[];
    const claimed = (await ctx.db
      .query("memberDatabaseRows")
      .withIndex("by_status", (q) => q.eq("status", "claimed"))
      .take(MAX_SCAN)) as RowDoc[];
    const rows = [...unclaimed, ...claimed];

    const provinceMap = new Map<
      string,
      { count: number; claimed: number; unclaimed: number; cities: Map<string, number> }
    >();
    const distinctCities = new Set<string>();
    let totalClaimed = 0;
    let totalUnclaimed = 0;
    let unknownLocationCount = 0;

    for (const row of rows) {
      if (!isUsable(row.status)) continue;
      if (row.status === "claimed") totalClaimed += 1;
      else totalUnclaimed += 1;

      const city = clean(row.city);
      const province = clean(row.province);
      if (!city && !province) {
        unknownLocationCount += 1;
        continue;
      }
      const key = province ?? "Tanpa Provinsi";
      const entry = provinceMap.get(key) ?? {
        count: 0,
        claimed: 0,
        unclaimed: 0,
        cities: new Map<string, number>(),
      };
      entry.count += 1;
      if (row.status === "claimed") entry.claimed += 1;
      else entry.unclaimed += 1;
      if (city) {
        entry.cities.set(city, (entry.cities.get(city) ?? 0) + 1);
        distinctCities.add(city);
      }
      provinceMap.set(key, entry);
    }

    const provinces = [...provinceMap.entries()]
      .map(([province, e]) => ({
        province,
        count: e.count,
        claimedCount: e.claimed,
        unclaimedCount: e.unclaimed,
        cities: [...e.cities.entries()]
          .map(([city, count]) => ({ city, count }))
          .sort((a, b) => b.count - a.count || a.city.localeCompare(b.city)),
      }))
      .sort((a, b) => b.count - a.count || a.province.localeCompare(b.province));

    return {
      totalMembers: totalClaimed + totalUnclaimed,
      totalClaimed,
      totalUnclaimed,
      totalCities: distinctCities.size,
      totalProvinces: provinceMap.size,
      unknownLocationCount,
      capped: unclaimed.length >= MAX_SCAN || claimed.length >= MAX_SCAN,
      provinces,
    };
  },
});

// ---------------------------------------------------------------------------
// Member-facing directory search (safe by shape)
// ---------------------------------------------------------------------------

function applyTextFilters(
  rows: RowDoc[],
  args: { search?: string; role?: string; rank?: string; city?: string; province?: string },
): RowDoc[] {
  const search = (args.search ?? "").trim().toLowerCase();
  const role = (args.role ?? "").trim().toLowerCase();
  const rank = (args.rank ?? "").trim().toLowerCase();
  const city = (args.city ?? "").trim().toLowerCase();
  const province = (args.province ?? "").trim().toLowerCase();
  return rows.filter((r) => {
    if (search && !String(r.normalizedSearchText ?? "").includes(search)) return false;
    if (role && String(r.role ?? "").toLowerCase() !== role) return false;
    if (rank && String(r.rank ?? "").toLowerCase() !== rank) return false;
    if (city && String(r.city ?? "").toLowerCase() !== city) return false;
    if (province && String(r.province ?? "").toLowerCase() !== province) return false;
    return true;
  });
}

export const searchSafeMemberDatabaseRows = query({
  args: {
    search: v.optional(v.string()),
    role: v.optional(v.string()),
    rank: v.optional(v.string()),
    city: v.optional(v.string()),
    province: v.optional(v.string()),
    status: v.optional(v.union(v.literal("claimed"), v.literal("unclaimed"))),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireEligibleMemberProfile(ctx);
    const limit = Math.min(Math.max(args.limit ?? 25, 1), 100);

    // Restrict to usable statuses up front (by_status index).
    const statuses: MemberStatusLiteral[] = args.status ? [args.status] : ["unclaimed", "claimed"];
    let rows: RowDoc[] = [];
    for (const s of statuses) {
      const part = (await ctx.db
        .query("memberDatabaseRows")
        .withIndex("by_status", (q) => q.eq("status", s))
        .take(MAX_SCAN)) as RowDoc[];
      rows = rows.concat(part);
    }

    const filtered = applyTextFilters(rows, args).slice(0, limit);
    return {
      total: filtered.length,
      rows: filtered.map(memberRow),
    };
  },
});

// ---------------------------------------------------------------------------
// Admin assignment picker (admin-gated)
// ---------------------------------------------------------------------------

export const adminSearchMemberDatabaseForAssignment = query({
  args: {
    adminToken: v.string(),
    search: v.optional(v.string()),
    status: v.optional(
      v.union(
        v.literal("unclaimed"),
        v.literal("claimed"),
        v.literal("needs_review"),
        v.literal("duplicate"),
        v.literal("inactive"),
      ),
    ),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const limit = Math.min(Math.max(args.limit ?? 25, 1), 100);

    // Admin may search any status; default to usable ones for assignment.
    const statuses: MemberStatusLiteral[] = args.status ? [args.status] : ["unclaimed", "claimed"];
    let rows: RowDoc[] = [];
    for (const s of statuses) {
      const part = (await ctx.db
        .query("memberDatabaseRows")
        .withIndex("by_status", (q) => q.eq("status", s))
        .take(MAX_SCAN)) as RowDoc[];
      rows = rows.concat(part);
    }

    const filtered = applyTextFilters(rows, { search: args.search }).slice(0, limit);
    // Admin picker still uses the safe shape (no phone/rawRow); matchedProfileId
    // helps link an existing profile if present.
    return {
      total: filtered.length,
      rows: filtered.map(adminRow),
    };
  },
});
