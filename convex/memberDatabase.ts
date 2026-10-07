// Database Member (Phase 1) — admin-gated Convex functions.
//
// Flow (matches the import UI state machine on the client):
//   1. generateMemberImportUploadUrl  → (optional) keep the raw file in storage
//   2. createMemberImport             → import metadata row, status "preview"
//   3. addMemberImportRows            → insert normalized rows in chunks (≤300)
//   4. finalizeMemberImport           → stamp summary counts + status "imported"
//      markMemberImportFailed         → record a failed partial import for history
//
// Reads:
//   listMemberImports        → upload history
//   listMemberDatabaseRows   → admin table (INCLUDES email/phone/rawRow — admin only)
//   getMemberDatabaseStats   → dashboard counters
//   deleteMemberImport       → remove an import + all its rows (re-import / cleanup)
//
// Every function requires the `member_database` capability. There is intentionally NO
// public query here — email/phone/rawRow must never reach a non-admin
// route. Nothing in this module touches profiles / players / rooms /
// tournaments.

import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { paginationOptsValidator } from "convex/server";
import { requireAdminCapability } from "./admin_auth";
import { logMemberDatabaseAudit } from "./memberDatabaseAdmin";
import { buildUnresolvedDuplicateGroups } from "./lib/memberDatabaseAdminCore";

// Hard cap on how many rows we scan/return in one query. A community
// spreadsheet is hundreds → low thousands of rows; this keeps a single
// query bounded and predictable. The UI paginates client-side.
const MAX_SCAN = 5000;

const memberStatusValidator = v.union(
  v.literal("unclaimed"),
  v.literal("claimed"),
  v.literal("needs_review"),
  v.literal("duplicate"),
  v.literal("inactive"),
);

// One normalized row as sent from the client (rawRow already stringified).
const importRowValidator = v.object({
  rowNumber: v.number(),
  displayName: v.optional(v.string()),
  plpUsername: v.optional(v.string()),
  mlbbNickname: v.optional(v.string()),
  mlbbId: v.optional(v.string()),
  role: v.optional(v.string()),
  mainHero: v.optional(v.string()),
  ageRange: v.optional(v.string()),
  rank: v.optional(v.string()),
  city: v.optional(v.string()),
  province: v.optional(v.string()),
  email: v.optional(v.string()),
  phone: v.optional(v.string()),
  status: memberStatusValidator,
  duplicateKey: v.optional(v.string()),
  rawRow: v.string(),
  normalizedSearchText: v.string(),
});

// ---------------------------------------------------------------------------
// Upload (optional raw-file retention)
// ---------------------------------------------------------------------------

export const generateMemberImportUploadUrl = mutation({
  args: { adminToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "member_database");
    return await ctx.storage.generateUploadUrl();
  },
});

// ---------------------------------------------------------------------------
// Import lifecycle
// ---------------------------------------------------------------------------

export const createMemberImport = mutation({
  args: {
    adminToken: v.string(),
    fileName: v.string(),
    source: v.union(v.literal("excel"), v.literal("csv"), v.literal("manual")),
    rowCount: v.number(),
    columnMapping: v.optional(v.string()),
    fileStorageId: v.optional(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    const { session } = await requireAdminCapability(ctx, args.adminToken, "member_database");
    const now = Date.now();
    const importId = await ctx.db.insert("memberImports", {
      fileName: args.fileName.slice(0, 200),
      fileStorageId: args.fileStorageId,
      uploadedBy: session.label,
      uploadedAt: now,
      rowCount: args.rowCount,
      status: "preview",
      source: args.source,
      columnMapping: args.columnMapping,
      createdAt: now,
      updatedAt: now,
    });
    return importId;
  },
});

export const addMemberImportRows = mutation({
  args: {
    adminToken: v.string(),
    importId: v.id("memberImports"),
    rows: v.array(importRowValidator),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "member_database");

    const parent = await ctx.db.get(args.importId);
    if (!parent) throw new ConvexError("Import tidak ditemukan.");
    if (parent.status !== "preview") {
      throw new ConvexError("Import sudah tidak berstatus preview.");
    }

    // Guardrail: keep a single mutation bounded (Convex per-call limits).
    if (args.rows.length > 300) {
      throw new ConvexError("Terlalu banyak baris per batch. Maks 300.");
    }

    const now = Date.now();
    for (const row of args.rows) {
      await ctx.db.insert("memberDatabaseRows", {
        importId: args.importId,
        rowNumber: row.rowNumber,
        displayName: row.displayName,
        plpUsername: row.plpUsername,
        mlbbNickname: row.mlbbNickname,
        mlbbId: row.mlbbId,
        role: row.role,
        mainHero: row.mainHero,
        ageRange: row.ageRange,
        rank: row.rank,
        city: row.city,
        province: row.province,
        email: row.email,
        phone: row.phone,
        status: row.status,
        duplicateKey: row.duplicateKey,
        rawRow: row.rawRow,
        normalizedSearchText: row.normalizedSearchText,
        createdAt: now,
        updatedAt: now,
      });
    }
    return { inserted: args.rows.length };
  },
});

export const finalizeMemberImport = mutation({
  args: {
    adminToken: v.string(),
    importId: v.id("memberImports"),
    importedCount: v.number(),
    duplicateCount: v.number(),
    needsReviewCount: v.number(),
    invalidCount: v.number(),
  },
  handler: async (ctx, args) => {
    const { session } = await requireAdminCapability(ctx, args.adminToken, "member_database");
    const parent = await ctx.db.get(args.importId);
    if (!parent) throw new ConvexError("Import tidak ditemukan.");
    if (parent.status !== "preview") {
      throw new ConvexError("Import sudah tidak berstatus preview.");
    }

    const skippedCount = args.invalidCount;
    await ctx.db.patch(args.importId, {
      status: "imported",
      importedCount: args.importedCount,
      duplicateCount: args.duplicateCount,
      needsReviewCount: args.needsReviewCount,
      invalidCount: args.invalidCount,
      skippedCount,
      updatedAt: Date.now(),
    });
    await logMemberDatabaseAudit(ctx, {
      action: "csv_imported",
      actorLabel: session.label,
      importId: args.importId,
      metadata: {
        fileName: parent.fileName,
        rowCount: parent.rowCount,
        importedCount: args.importedCount,
        duplicateCount: args.duplicateCount,
        needsReviewCount: args.needsReviewCount,
        invalidCount: args.invalidCount,
      },
    });
    return { ok: true };
  },
});

export const markMemberImportFailed = mutation({
  args: {
    adminToken: v.string(),
    importId: v.id("memberImports"),
    errorMessage: v.string(),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "member_database");
    const parent = await ctx.db.get(args.importId);
    if (!parent) throw new ConvexError("Import tidak ditemukan.");

    // A lost finalize response must never downgrade an already imported file.
    if (parent.status === "imported") return { status: "imported" as const };
    if (parent.status === "failed") return { status: "failed" as const };

    await ctx.db.patch(args.importId, {
      status: "failed",
      errorMessage: args.errorMessage.slice(0, 300),
      updatedAt: Date.now(),
    });
    return { status: "failed" as const };
  },
});

export const deleteMemberImport = mutation({
  args: { adminToken: v.string(), importId: v.id("memberImports") },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "member_database");

    // Remove all member rows for this import first, then the import row.
    const rows = await ctx.db
      .query("memberDatabaseRows")
      .withIndex("by_importId", (q) => q.eq("importId", args.importId))
      .collect();
    for (const row of rows) {
      await ctx.db.delete(row._id);
    }
    await ctx.db.delete(args.importId);
    return { deleted: rows.length };
  },
});

// ---------------------------------------------------------------------------
// Reads (admin-only)
// ---------------------------------------------------------------------------

export const listMemberImports = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "member_database");
    const imports = await ctx.db
      .query("memberImports")
      .withIndex("by_uploadedAt")
      .order("desc")
      .take(100);
    return imports.map((row) => ({
      _id: row._id,
      fileName: row.fileName,
      uploadedBy: row.uploadedBy ?? null,
      uploadedAt: row.uploadedAt,
      rowCount: row.rowCount,
      importedCount: row.importedCount ?? 0,
      duplicateCount: row.duplicateCount ?? 0,
      needsReviewCount: row.needsReviewCount ?? 0,
      invalidCount: row.invalidCount ?? 0,
      status: row.status,
      source: row.source,
    }));
  },
});

export const getMemberDatabaseStats = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "member_database");
    const rows = await ctx.db
      .query("memberDatabaseRows")
      .withIndex("by_createdAt")
      .order("desc")
      .take(MAX_SCAN);

    const byStatus: Record<string, number> = {};
    for (const row of rows) {
      byStatus[row.status] = (byStatus[row.status] ?? 0) + 1;
    }
    const duplicateGroups = buildUnresolvedDuplicateGroups(rows);
    const imports = await ctx.db
      .query("memberImports")
      .withIndex("by_uploadedAt")
      .order("desc")
      .take(MAX_SCAN);
    const pendingClaims = await ctx.db
      .query("memberClaims")
      .withIndex("by_status", (q) => q.eq("status", "pending"))
      .take(MAX_SCAN);
    return {
      total: rows.length,
      capped: rows.length >= MAX_SCAN,
      unclaimed: byStatus["unclaimed"] ?? 0,
      duplicate: duplicateGroups.length,
      duplicateRows: duplicateGroups.reduce((sum, group) => sum + group.rows.length, 0),
      duplicateStatusRows: byStatus["duplicate"] ?? 0,
      needsReview: byStatus["needs_review"] ?? 0,
      claimed: byStatus["claimed"] ?? 0,
      inactive: byStatus["inactive"] ?? 0,
      totalImports: imports.length,
      pendingClaims: pendingClaims.length,
    };
  },
});

function projectMemberTableRow(row: any) {
  return {
    _id: row._id,
    importId: row.importId,
    rowNumber: row.rowNumber,
    displayName: row.displayName ?? null,
    plpUsername: row.plpUsername ?? null,
    mlbbNickname: row.mlbbNickname ?? null,
    mlbbId: row.mlbbId ?? null,
    role: row.role ?? null,
    mainHero: row.mainHero ?? null,
    ageRange: row.ageRange ?? null,
    rank: row.rank ?? null,
    city: row.city ?? null,
    province: row.province ?? null,
    email: row.email ?? null,
    phone: row.phone ?? null,
    status: row.status,
    duplicateKey: row.duplicateKey ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

// Admin table feed. The Phase 4A path uses Convex cursor pagination and a
// narrow projection. The optional legacy branch remains temporarily for a
// backward-compatible backend-first deployment and is still bounded.
export const listMemberDatabaseRows = query({
  args: {
    adminToken: v.string(),
    importId: v.optional(v.id("memberImports")),
    status: v.optional(memberStatusValidator),
    search: v.optional(v.string()),
    role: v.optional(v.string()),
    rank: v.optional(v.string()),
    province: v.optional(v.string()),
    limit: v.optional(v.number()),
    paginationOpts: v.optional(paginationOptsValidator),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "member_database");

    if (args.paginationOpts) {
      const paginationOpts = {
        ...args.paginationOpts,
        numItems: Math.min(Math.max(args.paginationOpts.numItems, 1), 50),
      };
      const search = (args.search ?? "").trim().toLowerCase();
      let result;
      if (search) {
        result = await ctx.db
          .query("memberDatabaseRows")
          .withSearchIndex("search_normalized", (q) => {
            let searchQuery = q.search("normalizedSearchText", search);
            if (args.status) searchQuery = searchQuery.eq("status", args.status);
            if (args.importId) searchQuery = searchQuery.eq("importId", args.importId);
            if (args.role) searchQuery = searchQuery.eq("role", args.role);
            if (args.rank) searchQuery = searchQuery.eq("rank", args.rank);
            if (args.province) searchQuery = searchQuery.eq("province", args.province);
            return searchQuery;
          })
          .paginate(paginationOpts);
      } else {
        let ordered;
        if (args.importId) {
          ordered = ctx.db
            .query("memberDatabaseRows")
            .withIndex("by_importId_createdAt", (q) => q.eq("importId", args.importId!))
            .order("desc");
        } else if (args.status) {
          ordered = ctx.db
            .query("memberDatabaseRows")
            .withIndex("by_status_createdAt", (q) => q.eq("status", args.status!))
            .order("desc");
        } else {
          ordered = ctx.db.query("memberDatabaseRows").withIndex("by_createdAt").order("desc");
        }
        if (args.role || args.rank || args.province) {
          ordered = ordered.filter((q) => {
            const filters = [];
            if (args.role) filters.push(q.eq(q.field("role"), args.role));
            if (args.rank) filters.push(q.eq(q.field("rank"), args.rank));
            if (args.province) filters.push(q.eq(q.field("province"), args.province));
            return filters.length === 1 ? filters[0] : q.and(...filters);
          });
        }
        result = await ordered.paginate(paginationOpts);
      }
      return { ...result, page: result.page.map(projectMemberTableRow) };
    }

    // Prefer the most selective index available.
    let rows;
    if (args.importId) {
      const importId = args.importId;
      rows = await ctx.db
        .query("memberDatabaseRows")
        .withIndex("by_importId", (q) => q.eq("importId", importId))
        .take(MAX_SCAN);
    } else if (args.status) {
      const status = args.status;
      rows = await ctx.db
        .query("memberDatabaseRows")
        .withIndex("by_status", (q) => q.eq("status", status))
        .take(MAX_SCAN);
    } else {
      rows = await ctx.db
        .query("memberDatabaseRows")
        .withIndex("by_createdAt")
        .order("desc")
        .take(MAX_SCAN);
    }

    const search = (args.search ?? "").trim().toLowerCase();
    const roleFilter = (args.role ?? "").trim().toLowerCase();
    const rankFilter = (args.rank ?? "").trim().toLowerCase();
    const provinceFilter = (args.province ?? "").trim().toLowerCase();

    const filtered = rows.filter((row) => {
      if (args.status && row.status !== args.status) return false;
      if (search && !row.normalizedSearchText.includes(search)) return false;
      if (roleFilter && (row.role ?? "").toLowerCase() !== roleFilter) return false;
      if (rankFilter && (row.rank ?? "").toLowerCase() !== rankFilter) return false;
      if (provinceFilter && (row.province ?? "").toLowerCase() !== provinceFilter) return false;
      return true;
    });

    const limit = Math.min(Math.max(args.limit ?? 50, 1), 1000);
    const page = filtered.slice(0, limit);

    return {
      total: filtered.length,
      capped: rows.length >= MAX_SCAN,
      rows: page.map(projectMemberTableRow),
    };
  },
});

export const getMemberDatabaseRowDetail = query({
  args: { adminToken: v.string(), rowId: v.id("memberDatabaseRows") },
  handler: async (ctx, { adminToken, rowId }) => {
    await requireAdminCapability(ctx, adminToken, "member_database");
    const row = await ctx.db.get(rowId);
    if (!row) throw new ConvexError("Data member tidak ditemukan.");
    return { ...projectMemberTableRow(row), rawRow: row.rawRow };
  },
});
