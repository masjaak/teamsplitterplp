import { v } from "convex/values";
import { action, internalMutation, internalQuery, mutation, query } from "./_generated/server";
import {
  activateAdminHandler,
  disableAdminHandler,
  grantPermissionHandler,
  listAdminAccessHandler,
  listAdminInvitesHandler,
  revokeAdminInviteHandler,
  revokePermissionHandler,
} from "./authAccessHandlers";
import {
  deleteAdminHandler,
  listAdminsHandler,
  updateMyAdminProfileHandler,
} from "./authAccountHandlers";
import {
  assertSuperadminInternalHandler,
  changeMyAdminPasswordHandler,
  changeMyAdminPasswordInternalHandler,
  createAdminInviteHandler,
  createAdminInviteInternalHandler,
  getAdminByUsernameInternalHandler,
  getCurrentAdminForPasswordInternalHandler,
  loginAdminHandler,
  registerAdminWithInviteHandler,
  registerAdminWithInviteInternalHandler,
  touchAdminLoginInternalHandler,
} from "./authCredentialHandlers";
import {
  getCurrentAdminAccessHandler,
  getCurrentAdminHandler,
  insertAdminSessionHandler,
  listRecentPinAttemptsHandler,
  logPinAttemptHandler,
  revokeAdminSessionHandler,
} from "./authSessionHandlers";

// Keep every api.auth.* registration and validator in this compatibility facade.

export const _insertAdminSession = internalMutation({
  args: {
    token: v.string(),
    expiresAt: v.number(),
    label: v.optional(v.string()),
    adminId: v.optional(v.id("admins")),
  },
  handler: insertAdminSessionHandler,
});

export const revokeAdminSession = mutation({
  args: { token: v.string() },
  handler: revokeAdminSessionHandler,
});

export const _listRecentPinAttempts = internalQuery({
  args: { key: v.optional(v.string()) },
  handler: listRecentPinAttemptsHandler,
});

export const _logPinAttempt = internalMutation({
  args: { success: v.boolean(), key: v.optional(v.string()) },
  handler: logPinAttemptHandler,
});

export const createAdminInvite = action({
  args: {
    adminToken: v.string(),
    permissions: v.array(v.string()),
    expiresInDays: v.optional(v.number()),
  },
  handler: createAdminInviteHandler,
});

export const registerAdminWithInvite = action({
  args: {
    inviteCode: v.string(),
    username: v.string(),
    label: v.optional(v.string()),
    password: v.string(),
  },
  handler: registerAdminWithInviteHandler,
});

export const loginAdmin = action({
  args: { username: v.string(), password: v.string() },
  handler: loginAdminHandler,
});

export const updateMyAdminProfile = mutation({
  args: {
    adminToken: v.string(),
    username: v.string(),
    displayName: v.string(),
  },
  handler: updateMyAdminProfileHandler,
});

export const changeMyAdminPassword = action({
  args: {
    adminToken: v.string(),
    currentPassword: v.string(),
    newPassword: v.string(),
  },
  handler: changeMyAdminPasswordHandler,
});

export const _registerAdminWithInvite = internalMutation({
  args: {
    codeHash: v.string(),
    username: v.string(),
    label: v.string(),
    passwordHash: v.string(),
    salt: v.string(),
    iterations: v.number(),
  },
  handler: registerAdminWithInviteInternalHandler,
});

export const _getAdminByUsername = internalQuery({
  args: { username: v.string() },
  handler: getAdminByUsernameInternalHandler,
});

export const _getCurrentAdminForPassword = internalQuery({
  args: { adminToken: v.string() },
  handler: getCurrentAdminForPasswordInternalHandler,
});

export const _changeMyAdminPassword = internalMutation({
  args: {
    adminToken: v.string(),
    passwordHash: v.string(),
    salt: v.string(),
    iterations: v.number(),
  },
  handler: changeMyAdminPasswordInternalHandler,
});

export const _assertSuperadmin = internalQuery({
  args: { adminToken: v.string() },
  handler: assertSuperadminInternalHandler,
});

export const _createAdminInvite = internalMutation({
  args: {
    codeHash: v.string(),
    permissions: v.array(v.string()),
    createdByAdminId: v.id("admins"),
    createdAt: v.number(),
    expiresAt: v.number(),
  },
  handler: createAdminInviteInternalHandler,
});

export const _touchAdminLogin = internalMutation({
  args: { adminId: v.id("admins") },
  handler: touchAdminLoginInternalHandler,
});

export const getCurrentAdmin = query({
  args: { adminToken: v.string() },
  handler: getCurrentAdminHandler,
});

export const listAdmins = query({
  args: { adminToken: v.string() },
  handler: listAdminsHandler,
});

export const deleteAdmin = mutation({
  args: { adminToken: v.string(), id: v.id("admins") },
  handler: deleteAdminHandler,
});

export const getCurrentAdminAccess = query({
  args: { adminToken: v.string() },
  handler: getCurrentAdminAccessHandler,
});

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
  handler: listAdminAccessHandler,
});

export const listAdminInvites = query({
  args: { adminToken: v.string() },
  handler: listAdminInvitesHandler,
});

export const revokeAdminInvite = mutation({
  args: {
    adminToken: v.string(),
    inviteId: v.id("adminInvites"),
  },
  handler: revokeAdminInviteHandler,
});

export const activateAdmin = mutation({
  args: {
    adminToken: v.string(),
    accessId: v.id("adminAccess"),
  },
  handler: activateAdminHandler,
});

export const disableAdmin = mutation({
  args: {
    adminToken: v.string(),
    accessId: v.id("adminAccess"),
  },
  handler: disableAdminHandler,
});

export const grantPermission = mutation({
  args: {
    adminToken: v.string(),
    accessId: v.id("adminAccess"),
    capability: v.string(),
  },
  handler: grantPermissionHandler,
});

export const revokePermission = mutation({
  args: {
    adminToken: v.string(),
    accessId: v.id("adminAccess"),
    capability: v.string(),
  },
  handler: revokePermissionHandler,
});
