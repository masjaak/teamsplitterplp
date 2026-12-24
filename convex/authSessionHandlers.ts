import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { isAdminSessionValid } from "./admin_auth";
import { evaluatePinAttemptRateLimit, PIN_RATE_LIMIT_WINDOW_MS } from "./pin_rate_limit";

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

/**
 * Counts the attempt as failed before the password is checked, in the same transaction that reads
 * the limit, so parallel guesses cannot all pass on the same count. Reads this account only:
 * failures for other usernames must never push its own out of view.
 */
export async function reserveLoginAttemptHandler(
  ctx: MutationCtx,
  { key }: { key: string },
): Promise<
  { allowed: true; attemptId: Id<"pinAttempts"> } | { allowed: false; retryAfterMs: number }
> {
  const now = Date.now();
  const recent = await ctx.db
    .query("pinAttempts")
    .withIndex("by_key_attemptedAt", (query) =>
      query.eq("key", key).gt("attemptedAt", now - PIN_RATE_LIMIT_WINDOW_MS),
    )
    .collect();
  const decision = evaluatePinAttemptRateLimit(recent, now);
  if (!decision.allowed) return decision;
  const attemptId = await ctx.db.insert("pinAttempts", { success: false, attemptedAt: now, key });
  return { allowed: true, attemptId };
}

export async function confirmLoginAttemptHandler(
  ctx: MutationCtx,
  { attemptId }: { attemptId: Id<"pinAttempts"> },
) {
  await ctx.db.patch(attemptId, { success: true });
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
