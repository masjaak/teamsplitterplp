// Convex auth provider config — Clerk JWT integration.
//
// Tells Convex to accept Clerk-issued JWTs so `ctx.auth.getUserIdentity()`
// returns the signed-in user server-side. The issuer domain is read from
// the Convex deployment env var `CLERK_JWT_ISSUER_DOMAIN` (set per
// environment — never hardcoded here, never committed). `applicationID`
// must match the Clerk JWT template name, which is `convex`.
//
// Prereqs (configured manually, staging dev:exciting-goose-514):
//   - Clerk JWT template named exactly "convex".
//   - `npx convex env set CLERK_JWT_ISSUER_DOMAIN <clerk-frontend-api-url>`.

export default {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN,
      applicationID: "convex",
    },
  ],
};
