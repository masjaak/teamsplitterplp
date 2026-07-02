// Phase 11A — Backup Center (admin-only CSV snapshot exports).
//
// Every function calls requireAdmin. Export queries return SAFE shaped
// rows only: the shaping/whitelist lives in ../src/lib/backup-export
// (unit-tested) and is imported here — the same cross-import precedent
// as attendance.ts → attendance-state — so secrets (rawRow, push
// endpoint/p256dh/auth, audit before/after) can never leave Convex.
//
// CSV is generated + downloaded CLIENT-SIDE; no file bytes are stored.
// recordBackupExport writes a row to `backupExports` for history/audit.
// Convex stays the source of truth — read-only exports, no overwrite,
// no import-back, no Google Sheets.

import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./admin_auth";
import {
  shapeMemberDatabaseBackupRow,
  shapeSignedUserBackupRow,
  shapeProfileBackupRow,
  shapeRoomBackupRow,
  shapeParticipantBackupRow,
  shapeClaimBackupRow,
  shapeAuditLogBackupRow,
  summarizePushSubscriptions,
} from "../src/lib/backup-export";

// Bounded scan — staging data is small; this caps worst-case work and
// surfaces `capped: true` so the UI can warn if a dataset ever grows
// past the limit (a later phase can paginate/stream).
const MAX_BACKUP = 20000;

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

type ShapedRow = Record<string, unknown>;
type ExportResult = { rows: ShapedRow[]; total: number; capped: boolean };

function result(rows: ShapedRow[]): ExportResult {
  return { rows, total: rows.length, capped: rows.length >= MAX_BACKUP };
}

// ---------------------------------------------------------------------------
// Export queries (admin-only, read-only, safe-shaped)
// ---------------------------------------------------------------------------

export const exportMemberDatabaseBackup = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args): Promise<ExportResult> => {
    await requireAdmin(ctx, args.adminToken);
    const rows = await ctx.db.query("memberDatabaseRows").take(MAX_BACKUP);
    return result(rows.map(shapeMemberDatabaseBackupRow));
  },
});

export const exportSignedUsersBackup = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args): Promise<ExportResult> => {
    await requireAdmin(ctx, args.adminToken);
    const rows = await ctx.db.query("signedUsers").take(MAX_BACKUP);
    return result(rows.map(shapeSignedUserBackupRow));
  },
});

export const exportProfilesBackup = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args): Promise<ExportResult> => {
    await requireAdmin(ctx, args.adminToken);
    const rows = await ctx.db.query("profiles").take(MAX_BACKUP);
    return result(rows.map(shapeProfileBackupRow));
  },
});

export const exportRoomsBackup = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args): Promise<ExportResult> => {
    await requireAdmin(ctx, args.adminToken);
    const rooms = await ctx.db.query("rooms").take(MAX_BACKUP);
    const players = await ctx.db.query("players").take(MAX_BACKUP);

    // Aggregate participant + distinct registered-team counts per roomCode.
    const counts = new Map<string, { participantCount: number; teams: Set<string> }>();
    for (const p of players) {
      const code = (p.roomCode ?? "") as string;
      if (!code) continue;
      const entry = counts.get(code) ?? { participantCount: 0, teams: new Set<string>() };
      entry.participantCount += 1;
      const team = ((p.registeredTeamName ?? "") as string).trim();
      if (team) entry.teams.add(team.toLowerCase());
      counts.set(code, entry);
    }

    const shaped = rooms.map((room) => {
      const entry = counts.get((room.roomCode ?? "") as string);
      return shapeRoomBackupRow(room, {
        participantCount: entry?.participantCount ?? 0,
        teamCount: entry?.teams.size ?? 0,
      });
    });
    return result(shaped);
  },
});

export const exportParticipantsBackup = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args): Promise<ExportResult> => {
    await requireAdmin(ctx, args.adminToken);
    const rows = await ctx.db.query("players").take(MAX_BACKUP);
    return result(rows.map(shapeParticipantBackupRow));
  },
});

export const exportClaimsBackup = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args): Promise<ExportResult> => {
    await requireAdmin(ctx, args.adminToken);
    const rows = await ctx.db.query("memberClaims").take(MAX_BACKUP);
    return result(rows.map(shapeClaimBackupRow));
  },
});

export const exportAuditLogsBackup = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args): Promise<ExportResult> => {
    await requireAdmin(ctx, args.adminToken);
    const rows = await ctx.db
      .query("memberDatabaseAuditLogs")
      .withIndex("by_createdAt")
      .order("desc")
      .take(MAX_BACKUP);
    return result(rows.map(shapeAuditLogBackupRow));
  },
});

export const exportPushSummaryBackup = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args): Promise<ExportResult> => {
    await requireAdmin(ctx, args.adminToken);
    const subs = await ctx.db.query("pushSubscriptions").take(MAX_BACKUP);
    // summarizePushSubscriptions returns aggregate rows only — no endpoint/
    // p256dh/auth ever reach the client. Cast via unknown: PushSummaryRow is
    // a concrete interface (no index signature) being erased to a CSV row bag.
    return result(summarizePushSubscriptions(subs) as unknown as ShapedRow[]);
  },
});

// ---------------------------------------------------------------------------
// Counts for the export cards (single round-trip, admin-only)
// ---------------------------------------------------------------------------

export const getBackupCounts = query({
  args: { adminToken: v.string() },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const [members, signedUsers, profiles, rooms, players, claims, audits, subs] =
      await Promise.all([
        ctx.db.query("memberDatabaseRows").take(MAX_BACKUP),
        ctx.db.query("signedUsers").take(MAX_BACKUP),
        ctx.db.query("profiles").take(MAX_BACKUP),
        ctx.db.query("rooms").take(MAX_BACKUP),
        ctx.db.query("players").take(MAX_BACKUP),
        ctx.db.query("memberClaims").take(MAX_BACKUP),
        ctx.db.query("memberDatabaseAuditLogs").take(MAX_BACKUP),
        ctx.db.query("pushSubscriptions").take(MAX_BACKUP),
      ]);
    const distinctPushUsers = new Set(subs.map((s) => s.clerkUserId)).size;
    return {
      member_database: members.length,
      signed_users: signedUsers.length,
      profiles: profiles.length,
      rooms: rooms.length,
      participants: players.length,
      claims: claims.length,
      audit_logs: audits.length,
      push_summary: distinctPushUsers,
    };
  },
});

// ---------------------------------------------------------------------------
// Backup history (operational log)
// ---------------------------------------------------------------------------

export const recordBackupExport = mutation({
  args: {
    adminToken: v.string(),
    backupType: backupTypeValidator,
    rowCount: v.number(),
    fileName: v.string(),
    status: v.union(v.literal("created"), v.literal("failed")),
    filters: v.optional(v.string()),
    errorMessage: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    const id = await ctx.db.insert("backupExports", {
      backupType: args.backupType,
      format: "csv",
      status: args.status,
      rowCount: args.rowCount,
      fileName: args.fileName,
      createdBy: session.label ?? "admin",
      createdAt: Date.now(),
      filters: args.filters,
      errorMessage: args.errorMessage,
    });
    return { id };
  },
});

export const listBackupExports = query({
  args: { adminToken: v.string(), limit: v.optional(v.number()) },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);
    const limit = Math.min(Math.max(args.limit ?? 50, 1), 200);
    return await ctx.db.query("backupExports").withIndex("by_createdAt").order("desc").take(limit);
  },
});
