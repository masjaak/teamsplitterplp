import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import {
  ADMIN_AUTHORIZATION_ERROR,
  requireAdmin,
  requireSuperadmin,
} from "./admin_auth";
import { normUsername } from "./authCrypto";

export async function updateMyAdminProfileHandler(
  ctx: MutationCtx,
  {
    adminToken,
    username: requestedUsername,
    displayName,
  }: { adminToken: string; username: string; displayName: string },
) {
  const session = await requireAdmin(ctx, adminToken);
  const adminId = session.adminId;
  if (!adminId) throw new ConvexError(ADMIN_AUTHORIZATION_ERROR);

  const username = normUsername(requestedUsername);
  const label = displayName.trim();
  if (username.length < 3) throw new ConvexError("Username minimal 3 karakter.");
  if (label.length < 1) throw new ConvexError("Nama tampilan wajib diisi.");
  if (label.length > 80) throw new ConvexError("Nama tampilan maksimal 80 karakter.");

  const existing = await ctx.db
    .query("admins")
    .withIndex("by_username", (query) => query.eq("username", username))
    .collect();
  if (existing.some((row) => row._id !== adminId)) {
    throw new ConvexError("Username sudah dipakai.");
  }

  const admin = await ctx.db.get(adminId);
  if (!admin) throw new ConvexError(ADMIN_AUTHORIZATION_ERROR);
  const now = Date.now();
  await ctx.db.patch(adminId, { username, label });
  await ctx.db.patch(session._id, { label });
  await ctx.db.insert("adminAuditLogs", {
    action: "admin_profile_updated",
    actorAdminId: adminId,
    metadata: JSON.stringify({
      usernameChanged: admin.username !== username,
      displayNameChanged: admin.label !== label,
    }),
    createdAt: now,
  });
  return { updated: true, username, displayName: label };
}

export async function listAdminsHandler(ctx: QueryCtx, { adminToken }: { adminToken: string }) {
  const { requireSuperadmin } = await import("./admin_auth");
  await requireSuperadmin(ctx, adminToken);
  const rows = await ctx.db.query("admins").collect();
  return rows
    .map((row) => ({
      _id: row._id,
      username: row.username,
      label: row.label,
      createdAt: row.createdAt,
      lastLoginAt: row.lastLoginAt,
    }))
    .sort((a, b) => a.username.localeCompare(b.username));
}

export async function deleteAdminHandler(
  ctx: MutationCtx,
  { adminToken, id }: { adminToken: string; id: Id<"admins"> },
) {
  await requireAdmin(ctx, adminToken);
  const actor = await requireSuperadmin(ctx, adminToken);
  if (id === actor.adminId) {
    throw new ConvexError("Tidak dapat menghapus akun superadmin sendiri.");
  }
  const target = await ctx.db.get(id);
  if (!target) throw new ConvexError("Akun admin tidak ditemukan.");
  const targetAccess = await ctx.db
    .query("adminAccess")
    .withIndex("by_adminId", (query) => query.eq("adminId", id))
    .collect();
  const activeSuperadmins = (
    await ctx.db
      .query("adminAccess")
      .withIndex("by_status", (query) => query.eq("status", "active"))
      .collect()
  ).filter((row) => row.role === "superadmin");
  if (targetAccess.some((row) => row.role === "superadmin") && activeSuperadmins.length <= 1) {
    throw new ConvexError("Tidak dapat menghapus superadmin terakhir.");
  }
  const now = Date.now();
  await ctx.db.insert("adminAuditLogs", {
    action: "admin_deleted",
    actorAdminId: actor.adminId,
    targetAdminId: id,
    metadata: JSON.stringify({ username: target.username }),
    createdAt: now,
  });
  for (const access of targetAccess) await ctx.db.delete(access._id);
  const sessions = await ctx.db.query("adminSessions").collect();
  for (const session of sessions) {
    if (session.adminId === id) await ctx.db.delete(session._id);
  }
  await ctx.db.delete(id);
  return { deleted: true };
}
