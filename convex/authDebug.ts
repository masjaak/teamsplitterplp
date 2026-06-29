// Phase 8 — safe identity verification probe.
//
// Returns ONLY presence booleans about the server-derived Clerk identity
// (`ctx.auth.getUserIdentity()`). NEVER returns the token, subject value,
// email, or any PII — only whether each field is present. Used to confirm
// the Clerk↔Convex JWT wiring works in staging without leaking anything.
//
// Safe to leave deployed: signed-out callers get all-false; signed-in
// callers get presence flags only.

import { query } from "./_generated/server";

export const getCurrentIdentityDebug = query({
  args: {},
  handler: async (ctx) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) {
      return {
        hasIdentity: false,
        hasSubject: false,
        hasTokenIdentifier: false,
        hasIssuer: false,
        hasEmail: false,
      };
    }
    return {
      hasIdentity: true,
      hasSubject: Boolean(identity.subject),
      hasTokenIdentifier: Boolean(identity.tokenIdentifier),
      hasIssuer: Boolean(identity.issuer),
      hasEmail: Boolean(identity.email),
    };
  },
});
