// Shared test helpers for admin session + access setup.
//
// Every integration test that calls admin mutations now needs an
// adminAccess row because requireAdminCapability checks it. This helper
// ensures tests create both adminSessions and adminAccess in one call.

import type { GenericMutationCtx } from "convex/server";
import type { DataModel } from "./_generated/dataModel";

/**
 * Create a superadmin session + access row for tests.
 * Returns the adminToken to pass to admin mutations.
 */
export async function createTestSuperadmin(
  ctx: GenericMutationCtx<DataModel>,
  token: string,
  opts?: { label?: string; now?: number },
): Promise<string> {
  const now = opts?.now ?? Date.now();
  const adminId = await ctx.db.insert("admins", {
    username: token.replace(/[^a-zA-Z0-9]/g, "_").slice(0, 30),
    passwordHash: "test-hash",
    salt: "test-salt",
    iterations: 1,
    label: opts?.label ?? "Test Admin",
    createdAt: now,
  });
  await ctx.db.insert("adminSessions", {
    token,
    label: opts?.label ?? "Test Admin",
    expiresAt: now + 365 * 24 * 60 * 60 * 1000,
    adminId,
    createdAt: now,
  });
  await ctx.db.insert("adminAccess", {
    clerkUserId: "",
    adminId,
    role: "superadmin",
    status: "active",
    permissions: [],
    createdAt: now,
    updatedAt: now,
  });
  return token;
}

/**
 * Create a regular active admin session + access row for tests.
 */
export async function createTestAdmin(
  ctx: GenericMutationCtx<DataModel>,
  token: string,
  capabilities: string[],
  opts?: { label?: string; now?: number },
): Promise<string> {
  const now = opts?.now ?? Date.now();
  const adminId = await ctx.db.insert("admins", {
    username: token.replace(/[^a-zA-Z0-9]/g, "_").slice(0, 30),
    passwordHash: "test-hash",
    salt: "test-salt",
    iterations: 1,
    label: opts?.label ?? "Test Admin",
    createdAt: now,
  });
  await ctx.db.insert("adminSessions", {
    token,
    label: opts?.label ?? "Test Admin",
    expiresAt: now + 365 * 24 * 60 * 60 * 1000,
    adminId,
    createdAt: now,
  });
  await ctx.db.insert("adminAccess", {
    clerkUserId: "",
    adminId,
    role: "admin",
    status: "active",
    permissions: capabilities,
    createdAt: now,
    updatedAt: now,
  });
  return token;
}
