import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import type { ActionCtx, MutationCtx, QueryCtx } from "./_generated/server";
import {
  ADMIN_AUTHORIZATION_ERROR,
  requireAdmin,
  requireSuperadmin,
} from "./admin_auth";
import {
  constantTimeEqual,
  GENERIC_INVITE_ERROR,
  generateInviteCode,
  hashInviteCode,
  inviteTtlDays,
  normUsername,
  normalizeInviteCode,
  normalizePermissions,
  PBKDF2_ITERATIONS,
  pbkdf2Hex,
  randomToken,
  SESSION_TTL_MS,
  TOKEN_BYTES,
} from "./authCrypto";
import { evaluatePinAttemptRateLimit } from "./pin_rate_limit";

export async function createAdminInviteHandler(
  ctx: ActionCtx,
  {
    adminToken,
    permissions: requestedPermissions,
    expiresInDays,
  }: { adminToken: string; permissions: string[]; expiresInDays?: number },
): Promise<{ code: string; expiresAt: number; permissions: string[] }> {
  const superadmin = await ctx.runQuery(internal.auth._assertSuperadmin, { adminToken });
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
}

export async function registerAdminWithInviteHandler(
  ctx: ActionCtx,
  {
    inviteCode,
    username,
    label,
    password,
  }: { inviteCode: string; username: string; label?: string; password: string },
): Promise<{ username: string }> {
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
  const result = await ctx.runMutation(internal.auth._registerAdminWithInvite, {
    codeHash: await hashInviteCode(inviteCode),
    username: normalizedUsername,
    label: (label ?? "").trim() || normalizedUsername,
    passwordHash,
    salt,
    iterations: PBKDF2_ITERATIONS,
  });
  if (result.kind === "username_taken") {
    throw new ConvexError("Username sudah dipakai.");
  }
  if (result.kind === "invalid_invite") {
    throw new ConvexError(GENERIC_INVITE_ERROR);
  }
  return { username: result.username ?? normalizedUsername };
}

export async function loginAdminHandler(
  ctx: ActionCtx,
  { username, password }: { username: string; password: string },
): Promise<{ token: string; expiresAt: number; label: string }> {
  const usernameKey = normUsername(username);
  const recent = await ctx.runQuery(internal.auth._listRecentPinAttempts, { key: usernameKey });
  const decision = evaluatePinAttemptRateLimit(recent, Date.now());
  if (!decision.allowed) {
    const minutes = Math.max(1, Math.ceil(decision.retryAfterMs / 60_000));
    throw new ConvexError(`Terlalu banyak percobaan login. Coba lagi dalam ~${minutes} menit.`);
  }

  const admin = await ctx.runQuery(internal.auth._getAdminByUsername, { username: usernameKey });
  const candidate = await pbkdf2Hex(
    password,
    admin ? admin.salt : "00000000000000000000000000000000",
    admin ? admin.iterations : PBKDF2_ITERATIONS,
  );
  const ok = admin ? constantTimeEqual(candidate, admin.passwordHash) : false;
  await ctx.runMutation(internal.auth._logPinAttempt, { success: ok, key: usernameKey });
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
}

export async function changeMyAdminPasswordHandler(
  ctx: ActionCtx,
  {
    adminToken,
    currentPassword,
    newPassword,
  }: { adminToken: string; currentPassword: string; newPassword: string },
): Promise<{ changed: boolean; invalidatedOtherSessions: boolean }> {
  if (newPassword.length < 8) {
    throw new ConvexError("Password minimal 8 karakter.");
  }
  const admin = await ctx.runQuery(internal.auth._getCurrentAdminForPassword, { adminToken });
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
}

export async function registerAdminWithInviteInternalHandler(
  ctx: MutationCtx,
  args: {
    codeHash: string;
    username: string;
    label: string;
    passwordHash: string;
    salt: string;
    iterations: number;
  },
) {
  const invites = await ctx.db
    .query("adminInvites")
    .withIndex("by_codeHash", (query) => query.eq("codeHash", args.codeHash))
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
    .withIndex("by_username", (query) => query.eq("username", args.username))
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
}

export async function getAdminByUsernameInternalHandler(
  ctx: QueryCtx,
  { username }: { username: string },
) {
  return await ctx.db
    .query("admins")
    .withIndex("by_username", (query) => query.eq("username", username))
    .unique();
}

export async function getCurrentAdminForPasswordInternalHandler(
  ctx: QueryCtx,
  { adminToken }: { adminToken: string },
) {
  const session = await requireAdmin(ctx, adminToken);
  if (!session.adminId) throw new ConvexError(ADMIN_AUTHORIZATION_ERROR);
  const admin = await ctx.db.get(session.adminId);
  if (!admin) throw new ConvexError(ADMIN_AUTHORIZATION_ERROR);
  return {
    passwordHash: admin.passwordHash,
    salt: admin.salt,
    iterations: admin.iterations,
  };
}

export async function changeMyAdminPasswordInternalHandler(
  ctx: MutationCtx,
  {
    adminToken,
    passwordHash,
    salt,
    iterations,
  }: { adminToken: string; passwordHash: string; salt: string; iterations: number },
) {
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
}

export async function assertSuperadminInternalHandler(
  ctx: QueryCtx,
  { adminToken }: { adminToken: string },
) {
  const access = await requireSuperadmin(ctx, adminToken);
  return { adminId: access.adminId };
}

export async function createAdminInviteInternalHandler(
  ctx: MutationCtx,
  args: {
    codeHash: string;
    permissions: string[];
    createdByAdminId: Id<"admins">;
    createdAt: number;
    expiresAt: number;
  },
) {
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
}

export async function touchAdminLoginInternalHandler(
  ctx: MutationCtx,
  { adminId }: { adminId: Id<"admins"> },
) {
  await ctx.db.patch(adminId, { lastLoginAt: Date.now() });
  return null;
}
