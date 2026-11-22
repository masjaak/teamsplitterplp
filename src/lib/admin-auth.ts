// Frontend wrapper around the Convex admin auth flow.
//
// The /admin login gate calls `loginAdminWithPassword`, which:
//   1. Calls the username/password Convex action.
//   2. The server returns `{ token, expiresAt }` after password verification.
//   3. We persist `{ token, expiresAt }` to sessionStorage under
//      ADMIN_SESSION_KEY so subsequent admin mutations can pull the
//      token via `getAdminToken()` and pass it as `adminToken` arg.
//
// Why sessionStorage and not localStorage:
//   - tab-scoped — closing the browser logs admin out, matches the
//     existing UX where session ended on close.
//   - reduces XSS blast radius (still vulnerable to in-page XSS, but
//     a stale token can't survive a tab close).
//
// Why the legacy `pakLoginAdminUnlocked` flag is cleared:
//   - old clients may leave this unlock marker in sessionStorage. It is
//     never trusted for authentication and is removed during login/logout.

import { getConvexClient, getConvexHttpClient } from "./convex";
import { anyApi } from "convex/server";
import type { AdminAccessSnapshot } from "./admin-access-state";
import { extractErrorMessage } from "./errors";
import { setAdminLabel } from "./admin-session";
import {
  isSupabaseDevMemberDatabaseEnabled,
  isSupabaseDevPortalStatusEnabled,
  isSupabaseDevProfileUpdatesEnabled,
  isSupabaseDevAnalyticsEnabled,
  isSupabaseDevPublicReviewsEnabled,
  getSupabaseDevRoomsEnvFromVite,
  type SupabaseDevRoomsEnv,
} from "./plp-supabase-dev-config";
import { callSupabaseDevPortalAdmin } from "./plp-supabase-admin";

// Browser-only file. The convex deploy pipeline pulls this in
// transitively when tsc walks the import graph from a backend file
// that uses one of our shared validators — Convex's tsconfig doesn't
// ship DOM types, so reference the narrow surface we use here
// without bringing in the full DOM lib.
declare const window:
  | (typeof globalThis & {
      sessionStorage: {
        getItem(key: string): string | null;
        setItem(key: string, value: string): void;
        removeItem(key: string): void;
      };
    })
  | undefined;

const ADMIN_SESSION_KEY = "plp-admin-session-v1";
const LEGACY_KEY = "pakLoginAdminUnlocked";

export type AdminSession = {
  token: string;
  expiresAt: number;
  supabaseToken?: string;
  supabaseExpiresAt?: number;
};

export function getSupabaseDevAdminEnvFromVite(): SupabaseDevRoomsEnv {
  return getSupabaseDevRoomsEnvFromVite();
}

function hasSupabaseAdminBackend(env: SupabaseDevRoomsEnv): boolean {
  return (
    isSupabaseDevPortalStatusEnabled(env) ||
    isSupabaseDevMemberDatabaseEnabled(env) ||
    isSupabaseDevProfileUpdatesEnabled(env) ||
    isSupabaseDevAnalyticsEnabled(env) ||
    isSupabaseDevPublicReviewsEnabled(env)
  );
}

function clearLegacyKey(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(LEGACY_KEY);
  } catch {
    // No-op.
  }
}

function readSession(): AdminSession | null {
  if (typeof window === "undefined") return null;
  let raw: string | null;
  try {
    raw = window.sessionStorage.getItem(ADMIN_SESSION_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<AdminSession>;
    if (
      typeof parsed.token === "string" &&
      parsed.token.length >= 16 &&
      typeof parsed.expiresAt === "number" &&
      Number.isFinite(parsed.expiresAt)
    ) {
      return {
        token: parsed.token,
        expiresAt: parsed.expiresAt,
        ...(typeof parsed.supabaseToken === "string"
          ? { supabaseToken: parsed.supabaseToken }
          : {}),
        ...(typeof parsed.supabaseExpiresAt === "number" &&
        Number.isFinite(parsed.supabaseExpiresAt)
          ? { supabaseExpiresAt: parsed.supabaseExpiresAt }
          : {}),
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeSession(session: AdminSession): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(ADMIN_SESSION_KEY, JSON.stringify(session));
  } catch {
    // No-op (Safari Private Mode etc.).
  }
}

function clearSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(ADMIN_SESSION_KEY);
  } catch {
    // No-op.
  }
}

/** Create a one-time Superadmin-issued Admin invitation. */
export async function createAdminInvite(
  permissions: string[],
  expiresInDays = 7,
): Promise<{ code: string; expiresAt: number; permissions: string[] }> {
  const client = getConvexClient();
  const token = getAdminToken();
  if (!client || !token) throw new Error("Sesi admin tidak valid.");
  return (await client.action(anyApi.auth.createAdminInvite, {
    adminToken: token,
    permissions,
    expiresInDays,
  })) as { code: string; expiresAt: number; permissions: string[] };
}

/** Register an Admin using a one-time invitation code. */
export async function registerAdminWithInvite(
  inviteCode: string,
  username: string,
  label: string,
  password: string,
): Promise<{ username: string }> {
  const client = getConvexClient();
  if (!client) throw new Error("Convex client unavailable.");
  return (await client.action(anyApi.auth.registerAdminWithInvite, {
    inviteCode,
    username,
    label,
    password,
  })) as { username: string };
}

/** Log in with username + password and persist the Admin session. */
export async function loginAdminWithPassword(
  username: string,
  password: string,
): Promise<{ token: string; expiresAt: number; label: string }> {
  const client = getConvexClient();
  const env = getSupabaseDevAdminEnvFromVite();
  const supabaseAdminEnabled = hasSupabaseAdminBackend(env);
  if (!client && !hasSupabaseAdminBackend(env)) throw new Error("Admin backend unavailable.");
  const supabaseSession = supabaseAdminEnabled
    ? await callSupabaseDevPortalAdmin<{ token: string; expiresAt: number; label?: string }>(
        env,
        "loginAdmin",
        { username, password },
      )
    : null;
  if (
    supabaseAdminEnabled &&
    (!supabaseSession ||
      typeof supabaseSession.token !== "string" ||
      !/^[a-f0-9]{64}$/.test(supabaseSession.token) ||
      !Number.isFinite(supabaseSession.expiresAt) ||
      supabaseSession.expiresAt <= Date.now())
  ) {
    if (typeof supabaseSession?.token === "string") {
      try {
        await callSupabaseDevPortalAdmin(env, "revokeAdminSession", {
          token: supabaseSession.token,
        });
      } catch {
        // Clean up any malformed session returned by the DEV admin endpoint.
      }
    }
    throw new Error("Supabase DEV admin returned an invalid session.");
  }
  if (!client && supabaseSession) {
    const session = {
      token: supabaseSession.token,
      expiresAt: supabaseSession.expiresAt,
      supabaseToken: supabaseSession.token,
      supabaseExpiresAt: supabaseSession.expiresAt,
    };
    writeSession(session);
    if (supabaseSession.label) setAdminLabel(supabaseSession.label);
    clearLegacyKey();
    if (typeof window !== "undefined") window.dispatchEvent(new Event(ADMIN_ACCESS_CHANGED_EVENT));
    return {
      token: supabaseSession.token,
      expiresAt: supabaseSession.expiresAt,
      label: supabaseSession.label ?? "Admin",
    };
  }
  if (!client) throw new Error("Admin backend unavailable.");
  let res: { token: string; expiresAt: number; label: string };
  try {
    res = (await client.action(anyApi.auth.loginAdmin, {
      username,
      password,
    })) as { token: string; expiresAt: number; label: string };
  } catch (error) {
    if (
      (isSupabaseDevMemberDatabaseEnabled(env) ||
        isSupabaseDevProfileUpdatesEnabled(env) ||
        isSupabaseDevAnalyticsEnabled(env) ||
        isSupabaseDevPublicReviewsEnabled(env)) &&
      supabaseSession
    ) {
      const session = {
        token: supabaseSession.token,
        expiresAt: supabaseSession.expiresAt,
        supabaseToken: supabaseSession.token,
        supabaseExpiresAt: supabaseSession.expiresAt,
      };
      writeSession(session);
      if (supabaseSession.label) setAdminLabel(supabaseSession.label);
      clearLegacyKey();
      if (typeof window !== "undefined")
        window.dispatchEvent(new Event(ADMIN_ACCESS_CHANGED_EVENT));
      return {
        token: supabaseSession.token,
        expiresAt: supabaseSession.expiresAt,
        label: supabaseSession.label ?? "Admin",
      };
    }
    if (supabaseSession?.token) {
      try {
        await callSupabaseDevPortalAdmin(env, "revokeAdminSession", {
          token: supabaseSession.token,
        });
      } catch {
        // Revoke the first session if the Convex login fails.
      }
    }
    throw error;
  }
  writeSession({
    token: res.token,
    expiresAt: res.expiresAt,
    ...(supabaseSession
      ? {
          supabaseToken: supabaseSession.token,
          supabaseExpiresAt: supabaseSession.expiresAt,
        }
      : {}),
  });
  // Sync local "Admin aktif" label with the admin record's label so
  // audit-log stamps + the dashboard chip both reflect the actual
  // logged-in admin (not whatever the previous session left in
  // localStorage). Admin can still rename via the input control —
  // next login resyncs again.
  if (res.label) setAdminLabel(res.label);
  clearLegacyKey();
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(ADMIN_ACCESS_CHANGED_EVENT));
  }
  return res;
}

/** List admin accounts (for an admin-management UI). */
export async function listAdmins(): Promise<
  Array<{ _id: string; username: string; label: string; createdAt: number; lastLoginAt?: number }>
> {
  const client = getConvexClient();
  const token = getAdminToken();
  if (!client || !token) return [];
  return (await client.query(anyApi.auth.listAdmins, { adminToken: token })) as Array<{
    _id: string;
    username: string;
    label: string;
    createdAt: number;
    lastLoginAt?: number;
  }>;
}

/** Remove an admin account. */
export async function removeAdmin(id: string): Promise<void> {
  const client = getConvexClient();
  const token = getAdminToken();
  if (!client || !token) throw new Error("Sesi admin tidak valid.");
  await client.mutation(anyApi.auth.deleteAdmin, { adminToken: token, id });
}

// ---------------------------------------------------------------------------
// RBAC — Admin Access Management
// ---------------------------------------------------------------------------

export type AdminAccess = {
  _id: string;
  adminId: string;
  accessId: string | null;
  username: string;
  label: string;
  role: "superadmin" | "admin" | null;
  status: "pending" | "active" | "disabled" | "unconfigured";
  permissions: string[];
  lastLoginAt: number | null;
  createdAt: number;
  updatedAt: number;
};

export type AdminInvite = {
  _id: string;
  status: string;
  permissions: string[];
  createdAt: number;
  expiresAt: number;
  usedAt?: number;
  revokedAt?: number;
};

export const ADMIN_ACCESS_CHANGED_EVENT = "plp:admin-access-changed";

/** Get the current admin's access record. */
export async function getCurrentAdminAccess(): Promise<AdminAccessSnapshot | null> {
  const env = getSupabaseDevAdminEnvFromVite();
  if (hasSupabaseAdminBackend(env)) {
    const supabaseToken = getSupabaseAdminToken();
    if (!supabaseToken) return null;
    return await callSupabaseDevPortalAdmin<AdminAccessSnapshot>(env, "getCurrentAdminAccess", {
      adminToken: supabaseToken,
    });
  }
  const client = getConvexClient();
  const token = getAdminToken();
  if (!client || !token) return null;
  return (await client.query(anyApi.auth.getCurrentAdminAccess, {
    adminToken: token,
  })) as AdminAccessSnapshot | null;
}

export type CurrentAdmin = { _id: string; username: string; label: string };

export async function getCurrentAdmin(): Promise<CurrentAdmin | null> {
  const env = getSupabaseDevAdminEnvFromVite();
  if (hasSupabaseAdminBackend(env)) {
    const supabaseToken = getSupabaseAdminToken();
    if (!supabaseToken) return null;
    return await callSupabaseDevPortalAdmin<CurrentAdmin>(env, "getCurrentAdmin", {
      adminToken: supabaseToken,
    });
  }
  const client = getConvexClient();
  const token = getAdminToken();
  if (!client || !token) return null;
  return (await client.query(anyApi.auth.getCurrentAdmin, {
    adminToken: token,
  })) as CurrentAdmin | null;
}

export async function updateMyAdminProfile(
  username: string,
  displayName: string,
): Promise<{ updated: boolean; username: string; displayName: string }> {
  const client = getConvexClient();
  const token = getAdminToken();
  if (!client || !token) throw new Error("Sesi admin tidak valid.");
  return (await client.mutation(anyApi.auth.updateMyAdminProfile, {
    adminToken: token,
    username,
    displayName,
  })) as { updated: boolean; username: string; displayName: string };
}

export async function changeMyAdminPassword(
  currentPassword: string,
  newPassword: string,
): Promise<{ changed: boolean; invalidatedOtherSessions: boolean }> {
  const client = getConvexClient();
  const token = getAdminToken();
  if (!client || !token) throw new Error("Sesi admin tidak valid.");
  return (await client.action(anyApi.auth.changeMyAdminPassword, {
    adminToken: token,
    currentPassword,
    newPassword,
  })) as { changed: boolean; invalidatedOtherSessions: boolean };
}

/** List invite lifecycle metadata; the raw code is never returned. */
export async function listAdminInvites(): Promise<AdminInvite[]> {
  const client = getConvexClient();
  const token = getAdminToken();
  if (!client || !token) return [];
  return (await client.query(anyApi.auth.listAdminInvites, { adminToken: token })) as AdminInvite[];
}

/** Revoke an active Admin invitation. */
export async function revokeAdminInvite(
  inviteId: string,
): Promise<{ revoked: boolean; expired: boolean }> {
  const client = getConvexClient();
  const token = getAdminToken();
  if (!client || !token) throw new Error("Sesi admin tidak valid.");
  return (await client.mutation(anyApi.auth.revokeAdminInvite, {
    adminToken: token,
    inviteId,
  })) as { revoked: boolean; expired: boolean };
}

/** List all admin access records (superadmin only). */
export async function listAdminAccess(): Promise<AdminAccess[]> {
  const client = getConvexClient();
  const token = getAdminToken();
  if (!client || !token) return [];
  return (await client.query(anyApi.auth.listAdminAccess, { adminToken: token })) as AdminAccess[];
}

/** Activate a pending admin (superadmin only). */
export async function activateAdmin(accessId: string): Promise<{ activated: boolean }> {
  const client = getConvexClient();
  const token = getAdminToken();
  if (!client || !token) throw new Error("Sesi admin tidak valid.");
  return (await client.mutation(anyApi.auth.activateAdmin, {
    adminToken: token,
    accessId,
  })) as { activated: boolean };
}

/** Disable an admin (superadmin only). */
export async function disableAdmin(accessId: string): Promise<{ disabled: boolean }> {
  const client = getConvexClient();
  const token = getAdminToken();
  if (!client || !token) throw new Error("Sesi admin tidak valid.");
  return (await client.mutation(anyApi.auth.disableAdmin, {
    adminToken: token,
    accessId,
  })) as { disabled: boolean };
}

/** Grant a permission to an admin (superadmin only). */
export async function grantPermission(
  accessId: string,
  capability: string,
): Promise<{ granted: boolean }> {
  const client = getConvexClient();
  const token = getAdminToken();
  if (!client || !token) throw new Error("Sesi admin tidak valid.");
  return (await client.mutation(anyApi.auth.grantPermission, {
    adminToken: token,
    accessId,
    capability,
  })) as { granted: boolean };
}

/** Revoke a permission from an admin (superadmin only). */
export async function revokePermission(
  accessId: string,
  capability: string,
): Promise<{ revoked: boolean }> {
  const client = getConvexClient();
  const token = getAdminToken();
  if (!client || !token) throw new Error("Sesi admin tidak valid.");
  return (await client.mutation(anyApi.auth.revokePermission, {
    adminToken: token,
    accessId,
    capability,
  })) as { revoked: boolean };
}

/**
 * Returns the current admin token if the session exists AND hasn't
 * expired. Otherwise returns null and clears the stale row so the
 * UI can show the Admin login form again.
 *
 * Strict: a session expiring exactly now is treated as expired —
 * matches the server-side `isAdminSessionValid` boundary.
 */
export function getAdminToken(): string | null {
  const session = readSession();
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    clearSession();
    return null;
  }
  return session.token;
}

/**
 * Returns the full session record (token + expiresAt) for callers
 * that need to display "session expires in N minutes" UI etc.
 * Same expiry semantics as `getAdminToken`.
 */
export function getAdminSession(): AdminSession | null {
  const session = readSession();
  if (!session) return null;
  if (session.expiresAt <= Date.now()) {
    clearSession();
    return null;
  }
  return session;
}

export function getSupabaseAdminToken(): string | null {
  const session = readSession();
  if (!session?.supabaseToken) return null;
  if ((session.supabaseExpiresAt ?? 0) <= Date.now()) {
    writeSession({ token: session.token, expiresAt: session.expiresAt });
    return null;
  }
  return session.supabaseToken;
}

/**
 * Best-effort logout: revoke the session row server-side AND clear
 * local state. Server failure is swallowed because the local clear
 * is the user-visible part — tab is "logged out" regardless.
 */
export async function logoutAdmin(): Promise<void> {
  const session = readSession();
  clearSession();
  clearLegacyKey();
  if (!session) return;
  const client = getConvexClient();
  const revocations: Array<Promise<unknown>> = [];
  const env = getSupabaseDevAdminEnvFromVite();
  if (client && session.token !== session.supabaseToken) {
    revocations.push(client.mutation(anyApi.auth.revokeAdminSession, { token: session.token }));
  }
  if (session.supabaseToken && hasSupabaseAdminBackend(env)) {
    revocations.push(
      callSupabaseDevPortalAdmin(env, "revokeAdminSession", {
        token: session.supabaseToken,
      }),
    );
  }
  await Promise.allSettled(revocations);
}

/**
 * Convenience: turn a thrown ConvexError into a user-facing string.
 * Re-exported so callers don't have to remember which lib it lives in.
 */
export function describeAdminAuthError(err: unknown): string {
  return extractErrorMessage(err, "Gagal autentikasi admin.");
}

/**
 * Error thrown by `adminMutation` / the `useAdminMutation` hook when
 * the local session is missing/expired BEFORE the mutation can be
 * sent. Frontend should catch it and route the user back to Admin login.
 */
export class AdminSessionExpiredError extends Error {
  constructor() {
    super("Sesi admin sudah kadaluarsa. Silakan login ulang.");
    this.name = "AdminSessionExpiredError";
  }
}

/**
 * Ad-hoc admin mutation caller for code that runs OUTSIDE React (lib
 * functions, services). Auto-injects `adminToken` into args. Throws
 * `AdminSessionExpiredError` if local session is missing — caller
 * should surface to user via toast or redirect.
 *
 * For React components, prefer `useAdminMutation` from
 * `./use-admin-mutation` — same auto-injection but follows the
 * `convex/react` reactive hook pattern.
 */
export async function adminMutation<TArgs extends object, TResult>(
  name: unknown,
  args: TArgs,
): Promise<TResult> {
  const token = getAdminToken();
  if (!token) throw new AdminSessionExpiredError();
  const client = getConvexHttpClient();
  if (!client) {
    throw new Error("Convex client unavailable.");
  }
  return (await client.mutation(
    name as never,
    {
      ...args,
      adminToken: token,
    } as never,
  )) as TResult;
}
