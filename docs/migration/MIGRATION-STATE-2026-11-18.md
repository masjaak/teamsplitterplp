# PLP production migration: evidence checkpoint (2026-11-18)

**Desired end state:** production website, TanStack Start API, Clerk auth,
notifications, tournaments, admin and Hermes/Guardian workers use Supabase
PostgreSQL + Cloudflare R2, with no live dependency on Convex.

**Current release status:** 4/11 cutover gates PASSED; 7 BLOCKED.
These are *truthfully blocked*, despite partial implementation.

## Verified in connected Supabase DEV

- Original Convex export: 63,571 rows across 71 source collections,
  source identity `mellow-ermine-742`, run `9285d269-f05e-41c3-92d7-353559a62d1f`.
- R2 PROD `plp-media-prod`: copied **137/137** archived media objects from
  R2 DEV through the connected Cloudflare account API on 2026-11-18.
  Every object was immediately read back and SHA-256 matched to its
  source. Final separate inventory check: 137 unique keys, 166,028,343
  bytes, zero missing/extra keys, zero size or MIME mismatches;
  62 WebP, 71 PNG, 4 JPEG. R2 bucket stays private; no website
  URLs or traffic changed. This is a snapshot-only media transfer,
  NOT final post-snapshot media delta synchronization.
- R2 DEV: 137/137 source blobs, 166,028,343 bytes, each file SHA-256
  independently read back and matched against its source storage ID.
- Domain: 9 initial core relational tables, 4,303 source-matched rows.
- Public room read: 8 rows in `public.plp_public_rooms_v1`, RLS allows anon
  SELECT only, no client writes. Staging-only adapter in
  `src/lib/plp-supabase-public-rooms.ts`; production still calls Convex.
- Public tournament summary: `public.plp_public_tournaments_v1`
  contains **2** user-visible tournament rows from 12 source tournaments.
  Mirrors Convex's exclusion of `draft` and `archived` records,
  anonymous SELECT under RLS, no client mutation. Staging-only
  `src/lib/plp-supabase-public-tournaments.ts` adapter and tests.
  NOT full tournament bracket/participant/score API parity.
- Member self read: 873 rows and unique Clerk IDs in
  `public.plp_member_self_v1`. RLS owner-only SELECT; SQL simulation:
  matched session reads exactly one row, spoofed ID zero; anonymous SELECT
  denied. No browser writes. Staging client in
  `src/lib/plp-supabase-member-self.ts`. **Real Clerk third-party
  JWT integration has NOT been configured or tested.**
- Hermes historical outbound: 591 rows in
  `plp_ops.hermes_outbound_events`, 591 unique agent+dedupe key pairs,
  exact raw source JSON preserved, hard dispatch-disabled constraint.
  Anon/auth reads denied; service role UPDATE denied. **No sender is running
  on Supabase** and no status or retry ownership was switched.
- Total typed projections: 10 source collections, **61 remaining raw-only**.
  Preserve source metadata and raw data but do not claim 71/71 app parity.

## Code and test evidence

- `docs/migration/plp-collection-parity-71.json`: source collection inventory.
- `scripts/migrations/plp_convex_dependency_inventory.mjs`: code audit.
  Last measured 115 frontend and 186 Convex backend source files still
  containing runtime dependencies. This is file-level static analysis,
  not function parity.
- `scripts/migrations/compare_convex_export_deltas.py`: read-only
  insert/update/delete counts between two private Convex ZIP exports, no
  member data printed. A future live export is required before cutover.
- CI: GitHub Actions `PLP migration offline regression` tests Python,
  frontend adapters and TypeScript typecheck; keep latest required status
  green before staging deployments.

## Seven blocked gates and completion evidence

| Gate | Required verification, not a mere source commit |
| --- | --- |
| all_collections_modeled | All 71 domains with query/mutation parity, ID/link/index preservation and contract tests. |
| clerk_auth_rls_verified | Clerk test issuer connected to Supabase Third-Party Auth, real test JWT (not simulated claims), verified member/admin/owner security and negative IDOR tests. |
| app_backend_replaced | Production source has zero Convex provider/query/mutation/subscription calls; complete Supabase API, R2 private media serving, realtime and backend-E2E parity. |
| hermes_guardian_jobs_verified | New workers tested with idempotency, poison message handling, lease/failback; Convex dispatchers OFF before new dispatchers ON. Outbound notifications must never be doubled. |
| source_deltas_synced | Quiesced production writes, final Convex snapshot, re-import/verified delta, re-hash all row/media changes and reconcile deletions. |
| full_e2e_regression_verified | Full Clerk member onboarding, admin, rooms, tournament bracket/results, notifications, merch, push and Hermes/Guardian integration tests against isolated staging. |
| rollback_plan_verified | Demonstrated staged release and failback under new-write reconciliation, preserving post-cutover mutations and external message idempotency. |

## Preview / production isolation

Existing Vercel preview environment includes shared Convex variables and
a `CONVEX_DEPLOY_KEY` whose scope includes production and preview.
Do **not** reuse a global production deployment credential for migration
preview. Create a separate staging deployment with a test Clerk instance,
nonproduction Convex (only during bridge development), and Supabase DEV.

Do not set the production `PLP_BACKEND_SOURCE=supabase`, merge the PR,
switch domains, promote Vercel deployments, or disable Convex until the
11/11 gate evidence and complete rollback rehearsal are verified.

Only the user's private Mac can provide a new full Convex production export;
neither Supabase nor GitHub connector can synthesize live post-snapshot
writes from the 2026-11-17 backup.

## Integration access constraint

Clerk official third-party integration requires configuring the Clerk
instance and registering it in Supabase Auth Third-Party Auth settings.
The currently connected Supabase management tools do not expose that
configuration endpoint. This is not equivalent to writing an RLS policy
or simulating JWT claims in PostgreSQL.
