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
// The public map projection resolves approved Profile locations on the
// server and falls back to imported rows without exposing either record.

import { v } from "convex/values";
import { query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireAdmin } from "./admin_auth";
import { requireEligibleMemberProfile } from "./authz";
import { getCanonicalMemberDistribution } from "./memberDistributionProjection";
import { censusMapSummary, getCanonicalCommunityCensus } from "./communityCensus";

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
  handler: async (ctx) => await getCanonicalMemberDistribution(ctx),
});

/** Current public map data. Analytics and /distribution-map both derive from
 * the same live verified-profile census and fingerprint. */
export const getLiveMemberDistribution = query({
  args: {},
  handler: async (ctx) => censusMapSummary(await getCanonicalCommunityCensus(ctx)),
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
