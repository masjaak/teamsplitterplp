// Phase 3 — Database Member admin operations (all admin-gated):
//   - getMemberImportDetail        (Import History detail)
//   - listMemberRowsForExport      (CSV export + client-side dup grouping)
//   - updateMemberDatabaseRow      (lightweight row edit)
//   - markMemberRowStatus          (status change)
//   - resolveMemberDuplicate       (mark a row duplicate of a canonical)
//   - recordCsvExport              (audit a client-side export)
//   - listMemberDatabaseAuditLogs  (audit trail)
//
// Every function requires the member_database capability. Email/phone/rawRow are returned
// ONLY here (admin). Writes record an audit row via the internal
// logAudit helper. Self-contained (no imports from the app's src/ tree)
// so the Convex deploy bundle stays clean; the small normalization
// (duplicateKey/searchText) is re-derived inline as defense-in-depth and
// mirrors src/lib/member-admin.ts (which is unit-tested).

import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { requireAdminCapability } from "./admin_auth";
import {
  buildUnresolvedDuplicateGroups,
  type DuplicateCandidateStatus,
} from "./lib/memberDatabaseAdminCore";

// ---------------------------------------------------------------------------
// Inline normalization (mirror of src/lib/member-import + member-admin)
// ---------------------------------------------------------------------------

const clean = (v: unknown): string =>
  String(v ?? "")
    .replace(/\s+/g, " ")
    .trim();

const lower = (v: unknown): string => clean(v).toLowerCase();

function normalizePhone(v: unknown): string {
  let digits = String(v ?? "").replace(/[^\d]/g, "");
  if (!digits) return "";
  if (digits.startsWith("0")) digits = "62" + digits.slice(1);
  return digits;
}

type MemberFields = {
  displayName?: string;
  plpUsername?: string;
  mlbbNickname?: string;
  mlbbId?: string;
  role?: string;
  rank?: string;
  city?: string;
  province?: string;
  email?: string;
  phone?: string;
};

function computeDuplicateKey(f: MemberFields): string | null {
  const email = lower(f.email);
  if (email) return `email:${email}`;
  const mlbbId = lower(f.mlbbId);
  if (mlbbId) return `mlbbid:${mlbbId}`;
  const plpUsername = lower(f.plpUsername);
  if (plpUsername) return `plpusername:${plpUsername}`;
  const phone = normalizePhone(f.phone);
  if (phone) return `phone:${phone}`;
  const name = lower(f.displayName);
  const nick = lower(f.mlbbNickname);
  if (name || nick) return `name:${name}|${nick}`;
  return null;
}

function computeSearchText(f: MemberFields): string {
  return [
    f.displayName,
    f.plpUsername,
    f.mlbbNickname,
    f.mlbbId,
    f.role,
    f.rank,
    f.city,
    f.province,
    f.email,
    f.phone,
  ]
    .filter((p): p is string => Boolean(p && p.trim()))
    .join(" ")
    .toLowerCase();
}

function maskDuplicateGroupKey(groupKey: string): string {
  const separator = groupKey.indexOf(":");
  const type = separator >= 0 ? groupKey.slice(0, separator) : "";
  const value = separator >= 0 ? groupKey.slice(separator + 1) : groupKey;
  if (!value) return "—";
  if (type === "email") {
    const at = value.indexOf("@");
    if (at <= 0) return value;
    return `${value[0]}***${value.slice(at)}`;
  }
  if (type === "phone") {
    if (value.length <= 4) return "***";
    return `${value.slice(0, 3)}***${value.slice(-2)}`;
  }
  if (value.length <= 6) return value;
  return `${value.slice(0, 3)}***${value.slice(-2)}`;
}

const MAX_SCAN = 5000;

const memberStatusValidator = v.union(
  v.literal("unclaimed"),
  v.literal("claimed"),
  v.literal("needs_review"),
  v.literal("duplicate"),
  v.literal("inactive"),
);

const auditActionValidator = v.union(
  v.literal("import_created"),
  v.literal("csv_imported"),
  v.literal("row_updated"),
  v.literal("row_status_changed"),
  v.literal("duplicate_marked"),
  v.literal("duplicate_resolved"),
  v.literal("csv_exported"),
  v.literal("claim_approved"),
  v.literal("claim_rejected"),
);

// ---------------------------------------------------------------------------
// Internal audit helper (NOT a public mutation — called from handlers)
// ---------------------------------------------------------------------------

type AuditInput = {
  action:
    | "import_created"
    | "csv_imported"
    | "row_updated"
    | "row_status_changed"
    | "duplicate_marked"
    | "duplicate_resolved"
    | "csv_exported"
    | "claim_approved"
    | "claim_rejected";
  actorLabel?: string;
  memberDatabaseRowId?: Id<"memberDatabaseRows">;
  importId?: Id<"memberImports">;
  claimId?: Id<"memberClaims">;
  before?: unknown;
  after?: unknown;
  metadata?: unknown;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function logMemberDatabaseAudit(ctx: any, input: AuditInput): Promise<void> {
  const j = (v: unknown) => (v === undefined ? undefined : JSON.stringify(v).slice(0, 4000));
  await ctx.db.insert("memberDatabaseAuditLogs", {
    action: input.action,
    actorLabel: input.actorLabel,
    memberDatabaseRowId: input.memberDatabaseRowId,
    importId: input.importId,
    claimId: input.claimId,
    before: j(input.before),
    after: j(input.after),
    metadata: j(input.metadata),
    createdAt: Date.now(),
  });
}

// Admin-safe full row projection (admin sees email/phone; rawRow only on detail).
type RowDoc = Record<string, unknown> & {
  _id: Id<"memberDatabaseRows">;
  status: DuplicateCandidateStatus;
};

function adminRow(row: RowDoc) {
  return {
    _id: row._id,
    importId: row.importId ?? null,
    rowNumber: row.rowNumber ?? null,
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
    matchedClerkUserId: row.matchedClerkUserId ?? null,
    matchedProfileId: row.matchedProfileId ?? null,
    canonicalMemberDatabaseRowId: row.canonicalMemberDatabaseRowId ?? null,
    note: row.note ?? null,
    createdAt: row.createdAt ?? null,
    updatedAt: row.updatedAt ?? null,
  };
}

// ---------------------------------------------------------------------------
// Import History
// ---------------------------------------------------------------------------

export const getMemberImportDetail = query({
  args: { adminToken: v.string(), importId: v.id("memberImports") },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "member_database");
    const row = await ctx.db.get(args.importId);
    if (!row) return null;
    return {
      _id: row._id,
      fileName: row.fileName,
      uploadedBy: row.uploadedBy ?? null,
      uploadedAt: row.uploadedAt,
      source: row.source,
      status: row.status,
      rowCount: row.rowCount,
      importedCount: row.importedCount ?? 0,
      skippedCount: row.skippedCount ?? 0,
      duplicateCount: row.duplicateCount ?? 0,
      needsReviewCount: row.needsReviewCount ?? 0,
      invalidCount: row.invalidCount ?? 0,
      columnMapping: row.columnMapping ?? null,
      errorMessage: row.errorMessage ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  },
});

// ---------------------------------------------------------------------------
// Export feed (admin) — also used client-side for the Duplicate Resolver.
// ---------------------------------------------------------------------------

export const listMemberRowsForExport = query({
  args: {
    adminToken: v.string(),
    importId: v.optional(v.id("memberImports")),
    status: v.optional(memberStatusValidator),
    duplicateOnly: v.optional(v.boolean()),
    needsReviewOnly: v.optional(v.boolean()),
    search: v.optional(v.string()),
    role: v.optional(v.string()),
    rank: v.optional(v.string()),
    province: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "member_database");

    let rows: RowDoc[];
    if (args.importId) {
      const importId = args.importId;
      rows = (await ctx.db
        .query("memberDatabaseRows")
        .withIndex("by_importId", (q) => q.eq("importId", importId))
        .take(MAX_SCAN)) as RowDoc[];
    } else if (args.status) {
      const status = args.status;
      rows = (await ctx.db
        .query("memberDatabaseRows")
        .withIndex("by_status", (q) => q.eq("status", status))
        .take(MAX_SCAN)) as RowDoc[];
    } else {
      rows = (await ctx.db
        .query("memberDatabaseRows")
        .withIndex("by_createdAt")
        .order("desc")
        .take(MAX_SCAN)) as RowDoc[];
    }

    const search = (args.search ?? "").trim().toLowerCase();
    const roleF = (args.role ?? "").trim().toLowerCase();
    const rankF = (args.rank ?? "").trim().toLowerCase();
    const provF = (args.province ?? "").trim().toLowerCase();

    const filtered = rows.filter((r) => {
      if (args.duplicateOnly && r.status !== "duplicate") return false;
      if (args.needsReviewOnly && r.status !== "needs_review") return false;
      if (args.status && r.status !== args.status) return false;
      if (search && !String(r.normalizedSearchText ?? "").includes(search)) return false;
      if (roleF && String(r.role ?? "").toLowerCase() !== roleF) return false;
      if (rankF && String(r.rank ?? "").toLowerCase() !== rankF) return false;
      if (provF && String(r.province ?? "").toLowerCase() !== provF) return false;
      return true;
    });

    return {
      total: filtered.length,
      capped: rows.length >= MAX_SCAN,
      rows: filtered.map(adminRow),
    };
  },
});

// ---------------------------------------------------------------------------
// Duplicate Resolver source of truth
// ---------------------------------------------------------------------------

export const listDuplicateMemberGroups = query({
  args: {
    adminToken: v.string(),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "member_database");
    const limit = Math.min(Math.max(args.limit ?? 100, 1), 500);
    const rows = (await ctx.db
      .query("memberDatabaseRows")
      .withIndex("by_createdAt")
      .order("desc")
      .take(MAX_SCAN)) as RowDoc[];

    const groups = buildUnresolvedDuplicateGroups(rows);
    return {
      total: groups.length,
      duplicateRows: groups.reduce((sum, group) => sum + group.rows.length, 0),
      capped: rows.length >= MAX_SCAN,
      groups: groups.slice(0, limit).map((group) => ({
        groupId: group.groupKey,
        groupKey: group.groupKey,
        groupKeyMasked: maskDuplicateGroupKey(group.groupKey),
        count: group.rows.length,
        groupType: group.groupType,
        confidence: group.confidence,
        suggestedCanonicalId: group.suggestedCanonicalId,
        rows: group.rows.map(adminRow),
      })),
    };
  },
});

// ---------------------------------------------------------------------------
// Lightweight row edit
// ---------------------------------------------------------------------------

export const updateMemberDatabaseRow = mutation({
  args: {
    adminToken: v.string(),
    rowId: v.id("memberDatabaseRows"),
    patch: v.object({
      displayName: v.optional(v.string()),
      plpUsername: v.optional(v.string()),
      mlbbNickname: v.optional(v.string()),
      mlbbId: v.optional(v.string()),
      role: v.optional(v.string()),
      rank: v.optional(v.string()),
      city: v.optional(v.string()),
      province: v.optional(v.string()),
      email: v.optional(v.string()),
      phone: v.optional(v.string()),
      status: v.optional(memberStatusValidator),
      note: v.optional(v.string()),
    }),
  },
  handler: async (ctx, args) => {
    const session = await requireAdminCapability(ctx, args.adminToken, "member_database");
    const row = (await ctx.db.get(args.rowId)) as RowDoc | null;
    if (!row) throw new ConvexError("Data member tidak ditemukan.");

    const p = args.patch;
    // Build the post-edit field set (existing values unless patched).
    const next: MemberFields & { status?: string; note?: string } = {
      displayName: p.displayName !== undefined ? clean(p.displayName) : (row.displayName as string),
      plpUsername: p.plpUsername !== undefined ? clean(p.plpUsername) : (row.plpUsername as string),
      mlbbNickname:
        p.mlbbNickname !== undefined ? clean(p.mlbbNickname) : (row.mlbbNickname as string),
      mlbbId: p.mlbbId !== undefined ? clean(p.mlbbId) : (row.mlbbId as string),
      role: p.role !== undefined ? clean(p.role) : (row.role as string),
      rank: p.rank !== undefined ? clean(p.rank) : (row.rank as string),
      city: p.city !== undefined ? clean(p.city) : (row.city as string),
      province: p.province !== undefined ? clean(p.province) : (row.province as string),
      email: p.email !== undefined ? lower(p.email) : (row.email as string),
      phone: p.phone !== undefined ? normalizePhone(p.phone) : (row.phone as string),
    };

    const before = adminRow(row);
    const patch: Record<string, unknown> = {
      duplicateKey: computeDuplicateKey(next) ?? undefined,
      normalizedSearchText: computeSearchText(next),
      updatedAt: Date.now(),
    };
    // Only write fields the admin actually edited (empty string clears).
    for (const key of [
      "displayName",
      "plpUsername",
      "mlbbNickname",
      "mlbbId",
      "role",
      "rank",
      "city",
      "province",
    ] as const) {
      if (p[key] !== undefined) patch[key] = clean(p[key]) || undefined;
    }
    if (p.email !== undefined) patch.email = lower(p.email) || undefined;
    if (p.phone !== undefined) patch.phone = normalizePhone(p.phone) || undefined;
    if (p.note !== undefined) patch.note = clean(p.note) || undefined;

    const statusChanged = p.status !== undefined && p.status !== row.status;
    if (p.status !== undefined) patch.status = p.status;

    await ctx.db.patch(args.rowId, patch);

    await logMemberDatabaseAudit(ctx, {
      action: statusChanged ? "row_status_changed" : "row_updated",
      actorLabel: session.session.label,
      memberDatabaseRowId: args.rowId,
      before,
      after: { ...before, ...patch },
    });

    return { ok: true };
  },
});

// ---------------------------------------------------------------------------
// Status change (lightweight, e.g. mark needs_review / inactive / duplicate)
// ---------------------------------------------------------------------------

export const markMemberRowStatus = mutation({
  args: {
    adminToken: v.string(),
    rowId: v.id("memberDatabaseRows"),
    status: memberStatusValidator,
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const session = await requireAdminCapability(ctx, args.adminToken, "member_database");
    const row = (await ctx.db.get(args.rowId)) as RowDoc | null;
    if (!row) throw new ConvexError("Data member tidak ditemukan.");

    const beforeStatus = row.status;
    await ctx.db.patch(args.rowId, {
      status: args.status,
      note: args.note !== undefined ? clean(args.note) || undefined : (row.note as string),
      updatedAt: Date.now(),
    });

    await logMemberDatabaseAudit(ctx, {
      action: args.status === "duplicate" ? "duplicate_marked" : "row_status_changed",
      actorLabel: session.session.label,
      memberDatabaseRowId: args.rowId,
      before: { status: beforeStatus },
      after: { status: args.status },
      metadata: args.note ? { note: clean(args.note) } : undefined,
    });
    return { ok: true };
  },
});

// ---------------------------------------------------------------------------
// Duplicate resolution — mark a row as duplicate of a canonical row.
// NEVER deletes. Optionally merges only-empty safe fields into canonical.
// ---------------------------------------------------------------------------

export const resolveMemberDuplicate = mutation({
  args: {
    adminToken: v.string(),
    canonicalRowId: v.id("memberDatabaseRows"),
    duplicateRowId: v.id("memberDatabaseRows"),
    note: v.optional(v.string()),
    mergeEmptyFields: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const session = await requireAdminCapability(ctx, args.adminToken, "member_database");
    if (args.canonicalRowId === args.duplicateRowId) {
      throw new ConvexError("Canonical dan duplicate tidak boleh baris yang sama.");
    }
    const canonical = (await ctx.db.get(args.canonicalRowId)) as RowDoc | null;
    const duplicate = (await ctx.db.get(args.duplicateRowId)) as RowDoc | null;
    if (!canonical || !duplicate) throw new ConvexError("Baris tidak ditemukan.");

    const now = Date.now();

    // Optionally fill only-empty canonical fields from the duplicate.
    if (args.mergeEmptyFields) {
      const mergeable = [
        "displayName",
        "plpUsername",
        "mlbbNickname",
        "mlbbId",
        "role",
        "rank",
        "city",
        "province",
        "email",
        "phone",
      ] as const;
      const merge: Record<string, unknown> = {};
      for (const key of mergeable) {
        const cur = clean(canonical[key]);
        const dup = clean(duplicate[key]);
        if (!cur && dup) merge[key] = duplicate[key];
      }
      if (Object.keys(merge).length > 0) {
        const merged: MemberFields = { ...(canonical as MemberFields), ...(merge as MemberFields) };
        merge.duplicateKey = computeDuplicateKey(merged) ?? undefined;
        merge.normalizedSearchText = computeSearchText(merged);
        merge.updatedAt = now;
        await ctx.db.patch(args.canonicalRowId, merge);
      }
    }

    const beforeStatus = duplicate.status;
    await ctx.db.patch(args.duplicateRowId, {
      status: "duplicate",
      canonicalMemberDatabaseRowId: args.canonicalRowId,
      duplicateResolvedAt: now,
      duplicateResolvedBy: session.session.label,
      duplicateResolutionNote: args.note ? clean(args.note) : undefined,
      updatedAt: now,
    });

    await logMemberDatabaseAudit(ctx, {
      action: "duplicate_resolved",
      actorLabel: session.session.label,
      memberDatabaseRowId: args.duplicateRowId,
      before: { status: beforeStatus },
      after: { status: "duplicate", canonicalMemberDatabaseRowId: String(args.canonicalRowId) },
      metadata: { canonicalRowId: String(args.canonicalRowId), note: args.note ?? null },
    });
    return { ok: true };
  },
});

// ---------------------------------------------------------------------------
// Audit a client-side CSV export
// ---------------------------------------------------------------------------

export const recordCsvExport = mutation({
  args: {
    adminToken: v.string(),
    mode: v.string(),
    rowCount: v.number(),
  },
  handler: async (ctx, args) => {
    const session = await requireAdminCapability(ctx, args.adminToken, "member_database");
    await logMemberDatabaseAudit(ctx, {
      action: "csv_exported",
      actorLabel: session.session.label,
      metadata: { mode: args.mode, rowCount: args.rowCount },
    });
    return { ok: true };
  },
});

// ---------------------------------------------------------------------------
// Audit trail listing
// ---------------------------------------------------------------------------

export const listMemberDatabaseAuditLogs = query({
  args: {
    adminToken: v.string(),
    action: v.optional(auditActionValidator),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "member_database");
    const limit = Math.min(Math.max(args.limit ?? 100, 1), 500);

    const logs = args.action
      ? await ctx.db
          .query("memberDatabaseAuditLogs")
          .withIndex("by_action", (q) => q.eq("action", args.action!))
          .order("desc")
          .take(limit)
      : await ctx.db
          .query("memberDatabaseAuditLogs")
          .withIndex("by_createdAt")
          .order("desc")
          .take(limit);

    const logRows = logs.map((log) => ({
      _id: log._id,
      action: log.action,
      actorLabel: log.actorLabel ?? null,
      memberDatabaseRowId: log.memberDatabaseRowId ?? null,
      importId: log.importId ?? null,
      claimId: log.claimId ?? null,
      before: log.before ?? null,
      after: log.after ?? null,
      metadata: log.metadata ?? null,
      createdAt: log.createdAt,
    }));

    if (args.action && args.action !== "csv_imported" && args.action !== "import_created") {
      return logRows;
    }

    const auditedImportIds = new Set(
      logs
        .filter(
          (log) =>
            log.importId && (log.action === "csv_imported" || log.action === "import_created"),
        )
        .map((log) => String(log.importId)),
    );
    const imports = await ctx.db
      .query("memberImports")
      .withIndex("by_uploadedAt")
      .order("desc")
      .take(limit);
    const importFallbacks = imports
      .filter((imp) => !auditedImportIds.has(String(imp._id)))
      .map((imp) => ({
        _id: `import:${String(imp._id)}`,
        action: "csv_imported",
        actorLabel: imp.uploadedBy ?? null,
        memberDatabaseRowId: null,
        importId: imp._id,
        claimId: null,
        before: null,
        after: null,
        metadata: JSON.stringify({
          fallbackSource: "memberImports",
          fileName: imp.fileName,
          rowCount: imp.rowCount,
          importedCount: imp.importedCount ?? 0,
          duplicateCount: imp.duplicateCount ?? 0,
          needsReviewCount: imp.needsReviewCount ?? 0,
          invalidCount: imp.invalidCount ?? 0,
          status: imp.status,
        }),
        createdAt: imp.uploadedAt,
      }));

    return [...logRows, ...importFallbacks]
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit);
  },
});
