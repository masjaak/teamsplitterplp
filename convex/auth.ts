import { ConvexError, v } from "convex/values";
import { action, mutation, query, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { requireAdmin, requireSuperadmin, ADMIN_CAPABILITIES } from "./admin_auth";
import {
  evaluatePinAttemptRateLimit,
  PIN_RATE_LIMIT_WINDOW_MS,
} from "./pin_rate_limit";

// Convex action runtime exposes Web Crypto and process.env, but the
// `convex/tsconfig.json` doesn't pull in node/dom typings — declare
// the narrow surface we use here so typecheck stays happy without
// pulling in the entire DOM lib.
declare const crypto: {
  getRandomValues(buf: Uint8Array): Uint8Array;
  subtle: {
    importKey(
      format: string,
      keyData: Uint8Array,
      algorithm: { name: string },
      extractable: boolean,
      usages: string[],
    ): Promise<unknown>;
    deriveBits(
      algorithm: { name: string; salt: Uint8Array; iterations: number; hash: string },
      key: unknown,
      length: number,
    ): Promise<ArrayBuffer>;
  };
};
declare const process: { env: Record<string, string | undefined> };
declare class TextEncoder {
  encode(input: string): Uint8Array;
}

// ---------------------------------------------------------------------------
// Admin auth — public-facing actions for the /admin login gate.
// ---------------------------------------------------------------------------
//
// PIN-only login and public Admin registration are disabled. The only PIN
// trust boundary left is first-Superadmin bootstrap, which validates the
// server-only `process.env.SUPERADMIN_BOOTSTRAP_PIN`.
//
// `revokeAdminSession` is a regular mutation — callable when admin
// logs out OR when the client detects an expired token and wants to
// clean up.
//
// Defensive constants:
//   SESSION_TTL_MS = 12h. Long enough to cover a tournament night;
//                    short enough that a leaked token expires fast.
//   TOKEN_BYTES    = 32 (256 bits). Crypto-strong, opaque, easy to
//                    transmit as a hex string.
// ---------------------------------------------------------------------------

const SESSION_TTL_MS = 12 * 60 * 60 * 1000; // 12h
const TOKEN_BYTES = 32;

/**
 * Constant-time string comparison. Standard library on Edge runtimes
 * (Convex actions run in V8 isolates) doesn't ship `timingSafeEqual`,
 * so we implement it manually. Both inputs MUST be strings of the
 * same length to be considered equal.
 */
function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

/**
 * Generate a cryptographically random hex token. `crypto.getRandomValues`
 * is available in Convex action runtimes (Web Crypto).
 */
function randomToken(byteLen: number): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Kept as a compatibility endpoint for stale clients. It never authenticates
 * and does not read any server secret.
 */
export const verifyAdminPin = action({
  args: {
    pin: v.string(),
    label: v.optional(v.string()),
  },
  handler: async (_ctx, _args): Promise<{
    token: string;
    expiresAt: number;
  }> => {
    // PIN-only login is permanently disabled. Admin sessions come from the
    // username/password action below.
    throw new ConvexError(
      "Login PIN dinonaktifkan. Pakai username + password di /admin.",
    );
  },
});

/**
 * Internal mutation — called by the username/password login action.
 * Underscore prefix is convention for "don't call from frontend".
 * Convex doesn't enforce that, but we're consistent.
 */
export const _insertAdminSession = internalMutation({
  args: {
    token: v.string(),
    expiresAt: v.number(),
    label: v.optional(v.string()),
    adminId: v.optional(v.id("admins")),
  },
  handler: async (ctx, { token, expiresAt, label, adminId }) => {
    const now = Date.now();
    await ctx.db.insert("adminSessions", {
      token,
      expiresAt,
      createdAt: now,
      lastUsedAt: now,
      label,
      adminId,
    });
    return null;
  },
});

/**
 * Logout. Idempotent: missing or already-expired sessions are no-ops.
 */
export const revokeAdminSession = mutation({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const row = await ctx.db
      .query("adminSessions")
      .withIndex("by_token", (q) => q.eq("token", token))
      .unique();
    if (row) await ctx.db.delete(row._id);
    return null;
  },
});

/**
 * Internal — query recent PIN attempts for the rate limiter. Bounded
 * by the rate-limit window plus a safety margin (just take the last
 * 100 entries — far more than the limiter ever needs).
 */
export const _listRecentPinAttempts = internalQuery({
  args: { key: v.optional(v.string()) },
  handler: async (ctx, { key }) => {
    const cutoff = Date.now() - PIN_RATE_LIMIT_WINDOW_MS - 5_000;
    const rows = await ctx.db
      .query("pinAttempts")
      .withIndex("by_attemptedAt", (q) => q.gt("attemptedAt", cutoff))
      .order("desc")
      .take(200);
    // Per-account scoping: when a key (normalized username) is given,
    // only that account's attempts count toward its limit — so flooding
    // one username can't lock everyone else out.
    const scoped = key === undefined ? rows : rows.filter((r) => r.key === key);
    return scoped.map((r) => ({ success: r.success, attemptedAt: r.attemptedAt }));
  },
});

/**
 * Internal — log a single username/password attempt.
 */
export const _logPinAttempt = internalMutation({
  args: { success: v.boolean(), key: v.optional(v.string()) },
  handler: async (ctx, { success, key }) => {
    await ctx.db.insert("pinAttempts", {
      success,
      attemptedAt: Date.now(),
      key,
    });
    return null;
  },
});


// ---------------------------------------------------------------------------
// Admin ACCOUNTS — username + self-chosen password (PBKDF2-SHA256).
//
// Superadmin provisioning mints accounts. Login verifies the password and
// mints the same `adminSessions` token, so every downstream
// `requireAdmin` keeps working unchanged.
// ---------------------------------------------------------------------------

const PBKDF2_ITERATIONS = 600_000; // OWASP 2023 min for PBKDF2-HMAC-SHA256

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function pbkdf2Hex(password: string, saltHex: string, iterations: number): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: hexToBytes(saltHex), iterations, hash: "SHA-256" },
    key,
    256,
  );
  return bytesToHex(new Uint8Array(bits));
}

function normUsername(u: string): string {
  return u.trim().toLowerCase();
}

/**
 * Provision a new Admin account. Only an active Superadmin may call this;
 * there is no public registration or PIN/setup-key branch.
 */
export const createAdmin = action({
  args: {
    adminToken: v.string(),
    username: v.string(),
    password: v.string(),
    label: v.optional(v.string()),
    permissions: v.optional(v.array(v.string())),
  },
  handler: async (
    ctx,
    { adminToken, username, password, label, permissions: requestedPermissions },
  ): Promise<{ username: string }> => {
    const superadmin = (await ctx.runQuery(internal.auth._assertSuperadmin, {
      adminToken,
    })) as { adminId: Id<"admins"> };
    const u = normUsername(username);
    if (u.length < 3) throw new ConvexError("Username minimal 3 karakter.");
    if (password.length < 8) throw new ConvexError("Password minimal 8 karakter.");
    const permissions = [...new Set(requestedPermissions ?? [])];
    const invalidCapability = permissions.find(
      (permission) => !ADMIN_CAPABILITIES.some((capability) => capability.id === permission),
    );
    if (invalidCapability) throw new ConvexError("Capability tidak valid.");

    const existing = (await ctx.runQuery(internal.auth._getAdminByUsername, {
      username: u,
    })) as { _id: unknown } | null;
    if (existing) throw new ConvexError("Username sudah dipakai.");

    const salt = randomToken(16);
    const passwordHash = await pbkdf2Hex(password, salt, PBKDF2_ITERATIONS);
    const adminId = await ctx.runMutation(internal.auth._insertAdmin, {
      username: u,
      passwordHash,
      salt,
      iterations: PBKDF2_ITERATIONS,
      label: (label ?? "").trim() || u,
    }) as Id<"admins">;
    const now = Date.now();
    await ctx.runMutation(internal.auth._insertAdminAccess, {
      adminId,
      role: "admin",
      status: "active",
      permissions,
      createdBy: String(superadmin.adminId),
      approvedBy: String(superadmin.adminId),
      approvedAt: now,
    });
    return { username: u };
  },
});

/**
 * Log in with username + password. Rate-limited via the shared pinAttempts
 * bucket. On success mints an adminSessions token for the shared Admin flow.
 */
export const loginAdmin = action({
  args: { username: v.string(), password: v.string() },
  handler: async (
    ctx,
    { username, password },
  ): Promise<{ token: string; expiresAt: number; label: string }> => {
    const u = normUsername(username);
    const recent = (await ctx.runQuery(internal.auth._listRecentPinAttempts, {
      key: u,
    })) as Array<{
      success: boolean;
      attemptedAt: number;
    }>;
    const decision = evaluatePinAttemptRateLimit(recent, Date.now());
    if (!decision.allowed) {
      const minutes = Math.max(1, Math.ceil(decision.retryAfterMs / 60_000));
      throw new ConvexError(
        `Terlalu banyak percobaan login. Coba lagi dalam ~${minutes} menit.`,
      );
    }

    const admin = (await ctx.runQuery(internal.auth._getAdminByUsername, {
      username: u,
    })) as
      | { _id: Id<"admins">; passwordHash: string; salt: string; iterations: number; label: string }
      | null;

    // Always run a hash (dummy when no such user) to avoid user-enumeration
    // via response timing.
    const candidate = await pbkdf2Hex(
      password,
      admin ? admin.salt : "00000000000000000000000000000000",
      admin ? admin.iterations : PBKDF2_ITERATIONS,
    );
    const ok = admin ? constantTimeEqual(candidate, admin.passwordHash) : false;
    await ctx.runMutation(internal.auth._logPinAttempt, { success: ok, key: u });
    if (!ok || !admin) throw new ConvexError("Username atau password salah.");

    const token = randomToken(TOKEN_BYTES);
    const expiresAt = Date.now() + SESSION_TTL_MS;
    await ctx.runMutation(internal.auth._insertAdminSession, {
      token,
      expiresAt,
      label: admin.label,
      adminId: admin._id,
    });
    await ctx.runMutation(internal.auth._touchAdminLogin, { adminId: admin._id });
    return { token, expiresAt, label: admin.label };
  },
});

export const _getAdminByUsername = internalQuery({
  args: { username: v.string() },
  handler: async (ctx, { username }) => {
    return await ctx.db
      .query("admins")
      .withIndex("by_username", (q) => q.eq("username", username))
      .unique();
  },
});

export const _assertSuperadmin = internalQuery({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    const access = await requireSuperadmin(ctx, adminToken);
    return { adminId: access.adminId };
  },
});

export const _insertAdmin = internalMutation({
  args: {
    username: v.string(),
    passwordHash: v.string(),
    salt: v.string(),
    iterations: v.number(),
    label: v.string(),
  },
  handler: async (ctx, args) => {
    return await ctx.db.insert("admins", { ...args, createdAt: Date.now() });
  },
});

export const _insertAdminAccess = internalMutation({
  args: {
    adminId: v.id("admins"),
    role: v.string(),
    status: v.string(),
    permissions: v.optional(v.array(v.string())),
    createdBy: v.optional(v.string()),
    approvedBy: v.optional(v.string()),
    approvedAt: v.optional(v.number()),
  },
  handler: async (
    ctx,
    { adminId, role, status, permissions, createdBy, approvedBy, approvedAt },
  ) => {
    const now = Date.now();
    return await ctx.db.insert("adminAccess", {
      clerkUserId: "",
      adminId,
      role,
      status,
      permissions: permissions ?? [],
      createdAt: now,
      updatedAt: now,
      createdBy,
      approvedBy,
      approvedAt,
    });
  },
});

export const _touchAdminLogin = internalMutation({
  args: { adminId: v.id("admins") },
  handler: async (ctx, { adminId }) => {
    await ctx.db.patch(adminId, { lastLoginAt: Date.now() });
    return null;
  },
});


/**
 * Resolve the admin account associated with the current session token.
 * Returns null when:
 *   - the token is missing/invalid/expired
 *   - the session has no linked Admin identity
 *   - the linked admin row was since deleted
 *
 * The dashboard subscribes via useQuery so a rename in /admin/admins
 * flows through to the "Admin aktif" chip without a re-login.
 */
export const getCurrentAdmin = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    if (!adminToken || adminToken.length < 16) return null;
    const session = await ctx.db
      .query("adminSessions")
      .withIndex("by_token", (q) => q.eq("token", adminToken))
      .unique();
    if (!session) return null;
    if (session.expiresAt <= Date.now()) return null;
    if (!session.adminId) return null;
    const admin = await ctx.db.get(session.adminId);
    if (!admin) return null;
    return {
      _id: admin._id,
      username: admin.username,
      label: admin.label,
    };
  },
});

/** List admin accounts (no hashes). Requires a valid admin session. */
export const listAdmins = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    const { requireSuperadmin } = await import("./admin_auth");
    await requireSuperadmin(ctx, adminToken);
    const rows = await ctx.db.query("admins").collect();
    return rows
      .map((r) => ({
        _id: r._id,
        username: r.username,
        label: r.label,
        createdAt: r.createdAt,
        lastLoginAt: r.lastLoginAt,
      }))
      .sort((a, b) => a.username.localeCompare(b.username));
  },
});

/** Remove an admin account. Requires admin_management capability. */
export const deleteAdmin = mutation({
  args: { adminToken: v.string(), id: v.id("admins") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdmin(ctx, adminToken);
    const { requireSuperadmin } = await import("./admin_auth");
    await requireSuperadmin(ctx, adminToken);
    await ctx.db.delete(id);
    return null;
  },
});

// ---------------------------------------------------------------------------
// RBAC — Admin Access Management
//
// These mutations manage the adminAccess table. Only superadmins can
// activate/disable admins and grant/revoke permissions.
// ---------------------------------------------------------------------------

/**
 * One-time superadmin bootstrap. Safe to rerun for the current active
 * superadmin, but never replaces an existing superadmin.
 */
export const bootstrapSuperadmin = mutation({
  args: {
    adminToken: v.string(),
    bootstrapPin: v.string(),
  },
  handler: async (ctx, { adminToken, bootstrapPin }) => {
    const session = await requireAdmin(ctx, adminToken);
    if (!session.adminId) {
      throw new ConvexError("Session tidak valid.");
    }

    const existing = await ctx.db
      .query("adminAccess")
      .withIndex("by_adminId", (q) => q.eq("adminId", session.adminId!))
      .unique();
    // ponytail: linear scan is intentional; add a by_role index if the admin registry grows.
    const allAccess = await ctx.db.query("adminAccess").collect();
    const hasSuperadmin = allAccess.some((row) => row.role === "superadmin");

    if (existing?.role === "superadmin" && existing.status === "active") {
      return { bootstrapped: false, alreadySuperadmin: true };
    }
    if (hasSuperadmin) {
      throw new ConvexError("Superadmin pertama sudah diaktifkan.");
    }
    if (existing?.status === "disabled") {
      throw new ConvexError("Akun admin dinonaktifkan.");
    }
    const expected = process.env.SUPERADMIN_BOOTSTRAP_PIN;
    if (!expected || expected.length === 0) {
      throw new ConvexError("PIN bootstrap Superadmin belum dikonfigurasi di server.");
    }
    if (!constantTimeEqual(bootstrapPin, expected)) {
      throw new ConvexError("PIN bootstrap Superadmin salah.");
    }
    const now = Date.now();
    const actor = String(session.adminId);
    if (existing) {
      await ctx.db.patch(existing._id, {
        role: "superadmin",
        status: "active",
        approvedBy: actor,
        approvedAt: now,
        updatedAt: now,
      });
    } else {
      await ctx.db.insert("adminAccess", {
        clerkUserId: "",
        adminId: session.adminId!,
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
    return { bootstrapped: true, alreadySuperadmin: false };
  },
});

/**
 * Get the current admin's access record. Used by the frontend to
 * determine navigation and capabilities.
 */
export const getCurrentAdminAccess = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    const session = await requireAdmin(ctx, adminToken);
    if (!session.adminId) return null;
    const access = await ctx.db
      .query("adminAccess")
      .withIndex("by_adminId", (q) => q.eq("adminId", session.adminId!))
      .unique();
    // ponytail: linear scan is intentional; add a by_role index if the admin registry grows.
    const allAccess = await ctx.db.query("adminAccess").collect();
    const hasSuperadmin = allAccess.some((row) => row.role === "superadmin");
    const bootstrapAvailable =
      !hasSuperadmin && (!access || (access.role === "admin" && access.status !== "disabled"));
    if (!access) {
      return {
        role: null,
        status: null,
        permissions: [],
        bootstrapAvailable,
        hasSuperadmin,
      };
    }
    return {
      role: access.role,
      status: access.status,
      permissions: access.permissions,
      bootstrapAvailable,
      hasSuperadmin,
    };
  },
});

/**
 * List all admin access records. Requires superadmin.
 */
export const listAdminAccess = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    const { requireSuperadmin } = await import("./admin_auth");
    await requireSuperadmin(ctx, adminToken);
    const rows = await ctx.db.query("adminAccess").collect();
    const results = [];
    for (const row of rows) {
      const admin = await ctx.db.get(row.adminId);
      results.push({
        _id: row._id,
        adminId: row.adminId,
        username: admin?.username ?? "unknown",
        label: admin?.label ?? "unknown",
        role: row.role,
        status: row.status,
        permissions: row.permissions,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      });
    }
    return results;
  },
});

/**
 * Activate a pending admin. Requires superadmin.
 */
export const activateAdmin = mutation({
  args: {
    adminToken: v.string(),
    accessId: v.id("adminAccess"),
  },
  handler: async (ctx, { adminToken, accessId }) => {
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
    return { activated: true };
  },
});

/**
 * Disable an admin. Requires superadmin. Cannot disable the last superadmin.
 */
export const disableAdmin = mutation({
  args: {
    adminToken: v.string(),
    accessId: v.id("adminAccess"),
  },
  handler: async (ctx, { adminToken, accessId }) => {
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
        .withIndex("by_status", (q) => q.eq("status", "active"))
        .collect();
      const activeSuperadmins = superadminCount.filter((r) => r.role === "superadmin");
      if (activeSuperadmins.length <= 1) {
        throw new ConvexError("Tidak dapat menonaktifkan superadmin terakhir.");
      }
    }
    await ctx.db.patch(accessId, {
      status: "disabled",
      disabledAt: Date.now(),
      updatedAt: Date.now(),
    });
    return { disabled: true };
  },
});

/**
 * Grant a permission to an admin. Requires superadmin.
 */
export const grantPermission = mutation({
  args: {
    adminToken: v.string(),
    accessId: v.id("adminAccess"),
    capability: v.string(),
  },
  handler: async (ctx, { adminToken, accessId, capability }) => {
    await requireAdmin(ctx, adminToken);
    const { requireSuperadmin, ADMIN_CAPABILITIES } = await import("./admin_auth");
    await requireSuperadmin(ctx, adminToken);
    const access = await ctx.db.get(accessId);
    if (!access) throw new ConvexError("Admin access tidak ditemukan.");
    if (access.role === "superadmin") {
      throw new ConvexError("Superadmin sudah memiliki semua izin.");
    }
    if (!ADMIN_CAPABILITIES.some((c) => c.id === capability)) {
      throw new ConvexError("Capability tidak valid.");
    }
    if (access.permissions.includes(capability)) {
      return { granted: false };
    }
    await ctx.db.patch(accessId, {
      permissions: [...access.permissions, capability],
      updatedAt: Date.now(),
    });
    return { granted: true };
  },
});

/**
 * Revoke a permission from an admin. Requires superadmin.
 */
export const revokePermission = mutation({
  args: {
    adminToken: v.string(),
    accessId: v.id("adminAccess"),
    capability: v.string(),
  },
  handler: async (ctx, { adminToken, accessId, capability }) => {
    await requireAdmin(ctx, adminToken);
    const { requireSuperadmin } = await import("./admin_auth");
    await requireSuperadmin(ctx, adminToken);
    const access = await ctx.db.get(accessId);
    if (!access) throw new ConvexError("Admin access tidak ditemukan.");
    if (access.role === "superadmin") {
      throw new ConvexError("Tidak dapat mencabut izin superadmin.");
    }
    if (!access.permissions.includes(capability)) {
      return { revoked: false };
    }
    await ctx.db.patch(accessId, {
      permissions: access.permissions.filter((p) => p !== capability),
      updatedAt: Date.now(),
    });
    return { revoked: true };
  },
});
