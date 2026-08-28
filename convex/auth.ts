import { ConvexError, v } from "convex/values";
import { action, mutation, query, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import {
  ADMIN_AUTHORIZATION_ERROR,
  isAdminSessionValid,
  requireAdmin,
  requireSuperadmin,
  ADMIN_CAPABILITIES,
} from "./admin_auth";
import { evaluatePinAttemptRateLimit, PIN_RATE_LIMIT_WINDOW_MS } from "./pin_rate_limit";

// Convex action runtime exposes Web Crypto and process.env, but the
// `convex/tsconfig.json` doesn't pull in node/dom typings — declare
// the narrow surface we use here so typecheck stays happy without
// pulling in the entire DOM lib.
declare const crypto: {
  getRandomValues(buf: Uint8Array): Uint8Array;
  subtle: {
    digest(algorithm: string, data: Uint8Array): Promise<ArrayBuffer>;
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
declare class TextEncoder {
  encode(input: string): Uint8Array;
}

// ---------------------------------------------------------------------------
// Admin auth — public-facing actions for the /admin login gate.
// ---------------------------------------------------------------------------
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
const INVITE_TTL_DAYS = [1, 3, 7] as const;
const INVITE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const INVITE_CODE_GROUP_LENGTH = 4;
const INVITE_CODE_GROUPS = 4;
const GENERIC_INVITE_ERROR = "PIN undangan tidak valid atau sudah tidak berlaku.";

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

function normalizeInviteCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, "");
}

async function hashInviteCode(code: string): Promise<string> {
  return bytesToHex(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalizeInviteCode(code))),
    ),
  );
}

function generateInviteCode(): string {
  const bytes = new Uint8Array(INVITE_CODE_GROUP_LENGTH * INVITE_CODE_GROUPS);
  crypto.getRandomValues(bytes);
  const chars = Array.from(
    bytes,
    (byte) => INVITE_CODE_ALPHABET[byte % INVITE_CODE_ALPHABET.length],
  );
  const groups = [];
  for (let i = 0; i < chars.length; i += INVITE_CODE_GROUP_LENGTH) {
    groups.push(chars.slice(i, i + INVITE_CODE_GROUP_LENGTH).join(""));
  }
  return `PLP-${groups.join("-")}`;
}

function normalizePermissions(requested: string[]): string[] {
  const permissions = [...new Set(requested)];
  if (
    permissions.some(
      (permission) =>
        permission === "admin_management" ||
        !ADMIN_CAPABILITIES.some((capability) => capability.id === permission),
    )
  ) {
    throw new ConvexError("Capability tidak valid.");
  }
  return permissions;
}

function inviteTtlDays(value: number | undefined): number {
  const days = value ?? 7;
  if (!INVITE_TTL_DAYS.includes(days as (typeof INVITE_TTL_DAYS)[number])) {
    throw new ConvexError("Masa berlaku PIN undangan tidak valid.");
  }
  return days;
}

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

/** Create a one-time Admin registration invite. Superadmin-only. */
export const createAdminInvite = action({
  args: {
    adminToken: v.string(),
    permissions: v.array(v.string()),
    expiresInDays: v.optional(v.number()),
  },
  handler: async (
    ctx,
    { adminToken, permissions: requestedPermissions, expiresInDays },
  ): Promise<{ code: string; expiresAt: number; permissions: string[] }> => {
    const superadmin = (await ctx.runQuery(internal.auth._assertSuperadmin, {
      adminToken,
    })) as { adminId: Id<"admins"> };
    const permissions = normalizePermissions(requestedPermissions);
    const days = inviteTtlDays(expiresInDays);
    const code = generateInviteCode();
    const codeHash = await hashInviteCode(code);
    const now = Date.now();
    const expiresAt = now + days * 24 * 60 * 60 * 1000;
    await ctx.runMutation(internal.auth._createAdminInvite, {
      codeHash,
      permissions,
      createdByAdminId: superadmin.adminId,
      createdAt: now,
      expiresAt,
    });
    return { code, expiresAt, permissions };
  },
});

/** Register exactly one Admin from a Superadmin-issued invite. */
export const registerAdminWithInvite = action({
  args: {
    inviteCode: v.string(),
    username: v.string(),
    label: v.optional(v.string()),
    password: v.string(),
  },
  handler: async (
    ctx,
    { inviteCode, username, label, password },
  ): Promise<{ username: string }> => {
    const normalizedUsername = normUsername(username);
    if (normalizedUsername.length < 3) {
      throw new ConvexError("Username minimal 3 karakter.");
    }
    if (password.length < 8) {
      throw new ConvexError("Password minimal 8 karakter.");
    }
    if (!normalizeInviteCode(inviteCode)) {
      throw new ConvexError(GENERIC_INVITE_ERROR);
    }

    const salt = randomToken(16);
    const passwordHash = await pbkdf2Hex(password, salt, PBKDF2_ITERATIONS);
    const result = (await ctx.runMutation(internal.auth._registerAdminWithInvite, {
      codeHash: await hashInviteCode(inviteCode),
      username: normalizedUsername,
      label: (label ?? "").trim() || normalizedUsername,
      passwordHash,
      salt,
      iterations: PBKDF2_ITERATIONS,
    })) as { kind: "created" | "invalid_invite" | "username_taken"; username?: string };
    if (result.kind === "username_taken") {
      throw new ConvexError("Username sudah dipakai.");
    }
    if (result.kind === "invalid_invite") {
      throw new ConvexError(GENERIC_INVITE_ERROR);
    }
    return { username: result.username ?? normalizedUsername };
  },
});

/** Log in with username + password and mint the existing Admin session. */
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
      throw new ConvexError(`Terlalu banyak percobaan login. Coba lagi dalam ~${minutes} menit.`);
    }

    const admin = (await ctx.runQuery(internal.auth._getAdminByUsername, {
      username: u,
    })) as {
      _id: Id<"admins">;
      passwordHash: string;
      salt: string;
      iterations: number;
      label: string;
    } | null;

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

/** Update the current Admin's own profile without changing session identity. */
export const updateMyAdminProfile = mutation({
  args: {
    adminToken: v.string(),
    username: v.string(),
    displayName: v.string(),
  },
  handler: async (ctx, { adminToken, username: requestedUsername, displayName }) => {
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
      .withIndex("by_username", (q) => q.eq("username", username))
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
  },
});

/** Change the current Admin's password after verifying the existing password. */
export const changeMyAdminPassword = action({
  args: {
    adminToken: v.string(),
    currentPassword: v.string(),
    newPassword: v.string(),
  },
  handler: async (
    ctx,
    { adminToken, currentPassword, newPassword },
  ): Promise<{ changed: boolean; invalidatedOtherSessions: boolean }> => {
    if (newPassword.length < 8) {
      throw new ConvexError("Password minimal 8 karakter.");
    }
    const admin = (await ctx.runQuery(internal.auth._getCurrentAdminForPassword, {
      adminToken,
    })) as {
      passwordHash: string;
      salt: string;
      iterations: number;
    };
    const currentHash = await pbkdf2Hex(currentPassword, admin.salt, admin.iterations);
    if (!constantTimeEqual(currentHash, admin.passwordHash)) {
      throw new ConvexError("Password saat ini salah.");
    }

    const salt = randomToken(16);
    const passwordHash = await pbkdf2Hex(newPassword, salt, PBKDF2_ITERATIONS);
    await ctx.runMutation(internal.auth._changeMyAdminPassword, {
      adminToken,
      passwordHash,
      salt,
      iterations: PBKDF2_ITERATIONS,
    });
    return { changed: true, invalidatedOtherSessions: true };
  },
});

/**
 * Internal invite/account transaction. The invite is only marked used in
 * the same Convex mutation that inserts the Admin and access row.
 */
export const _registerAdminWithInvite = internalMutation({
  args: {
    codeHash: v.string(),
    username: v.string(),
    label: v.string(),
    passwordHash: v.string(),
    salt: v.string(),
    iterations: v.number(),
  },
  handler: async (ctx, args) => {
    const invites = await ctx.db
      .query("adminInvites")
      .withIndex("by_codeHash", (q) => q.eq("codeHash", args.codeHash))
      .collect();
    if (invites.length !== 1) return { kind: "invalid_invite" as const };
    const invite = invites[0];
    const now = Date.now();
    if (invite.status === "active" && invite.expiresAt <= now) {
      await ctx.db.patch(invite._id, { status: "expired" });
      return { kind: "invalid_invite" as const };
    }
    if (invite.status !== "active") return { kind: "invalid_invite" as const };

    const existing = await ctx.db
      .query("admins")
      .withIndex("by_username", (q) => q.eq("username", args.username))
      .collect();
    if (existing.length > 0) return { kind: "username_taken" as const };

    const adminId = await ctx.db.insert("admins", {
      username: args.username,
      passwordHash: args.passwordHash,
      salt: args.salt,
      iterations: args.iterations,
      label: args.label,
      createdAt: now,
    });
    await ctx.db.insert("adminAccess", {
      clerkUserId: "",
      adminId,
      role: "admin",
      status: "active",
      permissions: invite.permissions,
      createdBy: String(invite.createdByAdminId),
      approvedBy: String(invite.createdByAdminId),
      approvedAt: now,
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.patch(invite._id, {
      status: "used",
      usedAt: now,
      usedByAdminId: adminId,
    });
    await ctx.db.insert("adminAuditLogs", {
      action: "admin_registered_via_invite",
      actorAdminId: invite.createdByAdminId,
      targetAdminId: adminId,
      inviteId: invite._id,
      metadata: JSON.stringify({ permissions: invite.permissions }),
      createdAt: now,
    });
    return { kind: "created" as const, username: args.username };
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

export const _getCurrentAdminForPassword = internalQuery({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    const session = await requireAdmin(ctx, adminToken);
    if (!session.adminId) throw new ConvexError(ADMIN_AUTHORIZATION_ERROR);
    const admin = await ctx.db.get(session.adminId);
    if (!admin) throw new ConvexError(ADMIN_AUTHORIZATION_ERROR);
    return {
      passwordHash: admin.passwordHash,
      salt: admin.salt,
      iterations: admin.iterations,
    };
  },
});

export const _changeMyAdminPassword = internalMutation({
  args: {
    adminToken: v.string(),
    passwordHash: v.string(),
    salt: v.string(),
    iterations: v.number(),
  },
  handler: async (ctx, { adminToken, passwordHash, salt, iterations }) => {
    const session = await requireAdmin(ctx, adminToken);
    if (!session.adminId) throw new ConvexError(ADMIN_AUTHORIZATION_ERROR);
    const admin = await ctx.db.get(session.adminId);
    if (!admin) throw new ConvexError(ADMIN_AUTHORIZATION_ERROR);

    await ctx.db.patch(session.adminId, { passwordHash, salt, iterations });
    const sessions = await ctx.db.query("adminSessions").collect();
    for (const row of sessions) {
      if (row.adminId === session.adminId && row._id !== session._id) {
        await ctx.db.delete(row._id);
      }
    }
    await ctx.db.insert("adminAuditLogs", {
      action: "admin_password_changed",
      actorAdminId: session.adminId,
      metadata: JSON.stringify({ sessionPolicy: "other_sessions_invalidated" }),
      createdAt: Date.now(),
    });
    return null;
  },
});

export const _assertSuperadmin = internalQuery({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    const access = await requireSuperadmin(ctx, adminToken);
    return { adminId: access.adminId };
  },
});

export const _createAdminInvite = internalMutation({
  args: {
    codeHash: v.string(),
    permissions: v.array(v.string()),
    createdByAdminId: v.id("admins"),
    createdAt: v.number(),
    expiresAt: v.number(),
  },
  handler: async (ctx, args) => {
    const inviteId = await ctx.db.insert("adminInvites", {
      codeHash: args.codeHash,
      status: "active",
      permissions: args.permissions,
      createdByAdminId: args.createdByAdminId,
      createdAt: args.createdAt,
      expiresAt: args.expiresAt,
    });
    await ctx.db.insert("adminAuditLogs", {
      action: "admin_invite_created",
      actorAdminId: args.createdByAdminId,
      inviteId,
      metadata: JSON.stringify({ permissions: args.permissions, expiresAt: args.expiresAt }),
      createdAt: args.createdAt,
    });
    return inviteId;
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
    const accessRows = await ctx.db
      .query("adminAccess")
      .withIndex("by_adminId", (q) => q.eq("adminId", session.adminId!))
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

/** Remove an admin account without allowing self-delete or last-Superadmin loss. */
export const deleteAdmin = mutation({
  args: { adminToken: v.string(), id: v.id("admins") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdmin(ctx, adminToken);
    const actor = await requireSuperadmin(ctx, adminToken);
    if (id === actor.adminId) {
      throw new ConvexError("Tidak dapat menghapus akun superadmin sendiri.");
    }
    const target = await ctx.db.get(id);
    if (!target) throw new ConvexError("Akun admin tidak ditemukan.");
    const targetAccess = await ctx.db
      .query("adminAccess")
      .withIndex("by_adminId", (q) => q.eq("adminId", id))
      .collect();
    const activeSuperadmins = (
      await ctx.db
        .query("adminAccess")
        .withIndex("by_status", (q) => q.eq("status", "active"))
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
  },
});

// ---------------------------------------------------------------------------
// RBAC — Admin Access Management
//
// These mutations manage the adminAccess table. Only superadmins can
// activate/disable admins and grant/revoke permissions.
// ---------------------------------------------------------------------------

/**
 * Get the current admin's access record. Used by the frontend to
 * determine navigation and capabilities.
 */
export const getCurrentAdminAccess = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    if (!adminToken || adminToken.length < 16) return null;
    const session = await ctx.db
      .query("adminSessions")
      .withIndex("by_token", (q) => q.eq("token", adminToken))
      .unique();
    if (!isAdminSessionValid({ session, nowMs: Date.now() }).valid || !session?.adminId) {
      return null;
    }
    const accessRows = await ctx.db
      .query("adminAccess")
      .withIndex("by_adminId", (q) => q.eq("adminId", session.adminId!))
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
  },
});

/**
 * Canonical Admin-management projection. Requires superadmin and includes
 * legacy Admin accounts that do not have an adminAccess row yet.
 */
export const listAdminAccess = query({
  args: { adminToken: v.string() },
  returns: v.array(
    v.object({
      _id: v.id("admins"),
      adminId: v.id("admins"),
      accessId: v.union(v.id("adminAccess"), v.null()),
      username: v.string(),
      label: v.string(),
      lastLoginAt: v.union(v.number(), v.null()),
      role: v.union(v.literal("superadmin"), v.literal("admin"), v.null()),
      status: v.union(
        v.literal("pending"),
        v.literal("active"),
        v.literal("disabled"),
        v.literal("unconfigured"),
      ),
      permissions: v.array(v.string()),
      createdAt: v.number(),
      updatedAt: v.number(),
    }),
  ),
  handler: async (ctx, { adminToken }) => {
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
  },
});

/** List invite lifecycle metadata without ever returning the raw code. */
export const listAdminInvites = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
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
  },
});

/** Revoke an active invite; used/revoked/expired invites are terminal. */
export const revokeAdminInvite = mutation({
  args: {
    adminToken: v.string(),
    inviteId: v.id("adminInvites"),
  },
  handler: async (ctx, { adminToken, inviteId }) => {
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
    await ctx.db.insert("adminAuditLogs", {
      action: "admin_activated",
      actorAdminId: superadmin.adminId,
      targetAdminId: access.adminId,
      metadata: JSON.stringify({ accessId: String(accessId) }),
      createdAt: Date.now(),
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
    await ctx.db.insert("adminAuditLogs", {
      action: "admin_disabled",
      actorAdminId: superadmin.adminId,
      targetAdminId: access.adminId,
      metadata: JSON.stringify({ accessId: String(accessId) }),
      createdAt: Date.now(),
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
    const superadmin = await requireSuperadmin(ctx, adminToken);
    const access = await ctx.db.get(accessId);
    if (!access) throw new ConvexError("Admin access tidak ditemukan.");
    if (access.role === "superadmin") {
      throw new ConvexError("Superadmin sudah memiliki semua izin.");
    }
    if (capability === "admin_management" || !ADMIN_CAPABILITIES.some((c) => c.id === capability)) {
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
      permissions: access.permissions.filter((p) => p !== capability),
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
  },
});
