// Phase 11B — Google Sheets snapshot: status + history (NON-node).
//
// One-way export only (Convex → Sheets). This file holds the
// admin-gated query/mutation that DON'T need the Node runtime:
//   - getGoogleSheetsBackupStatus: safe booleans + masked id (no secrets)
//   - recordSheetsBackupExport:    history row (target = google_sheets)
//
// The actual Sheets write (network + crypto) lives in the "use node"
// action convex/sheetsBackupActions.ts. Convex stays source of truth —
// no import-back, no two-way sync.

import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdminCapability } from "./admin_auth";
import { getSheetsConfigStatus } from "../src/lib/sheets-backup";

const backupTypeValidator = v.union(
  v.literal("member_database"),
  v.literal("signed_users"),
  v.literal("profiles"),
  v.literal("rooms"),
  v.literal("participants"),
  v.literal("claims"),
  v.literal("audit_logs"),
  v.literal("push_summary"),
);

// Safe config status — booleans + masked spreadsheet id only. Reads
// Convex deployment env vars; NEVER returns raw env values.
export const getGoogleSheetsBackupStatus = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "backup");
    return getSheetsConfigStatus({
      GOOGLE_SHEETS_SPREADSHEET_ID: process.env.GOOGLE_SHEETS_SPREADSHEET_ID,
      GOOGLE_SERVICE_ACCOUNT_EMAIL: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY,
      GOOGLE_SERVICE_ACCOUNT_JSON: process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
    });
  },
});

// Record a Google Sheets export in the shared backupExports history.
// Admin-gated; called by the export action (which passes the token
// through) but safe even if called directly. CSV history is untouched.
export const recordSheetsBackupExport = mutation({
  args: {
    adminToken: v.string(),
    backupType: backupTypeValidator,
    rowCount: v.number(),
    sheetTitle: v.string(),
    spreadsheetIdMasked: v.optional(v.string()),
    status: v.union(v.literal("created"), v.literal("failed")),
    errorMessage: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const { session } = await requireAdminCapability(ctx, args.adminToken, "backup");
    const id = await ctx.db.insert("backupExports", {
      backupType: args.backupType,
      format: "csv", // value-format is CSV-equivalent; `target` marks the destination
      status: args.status,
      rowCount: args.rowCount,
      fileName: args.sheetTitle, // reuse for the history "File" column
      createdBy: session.label ?? "admin",
      createdAt: Date.now(),
      target: "google_sheets",
      sheetTitle: args.sheetTitle,
      spreadsheetIdMasked: args.spreadsheetIdMasked,
      errorMessage: args.errorMessage,
    });
    return { id };
  },
});
