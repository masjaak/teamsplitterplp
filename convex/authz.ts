// Phase 7 — central server-side identity helper for Convex.
//
// SECURITY STATUS (read before relying on this): this project does NOT
// yet have Clerk↔Convex JWT configured — there is no convex/auth.config.ts
// and the client uses a plain ConvexProvider (not ConvexProviderWithClerk),
// so `ctx.auth.getUserIdentity()` returns null today. Until that is wired,
// the current user identity is the CLIENT-SUPPLIED clerkUserId, which is
// UNVERIFIED. This module is the single chokepoint that:
//   - reads the server identity when available (future-ready), and
//   - falls back to the client id, clearly labelled LEGACY/unverified.
//
// To fully secure (future, requires Clerk dashboard + a shell change —
// out of scope for the stable-code freeze):
//   1. Create a Clerk JWT template named "convex".
//   2. Add convex/auth.config.ts with the Clerk issuer domain.
//   3. Switch the client to ConvexProviderWithClerk (convex/react-clerk).
// After that, getServerClerkUserId() returns the real subject and every
// caller of resolveClerkUserId() upgrades to server-verified identity —
// including auto-rejecting a client that tries to act as another user.

import { ConvexError } from "convex/values";

/** Marker for the still-unverified legacy path. Grep this to find every
 *  place that currently trusts a client-supplied identity. */
export const LEGACY_UNVERIFIED_CLIENT_CLERK_ID = "legacy_client" as const;

// Pure decision — mirrors src/lib/authz-policy.ts (kept inline so the
// Convex deploy bundle stays self-contained). Unit-tested there.
type IdentityDecision =
  | { ok: true; clerkUserId: string; source: "server" | "legacy_client" }
  | { ok: false; reason: "missing" | "mismatch" };

function resolveIdentityDecision(
  serverClerkUserId: string | null,
  clientClerkUserId: string | null | undefined,
): IdentityDecision {
  const client = (clientClerkUserId ?? "").trim();
  if (serverClerkUserId) {
    if (client && client !== serverClerkUserId) return { ok: false, reason: "mismatch" };
    return { ok: true, clerkUserId: serverClerkUserId, source: "server" };
  }
  if (!client) return { ok: false, reason: "missing" };
  return { ok: true, clerkUserId: client, source: LEGACY_UNVERIFIED_CLIENT_CLERK_ID };
}

/**
 * The server-derived Clerk user id, or null if not available. Returns
 * null today (no JWT wired); future-ready once Clerk↔Convex is set up.
 */
/**
 * The server-derived Clerk user id, or null if not available. Returns
 * null today (no JWT wired); future-ready once Clerk↔Convex is set up.
 */
type AuthCtx = {
  auth?: { getUserIdentity?: () => Promise<{ subject?: string } | null> };
};

export async function getServerClerkUserId(ctx: AuthCtx): Promise<string | null> {
  try {
    const identity = await ctx.auth?.getUserIdentity?.();
    return identity?.subject ?? null;
  } catch {
    return null;
  }
}

/**
 * Resolve the trusted clerkUserId for a sensitive call. Prefers the
 * server identity; falls back to the (unverified) client id when no
 * server identity exists; throws on mismatch or when neither is present.
 *
 * Behavior-preserving TODAY (server id is null → returns the client id),
 * so wiring this into a function does not change current behavior — it
 * just centralizes the trust decision so the future JWT flip secures
 * every call site at once.
 */

export async function resolveClerkUserId(
  ctx: AuthCtx,
  clientClerkUserId: string | null | undefined,
): Promise<string> {
  const serverId = await getServerClerkUserId(ctx);
  const decision = resolveIdentityDecision(serverId, clientClerkUserId);
  if (!decision.ok) {
    throw new ConvexError(
      decision.reason === "mismatch"
        ? "Identitas tidak cocok dengan sesi login."
        : "Sesi login hilang. Silakan login ulang.",
    );
  }
  return decision.clerkUserId;
}

/** True when the resolved identity is still the unverified legacy path. */
export { resolveIdentityDecision };
