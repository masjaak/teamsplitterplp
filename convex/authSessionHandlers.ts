import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { isAdminSessionValid } from "./admin_auth";
import { PIN_RATE_LIMIT_WINDOW_MS } from "./pin_rate_limit";

export async function insertAdminSessionHandler(
  ctx: MutationCtx,
  args: { token: string; expiresAt: number; label?: string; adminId?: Id<"admins"> },
) {
  const now = Date.now();
  await ctx.db.insert("adminSessions", {
    token: args.token,
    expiresAt: args.expiresAt,
    createdAt: now,
    lastUsedAt: now,
    label: args.label,
    adminId: args.adminId,
  });
  return null;
}

export async function revokeAdminSessionHandler(ctx: MutationCtx, { token }: { token: string }) {
  const row = await ctx.db
    .query("adminSessions")
    .withIndex("by_token", (query) => query.eq("token", token))
    .unique();
  if (row) await ctx.db.delete(row._id);
  return null;
}

export async function listRecentPinAttemptsHandler(
  ctx: QueryCtx,
  { key }: { key?: string },
) {
  const cutoff = Date.now() - PIN_RATE_LIMIT_WINDOW_MS - 5_000;
  const rows = await ctx.db
    .query("pinAttempts")
    .withIndex("by_attemptedAt", (query) => query.gt("attemptedAt", cutoff))
    .order("desc")
    .take(200);
  // Preserve the existing per-account scope and global 200-row cap.
  const scoped = key === undefined ? rows : rows.filter((row) => row.key === key);
  return scoped.map((row) => ({ success: row.success, attemptedAt: row.attemptedAt }));
}

export async function logPinAttemptHandler(
  ctx: MutationCtx,
  { success, key }: { success: boolean; key?: string },
) {
  await ctx.db.insert("pinAttempts", {
    success,
    attemptedAt: Date.now(),
    key,
  });
  return null;
}

export async function getCurrentAdminHandler(ctx: QueryCtx, { adminToken }: { adminToken: string }) {
  if (!adminToken || adminToken.length < 16) return null;
  const session = await ctx.db
    .query("adminSessions")
    .withIndex("by_token", (query) => query.eq("token", adminToken))
    .unique();
  if (!session) return null;
  if (session.expiresAt <= Date.now()) return null;
  if (!session.adminId) return null;
  const admin = await ctx.db.get(session.adminId);
  if (!admin) return null;
  const accessRows = await ctx.db
    .query("adminAccess")
    .withIndex("by_adminId", (query) => query.eq("adminId", session.adminId!))
    .collect();
  if (
    accessRows.length !== 1 ||
    accessRows[0].status !== "active" ||
    (accessRows[0].role !== "admin" && accessRows[0].role !== "superadmin")
  ) {
    return null;
  }
  return {
    _id: admin._id,
    username: admin.username,
    label: admin.label,
  };
}

export async function getCurrentAdminAccessHandler(
  ctx: QueryCtx,
  { adminToken }: { adminToken: string },
) {
  if (!adminToken || adminToken.length < 16) return null;
  const session = await ctx.db
    .query("adminSessions")
    .withIndex("by_token", (query) => query.eq("token", adminToken))
    .unique();
  if (!isAdminSessionValid({ session, nowMs: Date.now() }).valid || !session?.adminId) {
    return null;
  }
  const accessRows = await ctx.db
    .query("adminAccess")
    .withIndex("by_adminId", (query) => query.eq("adminId", session.adminId!))
    .collect();
  if (
    accessRows.length !== 1 ||
    accessRows[0].status !== "active" ||
    (accessRows[0].role !== "admin" && accessRows[0].role !== "superadmin")
  ) {
    return null;
  }
  const access = accessRows[0];
  return {
    role: access.role,
    status: access.status,
    permissions: access.permissions,
  };
}
