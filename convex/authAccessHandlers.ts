import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { requireAdmin, requireSuperadmin } from "./admin_auth";

export async function listAdminAccessHandler(
  ctx: QueryCtx,
  { adminToken }: { adminToken: string },
) {
  await requireSuperadmin(ctx, adminToken);
  const [admins, accessRows] = await Promise.all([
    ctx.db.query("admins").collect(),
    ctx.db.query("adminAccess").collect(),
  ]);
  const adminIds = new Set(admins.map((admin) => String(admin._id)));
  const accessByAdmin = new Map<string, (typeof accessRows)[number]>();
  for (const row of accessRows) {
    const key = String(row.adminId);
    if (!adminIds.has(key)) {
      throw new ConvexError("Data akses Admin menggantung.");
    }
    if (accessByAdmin.has(key)) {
      throw new ConvexError("Data akses Admin duplikat.");
    }
    accessByAdmin.set(key, row);
  }

  return admins
    .map((admin) => {
      const access = accessByAdmin.get(String(admin._id));
      const role = access?.role ?? null;
      const status = access?.status ?? "unconfigured";
      if (role !== null && role !== "superadmin" && role !== "admin") {
        throw new ConvexError("Role akses Admin tidak valid.");
      }
      if (
        status !== "pending" &&
        status !== "active" &&
        status !== "disabled" &&
        status !== "unconfigured"
      ) {
        throw new ConvexError("Status akses Admin tidak valid.");
      }
      const safeRole = role as "superadmin" | "admin" | null;
      const safeStatus = status as "pending" | "active" | "disabled" | "unconfigured";
      return {
        _id: admin._id,
        adminId: admin._id,
        accessId: access?._id ?? null,
        username: admin.username,
        label: admin.label,
        lastLoginAt: admin.lastLoginAt ?? null,
        role: safeRole,
        status: safeStatus,
        permissions: access?.permissions ?? [],
        createdAt: access?.createdAt ?? admin.createdAt ?? 0,
        updatedAt: access?.updatedAt ?? admin.createdAt ?? 0,
      };
    })
    .sort((a, b) => a.username.localeCompare(b.username));
}

export async function listAdminInvitesHandler(
  ctx: QueryCtx,
  { adminToken }: { adminToken: string },
) {
  await requireSuperadmin(ctx, adminToken);
  const now = Date.now();
  const rows = await ctx.db.query("adminInvites").collect();
  return rows
    .map((row) => ({
      _id: row._id,
      status: row.status === "active" && row.expiresAt <= now ? "expired" : row.status,
      permissions: row.permissions,
      createdAt: row.createdAt,
      expiresAt: row.expiresAt,
      usedAt: row.usedAt,
      revokedAt: row.revokedAt,
    }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function revokeAdminInviteHandler(
  ctx: MutationCtx,
  { adminToken, inviteId }: { adminToken: string; inviteId: Id<"adminInvites"> },
) {
  await requireAdmin(ctx, adminToken);
  const actor = await requireSuperadmin(ctx, adminToken);
  const invite = await ctx.db.get(inviteId);
  if (!invite) throw new ConvexError("Undangan tidak ditemukan.");
  if (invite.status !== "active") {
    throw new ConvexError("Undangan sudah tidak aktif.");
  }
  if (invite.expiresAt <= Date.now()) {
    await ctx.db.patch(inviteId, { status: "expired" });
    return { revoked: false, expired: true };
  }
  const now = Date.now();
  await ctx.db.patch(inviteId, {
    status: "revoked",
    revokedAt: now,
    revokedByAdminId: actor.adminId,
  });
  await ctx.db.insert("adminAuditLogs", {
    action: "admin_invite_revoked",
    actorAdminId: actor.adminId,
    inviteId,
    metadata: JSON.stringify({ permissions: invite.permissions }),
    createdAt: now,
  });
  return { revoked: true, expired: false };
}

export async function activateAdminHandler(
  ctx: MutationCtx,
  { adminToken, accessId }: { adminToken: string; accessId: Id<"adminAccess"> },
) {
  await requireAdmin(ctx, adminToken);
  const { requireSuperadmin } = await import("./admin_auth");
  const superadmin = await requireSuperadmin(ctx, adminToken);
  const access = await ctx.db.get(accessId);
  if (!access) throw new ConvexError("Admin access tidak ditemukan.");
  if (access.status === "active") return { activated: false };
  if (access.role === "superadmin" && access.status !== "pending") {
    throw new ConvexError("Tidak dapat mengubah status superadmin.");
  }
  await ctx.db.patch(accessId, {
    status: "active",
    approvedBy: superadmin.adminId,
    approvedAt: Date.now(),
    updatedAt: Date.now(),
  });
  await ctx.db.insert("adminAuditLogs", {
    action: "admin_activated",
    actorAdminId: superadmin.adminId,
    targetAdminId: access.adminId,
    metadata: JSON.stringify({ accessId: String(accessId) }),
    createdAt: Date.now(),
  });
  return { activated: true };
}

export async function disableAdminHandler(
  ctx: MutationCtx,
  { adminToken, accessId }: { adminToken: string; accessId: Id<"adminAccess"> },
) {
  await requireAdmin(ctx, adminToken);
  const { requireSuperadmin } = await import("./admin_auth");
  const superadmin = await requireSuperadmin(ctx, adminToken);
  const access = await ctx.db.get(accessId);
  if (!access) throw new ConvexError("Admin access tidak ditemukan.");
  if (access.status === "disabled") return { disabled: false };
  if (access._id === superadmin._id) {
    throw new ConvexError("Tidak dapat menonaktifkan akun superadmin sendiri.");
  }
  if (access.role === "superadmin") {
    const superadminCount = await ctx.db
      .query("adminAccess")
      .withIndex("by_status", (query) => query.eq("status", "active"))
      .collect();
    const activeSuperadmins = superadminCount.filter((row) => row.role === "superadmin");
    if (activeSuperadmins.length <= 1) {
      throw new ConvexError("Tidak dapat menonaktifkan superadmin terakhir.");
    }
  }
  await ctx.db.patch(accessId, {
    status: "disabled",
    disabledAt: Date.now(),
    updatedAt: Date.now(),
  });
  await ctx.db.insert("adminAuditLogs", {
    action: "admin_disabled",
    actorAdminId: superadmin.adminId,
    targetAdminId: access.adminId,
    metadata: JSON.stringify({ accessId: String(accessId) }),
    createdAt: Date.now(),
  });
  return { disabled: true };
}

export async function grantPermissionHandler(
  ctx: MutationCtx,
  {
    adminToken,
    accessId,
    capability,
  }: { adminToken: string; accessId: Id<"adminAccess">; capability: string },
) {
  await requireAdmin(ctx, adminToken);
  const { requireSuperadmin, ADMIN_CAPABILITIES } = await import("./admin_auth");
  const superadmin = await requireSuperadmin(ctx, adminToken);
  const access = await ctx.db.get(accessId);
  if (!access) throw new ConvexError("Admin access tidak ditemukan.");
  if (access.role === "superadmin") {
    throw new ConvexError("Superadmin sudah memiliki semua izin.");
  }
  if (capability === "admin_management" || !ADMIN_CAPABILITIES.some((item) => item.id === capability)) {
    throw new ConvexError("Capability tidak valid.");
  }
  if (access.permissions.includes(capability)) {
    return { granted: false };
  }
  await ctx.db.patch(accessId, {
    permissions: [...access.permissions, capability],
    updatedAt: Date.now(),
  });
  await ctx.db.insert("adminAuditLogs", {
    action: "admin_permission_granted",
    actorAdminId: superadmin.adminId,
    targetAdminId: access.adminId,
    metadata: JSON.stringify({ capability }),
    createdAt: Date.now(),
  });
  return { granted: true };
}

export async function revokePermissionHandler(
  ctx: MutationCtx,
  {
    adminToken,
    accessId,
    capability,
  }: { adminToken: string; accessId: Id<"adminAccess">; capability: string },
) {
  await requireAdmin(ctx, adminToken);
  const { requireSuperadmin } = await import("./admin_auth");
  const superadmin = await requireSuperadmin(ctx, adminToken);
  const access = await ctx.db.get(accessId);
  if (!access) throw new ConvexError("Admin access tidak ditemukan.");
  if (access.role === "superadmin") {
    throw new ConvexError("Tidak dapat mencabut izin superadmin.");
  }
  if (!access.permissions.includes(capability)) {
    return { revoked: false };
  }
  await ctx.db.patch(accessId, {
    permissions: access.permissions.filter((permission) => permission !== capability),
    updatedAt: Date.now(),
  });
  await ctx.db.insert("adminAuditLogs", {
    action: "admin_permission_revoked",
    actorAdminId: superadmin.adminId,
    targetAdminId: access.adminId,
    metadata: JSON.stringify({ capability }),
    createdAt: Date.now(),
  });
  return { revoked: true };
}
