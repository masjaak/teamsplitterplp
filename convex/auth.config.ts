// Convex auth provider config — Clerk JWT integration.
//
// Tells Convex to accept Clerk-issued JWTs so `ctx.auth.getUserIdentity()`
// returns the signed-in user server-side. The issuer domain is read from
// the Convex deployment env var `CLERK_JWT_ISSUER_DOMAIN` (set per
// environment — never hardcoded here, never committed). `applicationID`
// must match the Clerk JWT template name, which is `convex`.
//
// Prerequisites, configured separately for each verified deployment:
//   - Clerk JWT template named exactly "convex".
//   - Set CLERK_JWT_ISSUER_DOMAIN and PLP_EXPECTED_CLERK_JWT_ISSUER_DOMAIN
//     to the same independently verified issuer for this deployment.

import { resolveClerkJwtIssuer } from "./lib/runtimeEnvironment";

const issuer = resolveClerkJwtIssuer();

export default {
  providers: [
    {
      domain: issuer,
      applicationID: "convex",
    },
  ],
};
