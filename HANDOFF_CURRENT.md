# HANDOFF_CURRENT.md

Project context entrypoint for `teamsplitterplp` (Pak Login Pak Team Splitter).

Read this file before starting any new task. Update the **Recent changes** section after every meaningful change.

---

## Current migration and recovery checkpoint — 2026-11-23

This section supersedes the older Convex-first stack and roadmap notes below for current runtime and release status. Those notes remain as migration history and are not evidence of the current deployment.

- Canonical checkout: `/Users/masjak/Developer/teamsplitterplp-hermes-release`, branch `production/plp-canonical`, with unpushed local commits including `20073b3`, `3b3a989`, `c4105bd`, `c9173b8`, and `ba93a45`; prior migration edits remain uncommitted. None of these local changes have been deployed.
- Latest inspected production deployment: Vercel deployment `dpl_26SKWAcUL3nF1oeGE7g8aYQoPkyQ`, READY/Production, aliasing `pakloginpak.web.id` and `www.pakloginpak.web.id`, built from `798cf68997518f217205b3c7026885a722a36a68` (created 2026-11-22 21:40 WIB). The GitHub production branch still points to that commit. Current homepage and `/admin` HTTP requests returned 200; this does not verify authenticated workflows.
- Production is a partial Supabase recovery bridge. The deployed `/admin/*` recovery shell supports login/access lookup and member-verification queue/manual approval. The current PROD `plp-admin` v3 pre-dispatch `productionEnabledOperations` allowlist permits only `loginAdmin`, `getCurrentAdmin`, `getCurrentAdminAccess`, `revokeAdminSession`, `listMemberVerificationQueue`, and `manualApproveMember`; profile-update list/review operations are therefore intentionally returned as 503 before their RPC route runs. This corrects the previous checkpoint's claim that PROD v3 dispatch made those operations reachable. The PROD profile-update RPC and internal SQL function exist, and `service_role` can execute the wrapper, but authorized read/review/persisted readback remains unverified. The member submission failure has not been reproduced with an authorized identity. The full admin CRUD dashboard and many public/member features still use Convex.
- Audited canonical source still contains 191 `anyApi` references and 102 files importing `convex/react`; remaining feature families include rooms, tournaments/brackets, profiles/auth, member database, community, merchandise, notifications, analytics, and storage. Middleware also retains Convex-backed metadata lookup. Convex is therefore still an active runtime dependency.
- Supabase project connectivity was available in the prior checkpoint. In the current execution, DEV and PROD MCP SQL calls return `MCP authentication required. Reconnect to continue using this server`; the local Supabase CLI returns `Access token not provided` and names `supabase login` or `SUPABASE_ACCESS_TOKEN`. This is an execution-session authorization boundary, not evidence that the owner's Supabase account is disconnected. Do not request new credentials or reinstall the integration; reconnect the existing Supabase MCP or authenticate the existing CLI session.
- Latest successful DEV/PROD gate query (2026-11-23 07:50 UTC): 4/11 PASSED (`core_domain_projection`, `raw_snapshot_import`, `r2_file_bytes_verified`, `source_identity_verified`); 7/11 BLOCKED (`all_collections_modeled`, `app_backend_replaced`, `clerk_auth_rls_verified`, `full_e2e_regression_verified`, `hermes_guardian_jobs_verified`, `rollback_plan_verified`, `source_deltas_synced`). The current execution could not refresh SQL because Supabase auth is missing; the user's current independent evidence also reports 4/11. No gate records were changed. The Nov 17 snapshot contains 63,571 documents across 71 collections; post-snapshot deltas remain unverified.
- PROD/DEV migration history: 58/68 migrations applied, respectively; only the `plp-admin` Edge Function is deployed (PROD v3, DEV v10). Supabase PROD has admin/member runtime SQL, but catalog and function presence do not prove end-to-end authorization or workflow success.
- R2 PROD registry contains 137 registered objects (166,028,343 bytes); the last full SHA-256 verification is historical (2026-11-18). Live verification currently covers only seven public landing derivatives. Full private/member/admin upload and download coverage remains unverified. Hermes/Guardian dispatch remains disabled.
- Browser evidence from the production domain: the homepage loaded and its Supabase summary RPC returned 200 with no Convex request observed; `/admin` showed the recovery login shell. No authorized admin or member test identity was used, so login, profile submission, approval, and persisted readback remain unverified.
- Historical DEV auth evidence: the migration checkpoint at `codex/plp-auth-rls` commit `85d2ede` (2026-11-19) records two ordinary Clerk TEST tokens missing `role: authenticated` and a real DEV Data API response of HTTP 401/PGRST301. This points to an incomplete native Clerk Third-Party Auth integration in DEV, but does not prove the production member failure's cause; no Clerk settings were changed and the gate remains blocked.
- Production Supabase MCP is read-only in this session; no local Supabase CLI access token/database password or Cloudflare token is configured. No production database/function/storage change or deployment was made. Do not deploy the local changes until the production Edge handler is deployable and critical release checks pass.
- Clerk configuration was not changed. No production member data or permissions were modified.
- A scoped local commit fixes a Merch editor readback race. Remaining uncommitted recovery work includes route-scoped Convex avoidance, member/admin Supabase adapters, public landing recovery, a staging `/jadwal` adapter, staging-only settings UI, and the guarded settings migration candidate. A further local `plp-admin` candidate change adds per-request correlation IDs and secret-safe upstream failure logs; production `plp-admin` remains v3.
- Verification on this worktree: `npm run typecheck` PASS; full test suite PASS (410 files, 4,368/4,368); `npm run build` PASS; targeted `plp-admin` contract tests PASS (7/7); focused ESLint for the handler/test PASS; previous route smoke PASS (50/50, offline fixture). `check:env-safety` passed earlier in this session. The repository-wide `npm run lint` emitted no output for several minutes and was interrupted; targeted lint of the changed Edge Function and contract test passed.
- Authenticated Vercel CLI 65.11.0 is available in the local npm cache as user `masjaak`; `.vercel/project.json` matches the required `teamsplitterplp` project/team. `vercel pull --environment=production` confirmed all five required `VITE_*` bindings exist but are typed `Secret`; it wrote `[SENSITIVE]` placeholders. `vercel env run` also could not provide `VITE_SUPABASE_URL`. The generated placeholder file was removed and not used; the pre-existing root `.env.production.local` was left untouched. Production build/release remains NOT VERIFIED until those public build bindings are made readable as Config or a safe hosted-build path is used.
- The settings candidate migration currently creates only `plp_app.mabar_settings` and `public.plp_settings_v1` for mabar portal/registration settings. It does not model `merchSettings`, `communitySettings`, `communityInviteSettings`, or `teamCatalogSettings`. Its source-delta gate preflight still blocks application. No PROD or DEV database/function changes occurred in this execution; gate status was not refreshed because the Supabase tools require reconnection.
- Local verification after the Edge Function candidate change: `npm test` PASS (410 files, 4,368/4,368); `npm run typecheck` PASS; `npm run build` PASS in local mode; `npm run check:route-smoke` PASS (50/50 offline-fixture routes, zero runtime errors); targeted ESLint for `plp-admin/handler.ts` and its contract test PASS; `git diff --check` and `check:env-safety` PASS. Full `npm run lint` stalled without output and was interrupted; only focused lint is verified.
- Vercel production environment inventory confirms `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, `VITE_PLP_RUNTIME_ENVIRONMENT`, `VITE_PLP_BACKEND_SOURCE`, and `VITE_CLERK_PUBLISHABLE_KEY` are present but typed `Secret`. Vercel CLI 65.11.0 is authenticated and linked to the correct project; because those values are unreadable, `vercel pull` wrote placeholders and `vercel env run` still failed the production preflight at `VITE_SUPABASE_URL`. The placeholders were removed; no real values were printed or used. Local production build needs those browser-exposed bindings stored as readable Config values or a hosted build with the true values.
- Supabase PROD/DEV tools require existing MCP reconnection; the CLI reports no access token. The latest live gate status was 4/11 at 07:50 UTC, consistent with the user's confirmed 4/11, but no fresh SQL query was possible in this execution. Do not change gates based on local tests.
- `npm run check:public-visual` remains NOT VERIFIED: it timed out waiting for current live Supabase statistics/canonical logo readiness against the local preview artifact without production runtime bindings. It did not change visual baselines. `npm run check:hermes-isolation` is NOT VERIFIED because its required production build stops at the missing local `VITE_SUPABASE_URL`. Full lint was not run. Focused lint for PWA/member and portal/recovery passed with one Fast Refresh warning; ESLint on `MerchEditor.tsx` reports nine Prettier errors at unchanged lines, none on the lifecycle fix.
- No deployment or database/storage writes occurred. Git status remains uncommitted on `production/plp-canonical`; retain all current edits and both existing stashes. Do not report live admin/member recovery or a completed migration from local checks.

### Latest live state refresh — 2026-11-23 01:50 UTC

- Read-only DEV/PROD gate queries still return 4/11 PASSED and 7/11 BLOCKED. Migration lists are 68 DEV and 58 PROD; deployed Edge Function versions remain `plp-admin` DEV v10 and PROD v3. No gate status or note was written.
- Both environments contain `public.plp_public_rooms_v1` with matching public columns and anon/authenticated SELECT grants under RLS. DEV has the table in `supabase_realtime`; PROD does not. PROD has 8 rows from one load at `2026-11-18 10:59:57 UTC`; the newest row `updated_at_ms` is `2026-10-17T16:00:32.408Z`. This is stale schedule data and is not suitable to replace the live `/jadwal` source.
- The separate `public.plp_public_tournament_cards_v1` projection also has only 8 rows and one DEV/PROD load from `2026-11-18`; it is not evidence for current live tournament history or a production `/turnamen` replacement.
- PROD unified logs for `2026-11-22 01:50 UTC` through `2026-11-23 01:50 UTC` show 15 Edge request records: eight POST and seven OPTIONS, all HTTP 200, all for `/rest/v1/rpc/plp_public_landing_summary_v1`. No `plp-admin` Edge call was observed in that window. PostgREST log rows expose only a generic `/` path in this tool, so they cannot establish whether member REST/RPC requests occurred. Six SQL errors were categorized under `mgmt-api`; they do not establish an application workflow failure.
- The local `vercel` executable is absent (`command not found`). GitHub Actions repo secret and variable name lists were empty; the only workflow checks code and does not deploy. This confirms the current session has no production deploy path through these integrations; it does not indicate that the owner's account is disconnected. The attempt to open `/admin` in the shared Playwright browser was refused because that browser is already in use; no page interaction occurred.
- The `supabase_dev_rooms` implementation is staging-only and opt-in. Current DEV/PROD room projections each contain eight snapshot rows: three Archived, one Closed, three Finished, and one Open. The newest row update is 2026-10-17 and the PROD snapshot load is 2026-11-18. Keep production on its current room source until current room deltas are reconciled; do not treat the single stale Open row as live availability.
- The staging room-list adapter uses the DEV-only `supabase_realtime` publication. For exact staging opt-in, RootApp now skips the Convex client/provider on `/jadwal`; every other environment still selects the existing Convex room list. This advances one staging read path, not production cutover or full runtime retirement.

### Latest gate and landing-source refresh — 2026-11-23 02:48 UTC

- Requeried DEV and PROD: the same four gates remain PASSED (`core_domain_projection`, `raw_snapshot_import`, `r2_file_bytes_verified`, `source_identity_verified`) and seven remain BLOCKED. Edge versions remain DEV v10 / PROD v3. No status or evidence fields were changed.
- Read-only catalog inspection of PROD `plp_public_landing_summary_v1()` confirms it is a stable SECURITY DEFINER function with an empty search path. Its payload explicitly reports `sourceSnapshotDate: 2026-11-17` and reads public statistics/tournaments from `plp_domain` snapshot projections. The public RPC returning 200 confirms transport, not freshness of source content.
- PROD has two rows in `plp_public_tournaments_v1`; the separate `plp_public_tournament_cards_v1` has eight rows, loaded 2026-11-18. Do not route `/turnamen` to these snapshot projections as live history.
- A direct Management API SQL call to the public summary function returned SQLSTATE 42501 because the management role lacks function EXECUTE. This is separate from the browser/API path, which returned HTTP 200; do not treat it as a production RPC failure.

### PROD gate and admin-function refresh — 2026-11-23 07:50 UTC

- Re-read `plp_migration.cutover_gates` through the read-only PROD Supabase MCP. Statuses remain 4/11 PASSED (`core_domain_projection`, `raw_snapshot_import`, `r2_file_bytes_verified`, `source_identity_verified`) and 7/11 BLOCKED (`all_collections_modeled`, `app_backend_replaced`, `clerk_auth_rls_verified`, `full_e2e_regression_verified`, `hermes_guardian_jobs_verified`, `rollback_plan_verified`, `source_deltas_synced`). No gate row was changed.
- PROD `plp-admin` remains ACTIVE v3 (`d95ac7b1…` source SHA-256). Its deployed source dispatches `listPendingProfileUpdateRequests` and `reviewProfileUpdateRequest` to `public.plp_member_profile_updates_admin_v1`. PROD catalog inspection confirms that wrapper and `plp_app.member_profile_updates_admin_internal_v1` exist, and `service_role` has EXECUTE on the wrapper. The handler maps uncaught persistence failures to HTTP 503. These source/catalog checks do not verify an authorized admin request or persisted workflow.
- PROD `plp_settings_v1` remains absent; the guarded settings migration is still unapplied. No PROD database or Edge Function write occurred.

### Current execution revalidation — 2026-11-23 09:43 UTC

- The production 503 root cause is the v3 pre-dispatch operation allowlist. The local candidate retains the guard and permits only the existing six recovery operations plus the two profile-update operations with a verified backend RPC; member claims and settings remain blocked in PROD.
- The local candidate now returns an `X-Correlation-ID` on each request and, for unexpected upstream failures, logs only the ID and validated operation. It does not log tokens, request bodies, or raw error messages. Expected 403/400 semantics remain unchanged.
- `scripts/migrations/plp-admin-edge-runtime.test.ts` passes 7/7 for profile-review dispatch, existing manual-approval RPC mapping, disabled claim/settings operations, 403 preservation, malformed request rejection, and redacted 503 correlation logging.
- The full 71-collection/settings source review cannot be completed against live PROD schema in this execution because Supabase MCP and CLI authorization are unavailable. Existing Convex source confirms these settings collections have distinct contracts; do not merge them into a generic `plp_settings_v1` payload.
- Generated `docs/migration/convex-runtime-inventory.json` from current non-test `src` call sites: 191 unique `anyApi` operations, 257 call sites, 80 files, and 37 modules. The file records callers and explicit UNVERIFIED replacement/auth/realtime/test states instead of assuming runtime reachability. The accompanying `convex-runtime-inventory-full.json` also includes typed `api.*` references and registered backend operations (its combined module/operation rows do not retain namespace identity). The graph index is dated 2026-10-09; current-source grep/AST is authoritative for this snapshot.

### Production deploy and source correction — 2026-11-23 10:03 UTC

- Authenticated Vercel CLI inspection shows latest Production deployment `dpl_26SKWAcUL3nF1oeGE7g8aYQoPkyQ`, READY, aliasing both `pakloginpak.web.id` and `www.pakloginpak.web.id`, built from commit `798cf68997518f217205b3c7026885a722a36a68`. GitHub `production/plp-canonical` still points to that same commit. Live homepage and `/admin` return 200; authenticated flows remain unverified.
- Current `src/routes/turnamen.tsx` still calls `anyApi.publicContent.publicTournamentList`. The older note claiming a staging Supabase `/turnamen` adapter is wired was incorrect; the eight-row `plp_public_tournament_cards_v1` snapshot is not wired to this route and is stale.
- The current Convex schema has 70 tables: 66 defined directly in `convex/schema.ts` plus four from imported `convex/tournament_schema.ts`. The 71-row snapshot manifest includes one absent current-schema collection, `hermesRuntimeControl` (2 snapshot documents, raw-only); no current `convex/`, `src/`, or `scripts/` reference to that collection was found. Its final disposition remains UNVERIFIED pending source-owner/delta evidence; do not classify it as archival solely from absence.

### Reused migration evidence and inventories — 2026-11-23

- Reused the read-only migration worktree artifacts rather than recreating them: `docs/migration/plp-collection-parity-71.json` and its Node test pin 71 historical snapshot collections / 63,571 documents, 61 populated and 10 empty; 10 had typed projections and 61 were raw-only at that checkpoint. The manifest lists each collection and `contractStatus` without payload data. The parity and dependency-inventory Node tests now pass 12/12. This is dated snapshot evidence, not a current PROD schema query.
- Added `docs/migration/convex-collection-disposition.json`: it joins the 71-row snapshot manifest to the 70-table current Convex schema and literal `ctx.db.query/insert/replace` references. It identifies one snapshot-only name (`hermesRuntimeControl`, 2 rows) and records provisional roles (41 active-operation candidates, 14 audit/event candidates, 5 configuration candidates, 10 empty-at-snapshot, 1 unclassified). Every `finalDisposition` remains UNVERIFIED; patch/get/delete-by-ID use is not fully attributed, and source deltas/live DB state were not checked.
- The five settings collections each have one snapshot document and `typedTable: null` / `raw_staging_only` in that manifest. The local `plp_settings_v1` migration candidate still covers only `mabarSettings`; the other settings are separate domain contracts and have not been migrated by it.
- The copied AST scanner reports 332 static frontend module/operation pairs across 425 references and 41 modules, 69 collections with literal database-use references, and 507 registered Convex backend operations; one computed Backup Center reference was expanded to its 11 literal export operations. It found zero parse failures. This complements the focused 191-unique-`anyApi` inventory; namespace-collapsed counts include typed `api.*` and should not be added to the 191 count.
- The preserved Nov 21 source comparator reports 0 inserts/updates/deletes across 71 collections and 63,571 documents, but the source was not under an approved write freeze and Convex function calls were unavailable. This does not pass `source_deltas_synced`; the exact control/cutoff proof is still missing.

### Production HTTP probe — 2026-11-23 07:53 UTC

- `https://www.pakloginpak.web.id/` and `/admin` each redirected with HTTP 308 to the canonical non-www host; both final URLs returned HTTP 200. This confirms public route availability only, not authenticated admin/member workflows or data writes.

### Test-timeout investigation — 2026-11-23

- Five serial isolated runs of `convex/pendingMemberAccess.stage42.test.ts` passed (test body 0.72–0.93 s). Five simultaneous copies produced one timeout at 5.04 s and four passes. This supports resource contention under concurrent load.
- The ordinary repository command `npm test` passed with the configured fork pool: 410 files, 4,364/4,364 tests, 90.76 s. The isolated test also passed five serial runs. Only a forced thread-pool diagnostic run timed out; no timeout or assertion was changed.
- The complete suite also passed under the default fork pool with one worker/no file parallelism: `npm test -- --maxWorkers=1 --no-file-parallelism` — 410 files, 4,364/4,364 tests, 574.05 s.
- The release-check single-worker suite initially exposed the Merch editor readback race described above; after the targeted fix it passed all 4,364 tests in 403.65 s.

### Merch editor lifecycle regression — 2026-11-23

- Root cause: the create mutation changes `productId` while retaining the mounted editor, then a reactive readback triggers the existing hydration effect and overwrites the user's latest draft. The subsequent update therefore sent the pre-edit product name.
- Fix: remember the ID created by this mounted editor and skip only that new record's readback hydration. Existing-product hydration remains unchanged. The existing lifecycle test passed 5/5 serial runs, and the complete release-check test suite passed after the fix.

### R2 candidate source audit — 2026-11-23 02:52 UTC

- The existing `codex/plp-r2-media` candidate `plp-media` function serves only active public landing aliases. It validates the private registry mapping, signs a 60-second R2 GET, streams the object, and checks the stored byte count; it does not implement uploads or private member/admin/room media.
- Its README states the function is not deployed and no real R2 request or end-to-end image read was verified. It depends on bucket-scoped Cloudflare read credentials that are not available in this execution session. The live production Worker remains limited to seven public landing derivatives; these candidates do not close the R2 storage gate.

### R2 alias registry refresh — 2026-11-23

- DEV currently has `plp_media_public_lookup_v1`, the `public_media_id` registry column, and seven aliases to still-private R2 objects. PROD has neither the RPC nor the alias column. The candidate media proxy is therefore not deployable to PROD as written; it also does not cover private member/admin uploads.

### DEV admin-settings contract check — 2026-11-23 03:19 UTC

- The authenticated portal-settings SQL contract `public.plp_settings_v1(p_operation text,p_args jsonb)` exists in DEV and is absent from the PROD function catalog. DEV's applied `plp_settings_runtime` migration supports current `mabarSettings` reads and admin-session-protected portal updates; its authorization matches the legacy Convex `requireAdmin` contract (active session), distinct from the `community_settings` capability used for the separate community content form.
- PROD also has no `plp_app.mabar_settings` table; both environments contain exactly one preserved `mabarSettings` compatibility document. The candidate migration refuses to seed it until the source-delta gate is PASSED with evidence.
- Ran `scripts/migrations/test_settings_runtime.sql` against DEV inside its own transaction. Reads, default-row behavior, active-session portal open/close, message validation, and disabled-session denial passed; transaction rollback left zero synthetic admins, sessions, or test portal writes. This is DEV SQL evidence, not UI E2E or PROD evidence.
- Added a staging-only portal settings panel to `/admin/recovery`, with UI tests forwarding maintenance changes through the admin operation; production hides the panel and the local Edge/client production allowlists deny settings operations.
- Added `supabase/migrations/20261123031900_plp_settings_runtime_prod.sql` as a candidate PROD migration. It creates the typed settings table, seeds from the preserved `mabarSettings` compatibility document, and implements the service-only invoker RPC. Its preflight refuses to run until `source_deltas_synced` is PASSED with evidence and exactly one settings document exists. The migration contract test passes 3/3; it has NOT been applied to PROD, where the settings table and RPC are still absent.

## What this app does

Public-form mabar (Mobile Legends 5v5) team splitter + match-bracket tracker.

- **Public homepage** lists all mabar rooms with status pills (Open / Penuh / Berjalan / Tutup / Arsip) and per-status CTAs (Masuk Room / Lihat Roster / Lihat Hasil). Default tab on the homepage is **Open**; users can switch to Selesai / Arsip / Semua.
- **Public room route** (`/room/$roomCode`) shows status, registration form when Open, submitted-state confirmation card with team + final role after Split Team has run, Jadwal Match (collapsed accordion), and Daftar Player grouped by team.
- **Admin route** (`/admin`) uses Admin username/password sessions. Admin creates rooms, edits/invalidates/deletes players, runs **Split Team** + **Acak Ulang** + **Reset Teams**, generates brackets, records match results.

## Stack

- React + TypeScript + TanStack Router (file-based routes in `src/routes/`)
- TailwindCSS for styling, custom `soft-card` / `soft-card-flat` utilities in `src/styles.css`
- Transitional runtime: Supabase Postgres/R2 owns the production landing and recovery routes; Convex still backs the remaining member, room, tournament, admin, and storage routes. See the dated checkpoint above for exact boundaries.
- Clerk remains the authentication provider.
- Vitest — full suite PASS after the latest code change: release-check test step, 410 files, 4,364/4,364. No timeout increase or test weakening was made.
- Vite build, prerendered single page

## Engineering rules — agent_rule.txt

- TDD mandatory: red → green → refactor for every change
- State machines mandatory: explicit states, events, transitions, guards, side effects
- Reject invalid transitions explicitly and test them
- Pure transitions where possible; isolate side effects in services
- Existing tests must stay green; regression test for every bug fix

## Source-of-truth state machines (with tests)

| Concern                                                                   | Module                                                                             | Tests                                           |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- | ----------------------------------------------- |
| Branded team pool + random N selection                                    | `src/lib/branded-teams.ts`                                                         | `branded-teams.test.ts` (15)                    |
| 5v5 splitter contract                                                     | `src/lib/team-splitter.ts`                                                         | `team-splitter.test.ts` (9)                     |
| Re-Split: clear-before-assign                                             | `src/lib/regenerate-assignments.ts`                                                | `regenerate-assignments.test.ts` (6)            |
| Reset Teams: clear players + bracket                                      | `src/lib/reset-teams.ts`                                                           | `reset-teams.test.ts` (5)                       |
| Active-roster 5-player clamp                                              | `src/lib/roster-clamp.ts`                                                          | `roster-clamp.test.ts` (9)                      |
| Single-open accordion                                                     | `src/lib/single-accordion.ts`                                                      | `single-accordion.test.ts` (6)                  |
| Player display hierarchy                                                  | `src/lib/player-display.ts`                                                        | `player-display.test.ts` (16)                   |
| Submitted confirmation states                                             | `src/lib/personal-confirmation.ts`                                                 | `personal-confirmation.test.ts` (11)            |
| Homepage status pill + CTA                                                | `src/lib/room-card-status.ts`                                                      | `room-card-status.test.ts` (8)                  |
| Homepage filter tabs                                                      | `src/lib/room-filter.ts`                                                           | `room-filter.test.ts` (9)                       |
| Share My Team text builder                                                | `src/lib/share-team.ts`                                                            | `share-team.test.ts` (10)                       |
| Copy Team Lineup text builder                                             | `src/lib/share-team-lineup.ts`                                                     | `share-team-lineup.test.ts` (12)                |
| Player operational status (Batal / No-show / promote)                     | `src/lib/player-status.ts`                                                         | `player-status.test.ts` (14)                    |
| Restore-overflow + Promote-overflow guard (server-side)                   | `convex/active_team_guard.ts`                                                      | `convex/active_team_guard.test.ts` (18)         |
| Viewer timezone detection (browser → WIB/WITA/WIT)                        | `src/lib/viewer-tz.ts`                                                             | `viewer-tz.test.ts` (10)                        |
| Time-only schedule formatter (HH.MM TZ)                                   | `convex/roomTime.ts` (`formatTimeInTz`)                                            | `roomTime-format-time.test.ts` (8)              |
| Room health check (pre-mabar admin sanity)                                | `src/lib/room-health-check.ts`                                                     | `room-health-check.test.ts` (15)                |
| Admin session label (localStorage, NOT auth)                              | `src/lib/admin-session.ts`                                                         | `admin-session.test.ts` (11)                    |
| Audit log line formatter (time · actor · action · target)                 | `src/lib/audit-log-format.ts`                                                      | `audit-log-format.test.ts` (6)                  |
| Full MLBB rank ladder + safe `rankWeight` for legacy values               | `src/lib/players.ts` (`RANKS`, `rankWeight`)                                       | `rank-ladder.test.ts` (9)                       |
| Optional player Mood ("Mood malam ini") + server validator                | `convex/mood.ts` (re-exported via `src/lib/mood.ts`)                               | `mood.test.ts` (8)                              |
| In-joke special player flavor (Pablo Honey, El Jumawa)                    | `src/lib/special-player-flavor.ts`                                                 | `special-player-flavor.test.ts` (14)            |
| Typed-confirmation gate for destructive room delete                       | `src/lib/room-delete-confirm.ts`                                                   | `room-delete-confirm.test.ts` (9)               |
| Bracket node view derivation (List + Bracket views)                       | `src/lib/bracket-node-view.ts`                                                     | `bracket-node-view.test.ts` (10)                |
| Bracket public display gate (hidden / draft / active / finished)          | `src/lib/bracket-public-display.ts`                                                | `bracket-public-display.test.ts` (9)            |
| Manual team pool persistence (per-room localStorage)                      | `src/lib/manual-pool-store.ts`                                                     | `manual-pool-store.test.ts` (17)                |
| Team name validator (length / control-char / type — shared client+server) | `src/lib/team-name-validation.ts`                                                  | `team-name-validation.test.ts` (14)             |
| Tournament Builder mutation guards (assignTeamToSlot, startTournament)    | `convex/tournament_builder_guards.ts`                                              | `convex/tournament_builder_guards.test.ts` (20) |
| Empty bracket-slot label (TBD / Pemenang Match N / Menunggu pemenang)     | `src/lib/bracket-slot-label.ts`                                                    | `bracket-slot-label.test.ts` (6)                |
| Dummy team names generator (admin "Isi Dummy Team" preview)               | `src/lib/dummy-team-names.ts`                                                      | `dummy-team-names.test.ts` (9)                  |
| Team registration quota (max 4 squads per room — shared client+server)    | `src/lib/team-registration-quota.ts`                                               | `team-registration-quota.test.ts` (10)          |
| Cover-fit canvas geometry (OG image compressor target frame)              | `src/lib/cover-fit.ts`                                                             | `cover-fit.test.ts` (9)                         |
| Rebuild SplitResult from persisted player rows (refresh-safe)             | `src/lib/derive-split-result.ts`                                                   | `derive-split-result.test.ts` (10)              |
| Pair bracket matches by `nextMatchId` for connector rendering             | `src/lib/bracket-pairs.ts`                                                         | `bracket-pairs.test.ts` (9)                     |
| Single-elimination bracket builder (full tree, play-in + byes)            | `convex/single_elim_builder.ts` (re-exported via `src/lib/single-elim-builder.ts`) | `single-elim-builder.test.ts` (10)              |
| Detect legacy / casual single-round bracket data                          | `src/lib/legacy-bracket.ts`                                                        | `legacy-bracket.test.ts` (5)                    |
| Substitute Pemain validator (Ganti Pemain admin flow)                     | `convex/substitute_guard.ts`                                                       | `convex/substitute_guard.test.ts` (12)          |
| Move Player validator (Pindah Team admin flow)                            | `convex/move_player_guard.ts`                                                      | `convex/move_player_guard.test.ts` (9)          |
| Swap Match Team validator (admin pre-match correction)                    | `convex/swap_match_team_guard.ts`                                                  | `convex/swap_match_team_guard.test.ts` (11)     |
| MVP candidate filter                                                      | `src/lib/mvp-candidates.ts`                                                        | `mvp-candidates.test.ts` (8)                    |
| Player Card result derivation                                             | `src/lib/player-match-result.ts`                                                   | `player-match-result.test.ts` (15)              |
| Copy Match Schedule text builder                                          | `src/lib/share-match-schedule.ts`                                                  | `share-match-schedule.test.ts` (10)             |
| Player card quote bank + role-pooled selector                             | `src/lib/share-quote-bank.ts`                                                      | `share-quote-bank.test.ts` (15)                 |
| Download share-card filename                                              | `src/lib/share-card-filename.ts`                                                   | `share-card-filename.test.ts` (11)              |

## Hard invariants (do not break)

- **5v5**: `splitTeams()` always produces teams of exactly 5 slots; `regenerateTeamAssignments` clears stale `teamName` before writing new ones; `clampActiveRoster` is the rendering safety net. **Server-side** capacity guards now also block restore (`updatePlayer`) and promote (`promotePlayerToTeam`) Convex mutations from creating a 6-active-player team — see `convex/active_team_guard.ts`.
- **Splitter ONLY runs on explicit admin click** (`Split Team` / `Acak Ulang`). After persistence, `players.team_name` + `players.assigned_role` are the source of truth. On admin-page refresh / room switch, the local "Hasil Split Team" view is **rebuilt** from those persisted fields via `deriveSplitResultFromPlayers` (no randomization). Reset Teams clears the persisted fields explicitly. The public room route reads `team_name` directly — never calls the splitter.
- **Reset Teams clears bracket**: `resetTeamsForRoom` calls both `clearTeamAssignmentsForRoom` AND `resetBracket`. A previous regression had only the first running, so old bracket names persisted forever.
- **Random branded selection on every Split / Reshuffle**: `pickRandomBrandedTeams(N)`. Never `BRANDED_TEAMS.slice(0, N)`.
- **Nickname-primary**: `getDisplayName` returns nickname first; `getDisplayRole` returns assigned > main > secondary; never `Main / Secondary` after split.
- **Logos only at team-level**: collapsed match row, expanded roster team header (when shown), Daftar Player team accordion header, admin team-result card. Never on player rows.
- **No "5 player vs 5 player"** on collapsed match cards. Always 5v5 implicit.
- **Submission lock** is per-room: `plp-submitted-room-<code>-<roomId>`. Convex `submitPlayerToRoom` enforces room-scoped nickname dedupe (case + whitespace normalized).
- **Edge OG middleware** at `middleware.ts` (repo root) injects room-specific `<title>` / `og:title` / `og:description` / `og:url` / `twitter:title` / `twitter:description` for `/room/:roomCode` requests. Verified in production via `curl -s -A "WhatsApp/2.0" "https://teamsplitterplp.vercel.app/room/<code>" | grep -oE '<title>[^<]*</title>\|og:(title\|description\|url)" content="[^"]*"'` — returns room-specific copy. Requires server-side env var `CONVEX_URL` on Vercel (NOT `VITE_CONVEX_URL`, which only exists in the browser bundle). Failure mode: returns the unmodified shell. **Diagnostic headers** on every middleware response: `x-plp-og: room | fallback` and (on fallback) `x-plp-og-reason: missing-env | room-not-found | convex-error` — visible via `curl -i`. **og:image stays global** (`/og-image.png`) by Phase 1 design; per-room OG image generation is out of scope for v1. **WhatsApp / Discord cache** the preview for ~7 days; if a stale preview persists after a deploy, append `?v=2` (or any new query param) to the room URL once when sharing — the middleware ignores query strings and still emits the canonical `og:url` without the buster.
- **Historical pre-migration Convex release procedure (superseded):** the old client required manual `npx convex deploy --yes` before Vercel rebuilt the frontend. Do not use that procedure for Supabase-owned routes. The current production build must pass `scripts/vercel-build-environment.mjs` and bind to Supabase PROD; production Edge/database writes still require a verified deploy path.
- **Use `<SoftSelect>` for every admin dropdown.** Native `<select>` cannot fully style its OPENED menu (Safari / Firefox / Chrome each draw their own OS picker), which breaks the soft-card visual language. The shared component lives at `src/components/ui/soft-select.tsx` — Radix-Select-backed, fully-styled trigger AND popover content. Compact `size="sm"` variant is the canonical inline picker for admin player rows. `tone="destructive"` for excluded statuses. Radix Select disallows `value=""` items — use a sentinel like `"__clear__"` or pass `value={undefined}` for placeholder state. The earlier `AppSelect` (native-select-with-styled-trigger) was a partial fix and has been removed.

## Convex schema fields that matter

- `players.teamName?: string` — set by Split Team, cleared by Reset Teams
- `players.assignedRole?: string` — final role chosen by the splitter
- `bracketMatches.teamAName / teamBName / winnerTeamName / etc.` — written when bracket is generated, cleared by Reset Teams via `resetBracket`

## Recent changes (newest first — keep ≤ 10 entries)

- **`(working tree, 2026-11-23)`** — Verified the current READY Vercel production deployment and canonical domain responses; remote production branch is unchanged at `798cf689`. Corrected the stale `/turnamen` Supabase claim: its current route still calls Convex. Current schema has 70 tables (66 direct plus 4 tournament tables) versus 71 historical source collections; `hermesRuntimeControl` is snapshot-only in the local source view and remains UNVERIFIED.

- **`(working tree, 2026-11-23)`** — Reused the preserved 71-collection parity manifest and AST dependency inventory in canonical, with tests. Added a source-callsite matrix for 191 unique frontend `anyApi` operations (257 call sites across 80 files/37 modules), a broader typed/API/backend scan, and a 71-row collection usage/disposition overlay. Candidate roles are provisional; every final collection disposition remains UNVERIFIED.

- **`(working tree, 2026-11-23)`** — Confirmed PROD `plp-admin` v3's six-operation production allowlist is the source of 503 responses for profile-update review; local candidate keeps the guard and enables only the two profile-review operations backed by the existing `member_review` RPC. Added correlation IDs and secret-safe infrastructure failure logs with contract coverage. Vercel CLI is authenticated and linked, but required `VITE_*` values are typed Secret and unreadable to local builds; Supabase MCP/CLI authorization requires reconnect. No database write or deployment occurred.

- **`(working tree, 2026-11-23)`** — Production recovery and gate checkpoint. Added production profile-update review UI/handler source with production-only operation allowlisting and approve/reject UI coverage. Added a staging-only portal-settings panel using the deployed DEV RPC, plus an unapplied PROD settings migration guarded by the source-delta gate. Ported the staging `/jadwal` Supabase/Realtime path and moved the PWA `/app-launch` profile gate to the Clerk+Supabase owner-read adapter under Supabase core flags; both bypass Convex only in those explicit runtimes. Removed Convex client startup from static `/faq`, `/upcoming-event`, and `/spa-shell` paths. Added offline-only landing-media fixtures and a fail-closed production Vercel binding guard. See the dated checkpoint above for evidence, current gate statuses, deployment reference, and unresolved verification.

- **`(working tree)`** — Removed two unreferenced `" 2"` merge-artifact copies that made the admin mutation guard and client error-handling scan inspect dead code. Full suite: 3,037 tests pass; production build and 36-route browser smoke pass.

- **`(this commit)`** — **Phase 4a: Add to Calendar (URL + ICS, no OAuth)**. Pure helpers `src/lib/calendar.ts` + 15 tests in `calendar.test.ts` (formatDateForCalendar UTC string, resolveEndAt with 4h default, buildGoogleCalendarUrl `?action=TEMPLATE`, buildIcsContent RFC 5545 compliant with CRLF + escape + folding, downloadIcs blob). `<AddToCalendarButton>` component (3 variants: primary/ghost/icon) with dropdown popup offering Google Calendar (new tab pre-filled URL) + Apple/Outlook (.ics download). Wired on `/room/$roomCode` (after RsvpCard, ghost variant) and `/jadwal` row icon variant with `e.stopPropagation()` wrapper to avoid Link nav. **Phase 4b (full Google Calendar OAuth + auto-sync) on HOLD** — needs user setup of Google Cloud Console (1-2 hrs) + Convex+Clerk JWT integration first. Phase 4a covers 95% of community value (works on Apple/Outlook/Samsung too) without external prep. 675 tests pass.

- **`(prev)`** — **Phase 3: Tournament RSVP / Availability**. Schema additive `tournamentResponses(clerkUserId, roomId, response: yes|no|maybe, note?, timestamps)` with indexes by_clerkUserId_roomId + by_roomId. `convex/tournamentResponses.ts`: 3 public queries (getMyResponse, summarizeResponses, listResponsesForRoom with profile join) + 2 mutations (setMyResponse upsert, clearMyResponse). PUBLIC_BY_DESIGN allowlist updated. Frontend: `<RsvpCard>` member-side at `/room/$roomCode` (3 buttons + optional 200-char note + live summary), `<RsvpSummaryAdmin>` admin-side at `/admin/bracket/$roomCode` header (compact pills + expandable detail list with nickname/role/rank/note). Hidden for guests (component returns null when !user).

- **`(prev)`** — **Phase 2: Profile system + Mobile shell + PWA**. Schema additive `profiles(clerkUserId, whatsappName, ingameNickname [unique], mobileLegendId, mainRole, secondaryRole?, currentRank, participationStatus, allowNotifications, calendarConnected, registrationMode, avatar?, timestamps)`. `convex/profiles.ts`: getMyProfile, checkNicknameAvailable, createProfile, updateProfile. `<SignedInWithProfileGate>` redirects to `/complete-profile` if profile null. `/profile` view+edit shared `<ProfileForm>` with `<SoftSelect>` (Radix-Select-backed, NONE_VALUE sentinel for empty). **Avatar overlap-card style**: profile.tsx redesigned with `<UserButton>` (96-112px) absolutely-positioned poking 50% above card top edge + small pencil overlay (28px) at bottom-right (matches user-provided ID-badge ref). 3-stat pills (rank/role/member-since) inside card. `<MobileShell>` 5-tab bottom nav (Home/Jadwal/Map/History/Profil) with safe-area iOS notch padding. Stub routes `/jadwal` `/map` `/history`. PWA: manifest.webmanifest with cream `#F8F7F4` theme + bg, icons composited via Python+PIL (logo on cream square, no transparent corners → iOS no white frame), apple-touch-startup meta, manual `public/sw.js` (now v5 — cache-first hashed assets, network-first HTML, stale-while-revalidate other GET). `<PlpSplash>` boot splash with logo pop animation (700ms cubic-bezier 0.34,1.56) + tagline "Mabar dulu, kantor mah urusan nanti" + Pak Login Pak wordmark. **Single splash render path** (combined `!useAuth().isLoaded || !bootHoldElapsed` — was bug: dual ClerkLoading/timer → animation re-trigger). Splash min hold 800ms (down from 1.8s) for faster perceived boot. Resource hints (preconnect Clerk + Google Fonts, dns-prefetch Convex). **Poppins font** replacing Inter globally.

- **`(prev)`** — **Phase 1: Clerk authentication + Staging environment**. Branch `staging` from main (auto-deploys to `staging-teamsplitterplp.vercel.app`). Convex preview deployment `hardy-panther-832` (separate from prod `mellow-ermine-742`). Vercel env scoped: VITE*CONVEX_URL Production→mellow-ermine-742, Preview/staging→hardy-panther-832 (Sensitive=OFF for VITE* inline). Clerk `@clerk/tanstack-react-start` installed, app_3E5G2PzXg65ShKIakIn0z2rSf6E. ClerkProvider in `<body>`. Path-based detection for `/sign-up` (uses `<Show when="signed-in">`/`<Show when="signed-out">` not SignedIn). SSO callback hash overlay `<PlpLoadingScreen>` during OAuth handshake. CSP updated (clerk.accounts.dev, clerk.com, challenges.cloudflare.com Turnstile, accounts.google.com, github.com + 'unsafe-eval' for Clerk SDK). Standalone /sign-in /sign-up route files removed (Clerk handles via hash routing). `STAGING.md` doc added.

- **`(prev)`** — **Home tab + Community Settings (Phase 2 supporting)**. Schema additive `communitySettings` singleton (heroImageStorageId, introText, sosmedLinks array of {platform,username,url}, adminWhatsappNumber, championPhotoStorageId, championTeamName, championCaption). `convex/community.ts`: getCommunitySettings (public Q resolves storage IDs to URLs) + 5 admin mutations. `<HomeTab>` at `/` (root): hero greeting w/ admin banner, "Apa itu PLP" intro card with 3 stats, Tournament CTA → /jadwal, 5 sosmed cards (Discord/Instagram/Threads/YouTube/TikTok all @pakloginpak default with brand-colored inline SVG icons), Champion showcase placeholder, Quick actions (Update Profil, Lapor Admin via WhatsApp). Old Landing rooms list moved to `/jadwal` with full filter tabs preserved. Admin route `/admin/community` with hero+champion image upload, intro text editor, sosmed link inputs per platform, WhatsApp number validator. Default content draft when settings null.

- **`(prev)`** — **Hybrid security hardening** (3 phases A/B/C, completed earlier). `adminSessions`, `requireAdmin(ctx, adminToken)`, username/password login, sessionStorage 12h tokens, `useAdminMutation`, and capability guards are established. Admin sub-routes use shared `<AdminLoginGate>` and `getCurrentAdmin` resolves the linked Admin reactively. Admin provisioning now uses Superadmin-generated one-time invitation PINs.

- **`(prev)`** — **Geocode cache TTL + lazy xlsx**. Pure helpers `evaluatePinAttemptRateLimit` and `evaluateGeocodeFreshness`, 90 days for hits, 7 days for misses, auto-migrate v1→v2, negative-result caching. `admin_.distribution.tsx` lazy-loads xlsx via dynamic import in upload handler — saved ~300KB on first paint of `/admin/distribution`.

- **`(prev)`** — **Bracket UI: Auto vs Manual scheduling toggle (per-room localStorage, default manual)**. `autoRescheduleIfNeeded` with diff-filter to avoid redundant `setMatchTimesBulk`. Calendar input hidden in Auto mode. `<TeamLineupSheet>` mobile bottom drawer with onClose ref pattern. Accordion `onKeyDown` guard against bubbled keyboard from nested team buttons. Lineup feature wired on /admin/bracket, /room/:code/bracket, /room/:code.

- **`(prev)`** — **Portal maintenance toggle (Hybrid C)**. portalStatus/portalMessage/portalSubtext on mabarSettings. `setPortalStatus` admin-gated. Defense-in-depth in `submitPlayerToRoom`/`submitTeamToRoom`. `<PortalGate>` overlays homepage + /room/:code. Bracket/map/team-detail stay open. Admin toggle card with red/green semantics.

- **`(prev)`** — **Bracket Match dedicated route** at `/admin/bracket/$roomCode` with shared Admin session auth, reactive room+players, derived splitResult+brandedSelection. Replaced inline `<BracketSection>` on /admin with `<BracketMatchCta>` reactive state badge. Bracket Match link in admin nav. Fixed pre-existing setUnlocked bug via Dashboard onLogout prop.

## Roadmap state

- ✅ **Phase 1** — Clerk auth + Staging
- ✅ **Phase 2** — Profile system + Mobile shell + PWA + Home/Sosmed/Champion + Community Settings
- ✅ **Phase 3** — Tournament Availability / RSVP
- ✅ **Phase 4a** — Add to Calendar (URL + ICS)
- 🟡 **Phase 4b** — Google Calendar OAuth auto-sync (ON HOLD)
  - **Why hold**: needs (1) Google Cloud Console setup from user (~1-2 hrs prep), (2) Convex+Clerk JWT integration for secure backend access to OAuth tokens. Phase 4a covers 95% of community value cross-platform.
  - **Resume trigger**: when admin needs to broadcast time changes and wants Google Calendar entries to auto-update for opted-in members. Or when Convex+Clerk JWT is set up for production rollout.
  - **Estimated work**: 1-2 hrs user prep (Cloud Console + OAuth Client) + 4-6 hrs implementation (token storage, sync engine, opt-in flow, fan-out cron)
- ⬜ **Phase 5** — Push Notifications (OneSignal — needs user OneSignal account)
- ⬜ **Phase 6** — Dashboard widgets integration (internal-only)
- ⬜ **Phase 7** — Roster lock extend
- ⬜ **Phase 8** — Match attendance (needs Phase 5)
- ⬜ **Phase 9** — Achievement badges improvement
- ⬜ **Phase 10** — DB expansion (partial — profiles done; teams, attendance, calendarEvents queued)

## Definition of Done for any task

- agent_rule.txt followed (TDD red→green, state machine documented)
- Tests added first; existing tests stay green
- `npm run typecheck` clean
- `npm run build` green
- Convex schema only changed additively (existing rows still validate)
- No data migration without explicit user approval
- Update **Recent changes** in this file
- Do NOT push (`git push`) without explicit user approval
