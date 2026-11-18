# PLP full migration — recovered working checkpoint (18 Nov 2026, latest)

## Goal and non-negotiables

- Replace ALL Convex production runtime: user/member, public, admin, tournament/brackets, notifications, Hermes/Guardian, schedulers, uploads/media and application state.
- Keep Clerk for identity and use native Supabase Third-Party Auth after actual provider configuration and test-token verification.
- Keep Cloudflare R2 PROD private; allowlist/signed media delivery is NOT completed.
- **DO NOT delete, truncate or turn off live Convex** until all 11 release gates are passed, all live post-17 Nov writes reconciled, real app E2E passes, external jobs have exactly one owner, and rollback is rehearsed.

## What was executed and independently verified in DEV + PROD

- Original production snapshot from Convex `mellow-ermine-742`, run `9285d269-f05e-41c3-92d7-353559a62d1f`: 63,571 documents, 71 source collections (61 populated, 10 empty), all 71 source reconciliations, no semantic payload mismatches between DEV/PROD.
- 137/137 Cloudflare R2 media objects, 166,028,343 bytes. All 137 independently read back with SHA-256 in PROD earlier; ledger confirms hashes.
- `plp_runtime.compat_documents`: **63,571 private read-only copies** of the original JSONB payload/ID/creation time, full payload parity and count checks in both databases. No anon/authenticated access; `service_role` SELECT only and no write grants. This is a compatibility **snapshot**, NOT a live Supabase query/mutation implementation or post-snapshot data delta.
- `plp_runtime.media_assets`: **137 private R2 mapping records** with ID, bucket, object key, size, MIME and SHA256. DEV bucket `plp-media-dev`, PROD bucket `plp-media-prod`. Public access disabled by CHECK and privileges, 0 exposed, service read-only.
- `public.plp_public_tournament_cards_v1`: 8 public-safe room/tournament-card rows (including one champion), equivalent field shape of `publicContent.publicTournamentList`. Both environments have RLS SELECT-only, no public mutations. Staging route `/turnamen` now uses a checked Supabase DEV adapter and skips Convex request; **production route remains Convex**.
- `plp_ops.dispatcher_control`: two protected agent records `plp-hermes`, `plp-guardian`, default owner `legacy_convex`, Supabase dispatch disabled. DB trigger refuses activation unless all 11 gates passed and new fencing epoch issued; service role lacks UPDATE. Does not register workers or turn off existing Convex jobs.
- Previously completed typed core projections (9 domain collections) and non-dispatchable Hermes historical archive (591 unique dedupe pairs).

## Tests and preview

- GitHub draft PR #7 branch `migration/plp-supabase-r2`. Latest CI on commit `6094e3db168f0576e84266c21d2e7f6bd8ef8ddc`: GitHub Actions offline Python + TS/Vitest + TypeScript typecheck + static migration audits **PASS**.
- Vercel migration preview on same commit `6094e3d` is **READY**. Build log contains real `PLP_SUPABASE_DEV_DATA_API_PASS` (rooms 8, public reviews 72, tournament cards 8, member profile anonymous access denied).
- Static frontend Convex inventory: 115 frontend and 186 Convex backend files previously detected; new audit measured **152 unique static client API operations across 16 modules**, 172 occurrences. Dynamic references and scheduler paths are additional.
- Full browser E2E, member mutations, Clerk real JWT and background worker parity have **NOT** passed.

## Seven release gates (still BLOCKED)

1. `all_collections_modeled` — data archived and copied to private compatibility store, but all per-domain operational queries, writes, constraints, indexes and semantics still need porting.
2. `clerk_auth_rls_verified` — RLS simulated owner tests pass; **actual native Clerk Supabase Third-Party Auth config and real session test** not completed. Latest official setup: activate integration in Clerk dashboard, register Clerk domain via Supabase Auth Third-Party Auth (do not use deprecated Clerk JWT template).
3. `app_backend_replaced` — many remaining Convex providers/hooks/queries/mutations/subscriptions/routes; production remains Convex.
4. `hermes_guardian_jobs_verified` — archival/ownership fence safe, but no new worker/scheduler/transporter parity and no external delivery idempotency E2E.
5. `source_deltas_synced` — source ZIP is from 17 Nov; live Convex production can still receive writes. A fresh complete export under controlled write freeze, including modified/deleted documents and media, is required before switching.
6. `full_e2e_regression_verified` — staging build and selected public Data API tests pass; admin/member/bracket/payment/notifications/full media and mobile workflows not proven.
7. `rollback_plan_verified` — rollback runbook exists; real production-like failback, post-cutover write handling and dispatcher fencing not rehearsed.

**Actual PROD cutover gates: 4 PASSED / 7 BLOCKED**. Never mark these remaining gates passed based on data mirrors, synthetic test green or Vercel build READY alone.

## Remote migration-history caveat

The Supabase management connector assigns different applied versions in DEV vs PROD. GitHub-authored SQL files for the newest migrations use different version prefixes; **do not run `supabase db push` unattended** until migration history is aligned/verified against real SQL definitions (never delete audit history blindly).

| Migration name | DEV applied | PROD applied |
| --- | --- | --- |
| plp_private_all_collection_compat_snapshot | 20261118142138 | 20261118142208 |
| plp_public_tournament_cards_read_contract | 20261118143356 | 20261118143358 |
| plp_private_r2_media_registry | 20261118144018 | 20261118144020 |
| plp_dispatcher_activation_fence | 20261118144432 | 20261118144435 |

## Next execution order

- Configure native Clerk test instance with Supabase DEV auth and prove actual JWT/owner/admin negative RLS tests (Supabase connector lacks the required Third-Party Auth config action).
- Port remaining frontend Convex contracts domain by domain; use the new 152-operation static inventory and add dynamic/manual traces. Preserve realtime behavior, permissions and transaction semantics.
- Implement durable guarded worker ownership, retry/dedupe and dispatcher OFF/ON handoff with externally idempotent outbound handling; test against a fake transport.
- Staging full E2E and rollback dry run.
- Coordinate write freeze, fresh Convex export, source diff + verified new R2 media, final Supabase PROD sync, promote exact-tested Vercel release, verify healthy app, then consider Convex decommission only after rollback retention.

Preserve the user's private ZIP, database credentials, R2 keys and Clerk secrets outside GitHub and chat.
