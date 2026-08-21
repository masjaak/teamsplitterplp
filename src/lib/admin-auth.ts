// Frontend wrapper around the Convex admin auth flow.
//
// The /admin PinGate calls `loginAdmin(pin)` which:
//   1. Calls Convex action `auth.verifyAdminPin` with the entered PIN.
//   2. Server compares against `process.env.ADMIN_PIN` and returns
//      `{ token, expiresAt }` on success — or throws ConvexError.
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
// Why the legacy `pakLoginAdminUnlocked` flag is read on import:
//   - migration grace period — admins who entered the old hardcoded
//     PIN before deploy still see the gate after deploy. Cleared
//     once detected so we don't re-prompt forever.

import { getConvexClient, getConvexHttpClient } from "./convex";
import { anyApi } from "convex/server";
import type { AdminAccessSnapshot } from "./admin-access-state";
import { extractErrorMessage } from "./errors";
import { setAdminLabel } from "./admin-session";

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
};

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
      return { token: parsed.token, expiresAt: parsed.expiresAt };
    }
    return null;
  } catch {
    return null;
  }
}

function writeSession(session: AdminSession): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      ADMIN_SESSION_KEY,
      JSON.stringify(session),
    );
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

/**
 * Verify a PIN against the server. On success, persists the session
 * locally + returns it. On failure, throws an error with a
 * user-facing message.
 */
export async function loginAdmin(
  pin: string,
  label?: string,
): Promise<AdminSession> {
  const client = getConvexClient();
  if (!client) {
    throw new Error("Convex client unavailable.");
  }
  const session = (await client.action(anyApi.auth.verifyAdminPin, {
    pin,
    label,
  })) as AdminSession;
  writeSession(session);
  clearLegacyKey();
  return session;
}

/**
 * Register a new admin account (gated server-side by the master ADMIN_PIN
 * passed as `setupKey`). Does NOT log in — call `loginAdminWithPassword` after.
 */
export async function registerAdminAccount(
  setupKey: string,
  username: string,
  password: string,
  label?: string,
): Promise<{ username: string }> {
  const client = getConvexClient();
  if (!client) throw new Error("Convex client unavailable.");
  return (await client.action(anyApi.auth.registerAdmin, {
    setupKey: setupKey.trim(),
    username,
    password,
    label,
  })) as { username: string };
}

/** Log in with username + password. Persists the session like the PIN flow. */
export async function loginAdminWithPassword(
  username: string,
  password: string,
): Promise<{ token: string; expiresAt: number; label: string }> {
  const client = getConvexClient();
  if (!client) throw new Error("Convex client unavailable.");
  const res = (await client.action(anyApi.auth.loginAdmin, {
    username,
    password,
  })) as { token: string; expiresAt: number; label: string };
  writeSession({ token: res.token, expiresAt: res.expiresAt });
  // Sync local "Admin aktif" label with the admin record's label so
  // audit-log stamps + the dashboard chip both reflect the actual
  // logged-in admin (not whatever the previous session left in
  // localStorage). Admin can still rename via the input control —
  // next login resyncs again.
  if (res.label) setAdminLabel(res.label);
  clearLegacyKey();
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
  username: string;
  label: string;
  role: string;
  status: string;
  permissions: string[];
  createdAt: number;
  updatedAt: number;
};

export const ADMIN_ACCESS_CHANGED_EVENT = "plp:admin-access-changed";

/** Get the current admin's access record. */
export async function getCurrentAdminAccess(): Promise<AdminAccessSnapshot | null> {
  const client = getConvexClient();
  const token = getAdminToken();
  if (!client || !token) return null;
  return (await client.query(anyApi.auth.getCurrentAdminAccess, {
    adminToken: token,
  })) as AdminAccessSnapshot | null;
}

/** List all admin access records (superadmin only). */
export async function listAdminAccess(): Promise<AdminAccess[]> {
  const client = getConvexClient();
  const token = getAdminToken();
  if (!client || !token) return [];
  return (await client.query(anyApi.auth.listAdminAccess, { adminToken: token })) as AdminAccess[];
}

/** Bootstrap superadmin (one-time, requires master PIN). */
export async function bootstrapSuperadmin(setupKey: string): Promise<{
  bootstrapped: boolean;
  alreadySuperadmin: boolean;
}> {
  const client = getConvexClient();
  const token = getAdminToken();
  if (!client || !token) throw new Error("Sesi admin tidak valid.");
  return (await client.mutation(anyApi.auth.bootstrapSuperadmin, {
    adminToken: token,
    setupKey: setupKey.trim(),
  })) as { bootstrapped: boolean; alreadySuperadmin: boolean };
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
 * UI can re-prompt PIN.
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
  if (!client) return;
  try {
    await client.mutation(anyApi.auth.revokeAdminSession, {
      token: session.token,
    });
  } catch {
    // No-op — local clear is the source of truth for the user.
  }
}

/**
 * Convenience: turn a thrown ConvexError into a user-facing string.
 * Re-exported so callers don't have to remember which lib it lives in.
 */
export function describeAdminAuthError(err: unknown): string {
  return extractErrorMessage(err, "Gagal verifikasi PIN admin.");
}

/**
 * Error thrown by `adminMutation` / the `useAdminMutation` hook when
 * the local session is missing/expired BEFORE the mutation can be
 * sent. Frontend should catch + show a "PIN expired, login again"
 * toast and route the user back to PinGate.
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
  return (await client.mutation(name as never, {
    ...args,
    adminToken: token,
  } as never)) as TResult;
}
