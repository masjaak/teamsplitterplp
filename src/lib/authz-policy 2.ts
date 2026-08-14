// Central identity-trust decision (pure, framework-free).
//
// THE chokepoint for "who is the current user?" in sensitive paths.
// Today the project has no server-side Clerk JWT in Convex, so the
// server identity is null and we fall back to the client-supplied
// clerkUserId — clearly labelled `legacy_client` (unverified). When
// Clerk↔Convex JWT is wired later, the server identity becomes non-null
// and this decision automatically:
//   - uses the server subject as the source of truth, and
//   - REJECTS a client that supplies a different id (acting as another
//     user) via the "mismatch" reason.
// One flip (making getServerClerkUserId return the real subject) secures
// every call site that routes through resolveClerkUserId(), with no
// per-function changes.

export type IdentitySource = "server" | "legacy_client";

export type IdentityDecision =
  | { ok: true; clerkUserId: string; source: IdentitySource }
  | { ok: false; reason: "missing" | "mismatch" };

/**
 * Decide the trusted clerkUserId from the (optional) server-derived id
 * and the (optional) client-supplied id.
 *
 * - server present                  → use server (source of truth)
 * - server present + client differs → reject ("mismatch")
 * - no server + client present      → use client ("legacy_client", unverified)
 * - neither                         → reject ("missing")
 */
export function resolveIdentityDecision(
  serverClerkUserId: string | null,
  clientClerkUserId: string | null | undefined,
): IdentityDecision {
  const client = (clientClerkUserId ?? "").trim();

  if (serverClerkUserId) {
    if (client && client !== serverClerkUserId) {
      return { ok: false, reason: "mismatch" };
    }
    return { ok: true, clerkUserId: serverClerkUserId, source: "server" };
  }

  if (!client) return { ok: false, reason: "missing" };
  return { ok: true, clerkUserId: client, source: "legacy_client" };
}
