import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";

declare const process: { env: Record<string, string | undefined> };

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}

/** Temporary, exact-target production migration. Remove after owner promotion. */
export const promoteMasjakToSuperadmin = mutation({
  args: {
    adminId: v.id("admins"),
    migrationSecret: v.string(),
  },
  handler: async (ctx, { adminId, migrationSecret }) => {
    const expectedSecret = process.env.ADMIN_OWNER_MIGRATION_SECRET;
    if (!expectedSecret || !constantTimeEqual(migrationSecret, expectedSecret)) {
      throw new ConvexError("Migrasi owner tidak diizinkan.");
    }

    const candidates = (await ctx.db.query("admins").collect()).filter(
      (admin) => admin.username.trim().toLowerCase() === "masjak",
    );
    if (candidates.length !== 1) {
      throw new ConvexError("Target owner tidak unik.");
    }
    if (candidates[0]._id !== adminId) {
      throw new ConvexError("Target owner tidak cocok.");
    }

    const accessRows = await ctx.db
      .query("adminAccess")
      .withIndex("by_adminId", (q) => q.eq("adminId", adminId))
      .collect();
    if (accessRows.length > 1) {
      throw new ConvexError("Access owner tidak unik.");
    }
    const now = Date.now();
    const actor = String(adminId);
    if (accessRows.length === 1) {
      const access = accessRows[0];
      if (access.role === "superadmin" && access.status === "active") {
        return { promoted: false, alreadySuperadmin: true };
      }
      await ctx.db.patch(access._id, {
        role: "superadmin",
        status: "active",
        approvedBy: actor,
        approvedAt: now,
        updatedAt: now,
        disabledAt: undefined,
      });
    } else {
      await ctx.db.insert("adminAccess", {
        clerkUserId: "",
        adminId,
        role: "superadmin",
        status: "active",
        permissions: [],
        createdAt: now,
        updatedAt: now,
        createdBy: actor,
        approvedBy: actor,
        approvedAt: now,
      });
    }
    await ctx.db.insert("adminAuditLogs", {
      action: "owner_superadmin_promoted",
      actorAdminId: adminId,
      targetAdminId: adminId,
      metadata: JSON.stringify({ method: "one_time_owner_migration" }),
      createdAt: now,
    });
    return { promoted: true, alreadySuperadmin: false };
  },
});
