# PLP full migration — recovered working checkpoint (18 Nov 2026, latest)

## Active implementation continuation (19 Nov 2026, DEV runtime)

- Canonical checkout recovered clean and switched to existing migration PR head `b479e306`; original canonical branch retained at `f3ccf8e`. Its newer member lifecycle changes were merged without conflicts and passed **4,363 tests**, application/Edge typechecks, build and the **49/49 isolated route smoke**. No live Convex deployment or member mutation was performed.
- Rechecked both project identities/health, complete migration histories, PROD archive 63,571 documents / 137 media / 71 reconciliations / 4 passed gates. Cloudflare lists 137 objects / 166,028,343 bytes in each exact bucket. This inventory check does not renew full content-hash evidence.
- IMPLEMENTED / DEPLOYED DEV: private `plp_app` admin accounts, access, hashed sessions, durable login reservations, invitations, audits and settings. Edge Function `plp-admin` **v5**, source digest `5a78046700a69a22b2ce3d49bc045d7d7d354e15f3dbee89b03b3e53b6389f4e`, deployed from `8ffe947`. Uses the canonical capability registry, legacy hex-decoded PBKDF2 salts, opaque sessions, server-side authorization and service-only SQL RPCs. The exact v5 artifact passed all 78 HTTP checks. No real admin credential import or frontend switch occurred.
- **RUNTIME_VERIFIED DEV API: 78 HTTP assertions**, including login/readback/logout, account/invite management, password changes, session invalidation, permission revocation, concurrent one-time invite consumption, concurrent rate-limit reservations, public settings reads and protected persistence. Test settings are restored. Readback: one retained private synthetic fixture account, zero sessions, zero active invites, zero finalized credential copies. No outbound transport is used. This is API evidence, not browser/UI parity or production evidence.
- SQL transaction tests in `scripts/migrations/test_admin_runtime.sql` and `test_settings_runtime.sql` pass with rollback. Ten deterministic Edge tests, full Vitest **4,350/4,350**, application and Edge typechecks, and application build pass. Isolated browser route smoke **49/49** passed; its fixture mode does not test the replacement backend. Public artifact check passed; public visual readiness timed out both sandboxed and on host, so release visual verification remains failed/unresolved. No baseline or threshold was changed.
- Credential compatibility and retention regressions were reproduced before fixes; follow-up migrations retain the exact applied history. Attempts keep rate-limit evidence without keeping copied password hashes; credential row locking prevents stale password authentication races.
- Native Clerk TEST BAPI credential and two existing fixture sessions are usable. A normal real token was issued privately and verified against the correct test issuer; it **lacks `role: authenticated`**. Native TPA/RLS remains NOT VERIFIED. Host Clerk OAuth now works, but the authenticated account can list only BlessingForGood; the exact PLP TEAMSPLITTER app returns 404. User is correcting PLP owner access. Never relink this project to the unrelated app. Shared Supabase browser also remains on its login form. Both CLI v2 and v3 lack a working TPA registration change in the inspected config path: v3 diff reported zero declared updates, so no push was performed.
- Fresh read-only Convex export from explicit `mellow-ermine-742` completed at source timestamp `1795017179756003030`. Aggregate comparison against the November 17 ZIP: 71 application collections / 63,571 documents and 137 storage metadata rows, **0 inserts / 0 updates / 0 deletes**. Both archives stay private; fresh archive permissions are 0600 inside a 0700 directory. Media byte hashes were not independently renewed by this metadata comparison. Source writes were not frozen; this is not final-cutover parity.
- DEV runtime migration versions differ from authored CLI filenames; see the exact mapping below. These runtime migrations are not applied to PROD. Never unattended `db push`.
- All seven previously blocked cutover gates remain blocked. No production app deployment, freeze, source delta import, dispatcher handoff or Convex deletion occurred.

### Browser runtime and dependency inventory follow-up

- Fixed a proven staging browser failure in commit `691b73c`: deployed CSP omitted Supabase from `connect-src`. The initial real browser probe rendered zero tournament cards and reported a Supabase CSP denial at both tested widths, with zero attempted production calls or mutations. The fix permits only the exact DEV/PROD Supabase HTTPS/WSS origins, retaining the other security directives. Regression test failed before the fix and passes afterwards.
- Vercel preview `dpl_ALW9SjvG8KT2KvbCg3segTGv7VNu`, [691b73c preview](https://teamsplitterplp-kzo5ug4zz-masjaaks-projects.vercel.app/turnamen), is READY. Real browser checks **PASS at 1440px and 390px**: eight rendered cards, actual Supabase DEV HTTP 200 with eight records, no Supabase CSP denial, zero production-backend attempts and zero mutations. This verifies the public tournament-card read pilot only; it does not prove full backend, authentication, media, realtime, PWA or worker replacement.
- CI for `8ffe947` and `691b73c` passed: [runtime checkpoint](https://github.com/masjaak/teamsplitterplp/actions/runs/44446200093), [CSP fix](https://github.com/masjaak/teamsplitterplp/actions/runs/44448058857). Latest full local suite: **4,364/4,364 tests PASS**, build/typecheck PASS; eight Node inventory tests PASS.
- Corrected the old dependency inventory, which omitted `anyApi`, aliases, literal indexed calls, operational scripts, and backend registrations. Current syntax-aware measurement: **337 static frontend operations across 41 modules**, 437 references, **512 registered backend operations**, 117 affected frontend files, 187 backend files and eight operational scripts. One unresolved computed call remains in `src/features/admin/backup/BackupCenterPage.tsx:205`. No parse gaps were observed. Cross-file/function-parameter dataflow, external Hermes code and provider settings still require separate tracing; these numbers are not functional parity evidence.
- Rehashed every binary in the fresh source ZIP using the existing storage preflight: **137 files / 166,028,343 bytes**, source preflight PASS, zero hash/size mismatches against either DEV or PROD media registry. This renews source-versus-ledger evidence, not a new live R2 object readback.
- The top-level requested `~/Downloads/agent_rule.txt` is absent. The actual rule file was located and read at `~/Downloads/KUMPULAN SKILLS/agent_rule.txt`; canonical repository AGENTS.md was read and rechecked.
- CI for the corrected inventory commit `4221809` is [PASS](https://github.com/masjaak/teamsplitterplp/actions/runs/44448714925). Its Vercel preview `dpl_CYFxaUG5wYyeje5uer6oBkWkbpM9` is READY; its only source changes after the browser-verified CSP commit are inventory tooling and checkpoint documentation. PR #7 remains draft and now describes the actual DEV runtime and remaining release work.

### Native auth verification after the reported provider changes

- Fresh ordinary tokens from both existing isolated Clerk TEST users still lacked `role: authenticated` (0/2). An actual Supabase DEV Data API request returned **HTTP 401 / PGRST301**.
- Created exactly one temporary session for the existing TEST fixture, requested a fresh 30-second ordinary token without a JWT template, checked the exact issuer, and retried the real Data API. Result remained **missing authenticated role + HTTP 401 / PGRST301: No suitable key or wrong key type**. The temporary session was revoked in `finally`; no member or profile fixtures were inserted into Supabase for this failed preflight.
- This disproves an old-session cache explanation for the observed test. It does not establish which dashboard field is wrong. The CLI remains authenticated to an account whose application list contains only BlessingForGood, while the exact PLP app returns 404. Native owner/cross-owner RLS tests therefore remain blocked.
- The shared provider browser is also unauthenticated. Browser space `PLP migration auth verification` (26) was handed to the user: p1 follows GitHub sign-in for the exact Supabase DEV Third-Party Auth page; p2 targets the exact PLP Clerk TEST Supabase integration page. No stored password was read or submitted.
- Minimum next action: authenticate those provider tabs with PLP-owner access and verify the native TEST integration for issuer `https://renewing-colt-76.clerk.accounts.dev` and DEV ref `rlbyswuwtbhssbicgeao`. Then reissue an ordinary token, prove native API acceptance, and only afterwards create isolated owner/cross-owner RLS fixtures. Never simulate claims or use a deprecated JWT template to turn this failure into a pass.
- Production recheck: `pakloginpak.web.id` still points to `dpl_7d9v4trAwaw7UzW6ZfzmpKMrc7as`; PROD has no `plp_app` runtime schema, exactly four passed gates, and both dispatchers still owned by legacy Convex with Supabase sending disabled. This is unchanged-deployment evidence, not a full authenticated production smoke. The old deployment has no Git source metadata exposed by the inspected Vercel response; do not invent its commit SHA.

| DEV runtime migration | Applied version | Authored version |
| --- | --- | --- |
| plp_admin_session_runtime | 20261118152729 | 20261118152632 |
| plp_admin_management_runtime | 20261118153331 | 20261118153125 |
| plp_admin_management_variable_names | 20261118153451 | 20261118153409 |
| plp_admin_login_serialization | 20261118154901 | 20261118154813 |
| plp_admin_credential_retention | 20261119015700 | 20261118155413 |
| plp_settings_runtime | 20261119022151 | 20261119022014 |

The DEV runtime checkpoint is commit `805f000`. Its initial push was rejected because the GitHub OAuth credential lacked `workflow` scope; the supported GitHub CLI refresh subsequently completed. No force push or alternate publication branch was used.

Next executable actions: resolve native Clerk owner access/TPA, prove real owner/cross-owner RLS, integrate replacement auth/settings callers only after their dependent admin reads are ported, then continue rooms/member/tournament services. Complete final live sync, worker parity, browser E2E and rollback rehearsal before any production cutover. Re-run `PLP_ADMIN_FIXTURE_FILE=<private-fixture-file> npm run check:admin-dev-runtime` only against the hard-pinned DEV endpoint; no credentials belong in Git or logs.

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
