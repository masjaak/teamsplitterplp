# Vercel migration preview isolation (18 November 2026)

Branch `migration/plp-supabase-r2` now has **14 branch-specific preview environment
variables** configured through Vercel's connected management API. No variable
values or secrets are stored in this repository.

## Effective bindings for this branch only

- `VITE_PLP_RUNTIME_ENVIRONMENT=staging`
- `VITE_PLP_BACKEND_SOURCE=supabase_dev_rooms` for the **read-only** public
  rooms pilot; all other Convex contracts remain on an isolated *non-production*
  Convex staging deployment until replaced and tested.
- `VITE_SUPABASE_URL` points to the PLP Supabase DEV project.
- `VITE_SUPABASE_PUBLISHABLE_KEY` is its **public** publishable key, not
  `service_role` or a database password.
- `VITE_CLERK_PUBLISHABLE_KEY` is a test-instance Clerk public key.
- `VITE_EXPECTED_CLERK_JWT_ISSUER_DOMAIN` was independently derived from
  the test-instance key. It is **not** a verified Supabase TPA registration.
- `VITE_CONVEX_URL`, `VITE_CONVEX_SITE_URL`, and `CONVEX_URL` target a
  matched non-production Convex deployment.
- `CONVEX_DEPLOY_KEY` is intentionally set to a non-secret invalid sentinel
  on this preview branch, to block any automatic Convex deployment.
- Clerk login and redirect variables were copied from the existing
  `staging` preview branch (not production).

**This is a transition testing bridge, not the final Supabase-only
production configuration.** Existing Vercel production environment variables,
custom domains and deployment are unchanged. Environment changes require a
new preview build. Do not promote this preview to production or treat it
as a validated Supabase replacement until all release gates have passed.

## Validation steps

1. Confirm Vercel preview build passes the strict
   `scripts/vercel-build-environment.mjs` guard using this branch.
2. Smoke test public rooms REST projection, Clerk TEST sign-in and signed-out
   marketing pages; all new Supabase data currently reflects the pinned
   November 17 production export and is not live.
3. Connect Clerk test instance to Supabase third-party auth and validate
   real JWT signature + RLS, rather than simulated SQL claims.
4. Implement and test every legacy query, mutation and realtime contract,
   then remove all Convex providers/clients from production.
5. Release to a separate Supabase PROD project only after final source
   deltas, Hermes exactly-one dispatcher, E2E, and rollback rehearsal.
