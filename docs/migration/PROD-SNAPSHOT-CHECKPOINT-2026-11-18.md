# PLP — Verified production snapshot checkpoint (18 Nov 2026)

This is a recovery checkpoint for the interrupted full Convex → Supabase + Cloudflare R2 migration. It documents **observed connector state**, not a production cutover or a live post-snapshot sync.

## Production data verified directly

- Supabase PROD project: `suvtgnqkjbafvaqcnpes`; Supabase DEV: `rlbyswuwtbhssbicgeao`.
- Pinned source Convex production deployment: `mellow-ermine-742`, ZIP SHA-256 `600abe5bcabae1bbbe7cdad36beb67ce8664c2f1a6e0e3295d775799be0d707b`, import run `9285d269-f05e-41c3-92d7-353559a62d1f`.
- PROD import run has status `imported` (previously interrupted `importing`).
- **63,571/63,571** source documents migrated into `plp_migration.documents`; **71/71** source collection registry and reconciliation records, of which **61** contain rows and **10** are empty. Content equality independently checked by 61/61 source-to-target semantic `jsonb_hash_extended` collection digests; no mismatches. Native `payload::text` hashes can differ because equivalent JSONB numeric values render as `1` versus `1.0`.
- Core nine typed relational tables: 4,303 source-matched records. These do not replace the remaining source contracts.
- `plp_migration.media_objects`: **137/137** R2 PROD entries `verified`, 137 original `convex/<storageId>` keys, SHA-256 present on all; **166,028,343** total bytes.
- Cloudflare R2 bucket `plp-media-prod`: 137 objects, no duplicate or extra keys, total 166,028,343 bytes. All 137 objects independently downloaded and SHA-256 hashed via the Cloudflare connector in four groups (20,40,40,37), each hash/size matching its PROD ledger entry. This is verified snapshot media, not proof of post-snapshot uploads.
- PROD public read-only projections: rooms **8**, self profiles **873**, consent-filtered reviews **72**, published/non-draft tournaments **2**. Authenticated/anonymous mutation privileges tested denied; RLS enabled for public projections. These still point to the pinned export.
- PROD Hermes historical outbox: **591** records with **591** distinct agent+dedupe pairs. `plp_ops.hermes_outbound_events` CHECK constraints force `dispatch_enabled=false` and `execution_owner='legacy_convex'`; outbound sending on Supabase is **NOT** active.
- Supabase PROD `plp_migration.cutover_gates`: **4/11 passed**, **7 blocked**. The two source/R2 gates were independently reconciled and moved from blocked → passed.
- Reproducible read-only audit: `scripts/migrations/verify_plp_prod_snapshot_20261117.sql`; executed successfully and returned 61 populated collections, 71 declared, 63,571 documents, 0 mismatched semantic digests, 71 reconciled, 137 verified media, 166,028,343 bytes, status imported.

## Seven gates still blocked (must be independently resolved)

1. `all_collections_modeled`: all 71 collection query/mutation contracts, secondary indexes, permissions and inter-document business rules still need complete operational parity. Raw historical data is already saved but is not a working backend.
2. `clerk_auth_rls_verified`: real Clerk third-party token integration with Supabase, admin auth and negative authorization tests. A synthetic SQL JWT/RLS probe is NOT a production login test.
3. `app_backend_replaced`: remove all Convex provider/query/mutation/realtime dependencies from TanStack Start. The last static inventory found 115 frontend and 186 backend source files still touching Convex; re-measure after changes.
4. `hermes_guardian_jobs_verified`: migrate dispatch, cron, leases, retries, dedupe, features toggles and WhatsApp side effects; ensure only one active worker owner. Historical events intentionally cannot dispatch.
5. `source_deltas_synced`: fresh Convex production export **after controlled write freeze**, reconcile all inserts/updates/deletes plus any new stored media since the 17 Nov snapshot; never overwrite newer data based on stale ZIP alone.
6. `full_e2e_regression_verified`: real test-Clerk sign-in, admin, member profiles, CMS, rooms, tournaments, brackets, media and Hermes/Guardian checks against a fully isolated production-like staging deployment.
7. `rollback_plan_verified`: rehearse release/rollback with durable reconciliation of post-cutover writes, cron ownership and external-message idempotency.

## Operational boundaries and bottlenecks

- Vercel production still uses the Convex backend; no alias/domain cutover performed here.
- Vercel migration branch has preview builds and branch-scoped Supabase DEV/test Clerk variables, but still has Convex variables. A preview's deployment key scope was not positively verified as DEV-only: **do not treat preview E2E as safe until all credentials/origins are audited.**
- Supabase connector can apply SQL and deploy Edge Functions but does not expose the GoTrue Third-Party Auth management setting. Real Clerk TPA must be configured via the authorized dashboard/API workflow and validated with actual test JWT.
- Supabase PROD migration history contains foundation migrations under two different timestamps (initial 08:54 and duplicate 10:24) and PROD-only applied migration versions that don't match repo DEV filenames. Reconcile schema migration history before running unattended `supabase db push`; never delete schema history blindly.
- Latest Supabase security advisor reported INFO `RLS Enabled No Policy` (intentionally private queue); performance advisor reported WARN `Auth RLS Initialization Plan` for member-self RLS. Review linter before scaling.
- **Do not delete, wipe, or cancel Convex yet.** First fully replace runtime, complete live delta, confirm 11/11 gates and reversible cutover, and retain immutable original ZIP + a rollback retention window. After that, decommission Convex from scheduled workers, Vercel environment, GitHub CI and source dependencies, then safely retire its data/deployment.

## Git and verification

Work remains on GitHub draft PR #7 `migration/plp-supabase-r2`. Original production traffic and Convex store are unchanged.
