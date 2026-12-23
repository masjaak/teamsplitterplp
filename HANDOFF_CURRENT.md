# HANDOFF_CURRENT.md

## Member registration loop fixed (2026-12-23) — branch only, NOT DEPLOYED

- Root cause of "daftar tapi muter-muter": `/complete-profile` treated a loading profile as "redirect" and
  bounced every new member to `/home` and back. Confirmed in the live bundle and reproduced against the
  real runtime handler on a local Postgres (1,351 navigations in 12 s; 4 after the fix).
- Second cause: failed or hung first reads never left the loading screen. See "Registration loop and
  loading states" in `docs/architecture/application-shell.md`.
- Also fixed: unreachable merch detail/checkout/order pages, `needs_review` home, solo registration
  blocker shown up front, deadlines without a timezone.
- Frontend and Vercel runtime (`supabase/runtime`, `convex/`) changed together; no schema or data change.
- Not verified here: real Clerk sign-up, macOS-only route smoke, public visual check, production deploy.

## P0 recovery implementation status (2026-12-06)

Status: candidate code is ready for review. The live Neon cutover remains blocked until production data is imported and the pooled Neon URL is available.

- The Neon runtime route uses the registered Convex-compatible Admin handlers. The parity test covers Admin login and access, settings, member verification, manual approval, profile updates, member claims, squad review, tournament stage activation, matchday scheduling, score edits, broadcast selection, and audit logs.
- Startup DDL creates the document store, Admin credential and session tables, settings stores, and their lookup indexes idempotently. The bootstrap helper creates one superadmin only when no Admin account exists.
- The browser runtime exposes `healthy`, `degraded`, and `quota_blocked` status. It keeps watched queries unresolved after transport failures, holds the 402 breaker until an explicit retry, and does not issue network retries while the breaker is open.
- Neon builds route `/admin/recovery` to the canonical member verification route. The recovery alias no longer intercepts Neon Admin traffic.
- The Hermes bridge stores group messages, member cache records, and heartbeat state in `~/.hermes/hermes.db`. The scheduled summary reads messages from that database, writes summary outcomes to the local ledger, and removes messages older than 48 hours after a completed summary. Run the member-cache sync command only after the initial data import and after Admin approvals.
- Supabase compatibility remains for staging and older builds. Production Admin calls use Neon only when Vercel selects `VITE_PLP_BACKEND_SOURCE=vercel_neon` and `VITE_PLP_RUNTIME_URL=/api/plp-runtime`.
- The PLP worktree has no Neon endpoint or imported production dataset. I did not change Vercel environment variables or deploy. The existing local Hermes checkout also contains unrelated uncommitted changes, so keep its new local files out of the PLP commit.

### Neon production setup

1. Import the production PLP data into Neon and verify profiles, squads, tournaments, Admin accounts, and audit history before routing production traffic.
2. From the canonical PLP checkout, confirm the Vercel project and team from `docs/architecture/admin-contracts.md`. Add these production environment variables in that project:

   - `RUNTIME_DATABASE_URL`: the pooled Neon connection string. Keep this server-only.
   - `PLP_CLERK_JWT_ISSUER`: the production Clerk JWT issuer. Keep this server-only.
   - `VITE_PLP_RUNTIME_URL`: `/api/plp-runtime`.
   - `VITE_PLP_BACKEND_SOURCE`: `vercel_neon`.
   - `VITE_PLP_RUNTIME_ENVIRONMENT`: `production`.
   - `VITE_PLP_CONVEX_RUNTIME`: `enabled`.

   Run these commands from the linked canonical project and confirm the team and project before entering values:

   ```sh
   vercel env add RUNTIME_DATABASE_URL production
   vercel env add PLP_CLERK_JWT_ISSUER production
   vercel env add VITE_PLP_RUNTIME_URL production
   vercel env add VITE_PLP_BACKEND_SOURCE production
   vercel env add VITE_PLP_RUNTIME_ENVIRONMENT production
   vercel env add VITE_PLP_CONVEX_RUNTIME production
   ```

   Enter the pooled Neon URL for `RUNTIME_DATABASE_URL`, the issuer for `PLP_CLERK_JWT_ISSUER`, `/api/plp-runtime` for `VITE_PLP_RUNTIME_URL`, `vercel_neon` for `VITE_PLP_BACKEND_SOURCE`, `production` for `VITE_PLP_RUNTIME_ENVIRONMENT`, and `enabled` for `VITE_PLP_CONVEX_RUNTIME`. Paste secret values at the CLI prompt. Do not put database credentials in `VITE_` variables or repository files.
3. If the imported database has no Admin accounts, set `RUNTIME_DATABASE_URL`, `NEON_BOOTSTRAP_ADMIN_USERNAME`, and `NEON_BOOTSTRAP_ADMIN_PASSWORD` in a secure local shell. Run `node scripts/bootstrap-neon-admin.mjs` once. The script creates the owner account only when `plp_app.admins` is empty. Use the imported owner account when Admin rows already exist.
4. Validate the selected runtime before deploying:

   ```sh
   RELEASE_SCOPE=ADMIN_FEATURE_FIX \
   VITE_PLP_RUNTIME_URL=/api/plp-runtime \
   VITE_PLP_BACKEND_SOURCE=vercel_neon \
   VITE_PLP_CONVEX_RUNTIME=enabled \
   npm run release:check
   ```

5. Deploy only after the imported data, owner login, Admin workflows, and release gate pass. This task does not authorize production deployment.

### Hermes local setup

1. Set `HERMES_CONVEX_URL` to `https://pakloginpak.web.id/api/plp-runtime` and set `HERMES_HEARTBEAT_SECRET` from the configured secret store.
2. Run `node scripts/whatsapp-bridge/plp_member_cache_sync.mjs` from the Hermes agent checkout after the initial PLP data import. Run it again after an Admin approval. The sync action backfills the normalized phone index before it exports the complete cache. It refuses an incomplete snapshot and preserves the previous cache.
3. Keep the Hermes agent on the Node version supported by its `.nvmrc`. Node reports `node:sqlite` as experimental, so verify the SQLite bridge test after Node upgrades.

## P0 Supabase egress emergency runtime cutover — CANDIDATE / CUTOVER BLOCKED (2026-12-05)
- Starting PROD runtime v34 on branch 6e8550c. Supabase organization Usage page showed services restricted until 04 Jan 2027 and uncached egress 11.87 GB / 5 GB included for 04 Dec to 04 Jan, cached egress 0.00 GB. 04 Dec all projects: Shared Pooler 11.022 GB (99.7%), Functions 21.146 MB, Realtime 9.609 MB, PostgREST 324.558 KB. PROD: pooler 7.331 GB, Functions 20.536 MB, Realtime 9.609 MB, PostgREST 313.743 KB. DEV: pooler 3.691 GB, Functions 624.425 KB, PostgREST 10.814 KB.
- Previous-cycle daily peaks: 30 Nov all-project egress 40.3 GB; PROD pooler 38.355 GB, DEV pooler 1.46 GB. PROD pooler 01 Dec 6.405 GB, 02 Dec 7.7 GB, 03 Dec 8.35 GB. These are daily chart values, not a prior-cycle aggregate.
- pg_stat_statements is cumulative since Nov 17: full collection scan 833,173 calls / 348,777,272 rows / 112.42 ms mean; containment 18,035 / 11,377,297 / 14.49 ms; ordered query 5,080 / 5,791,992 / 345.47 ms; another containment query 927,729 / 4,674,839 / 0.89 ms. Two samples 56 seconds apart showed zero delta for those query ids while the service was restricted. This is not a representative workload delta.
- Existing 6e8550c already provides SQL filter/count/order/keyset pushdown, normalized Hermes phone lookup, presence throttling, and quota 402 circuit breaker. Candidate code adds a shared Web Request runtime handler, Vercel Node /api/plp-runtime adapter, pooled postgres max=1, cold-start Neon schema/index creation, writable Neon Admin session storage, initial superadmin bootstrap CLI, reversible VITE_PLP_RUNTIME_URL, landing runtime routing, and query/row/payload/response metrics. Targeted 9 suites: 76/76 PASS; typecheck PASS; local Vercel build PASS. Vercel Build Output confirmed only api/plp-runtime.func is exposed. Local Vercel POST with no DB URL returned HTTP 503 and the configuration envelope.
- Admin sign-in uses the existing auth.login runtime action. Neon bootstrap creates a superadmin with PBKDF2 credentials and access; auth-session table writes are enabled only for the Neon serverless adapter. Supabase runtime keeps admin auth storage read-only. Matchday/result Admin mutations remain in the existing runtime handlers. This 2026-12-05 checkpoint did not yet migrate the remaining plp-admin RPC-only operations.
- **Live cutover not performed.** Canonical Vercel production environment was rechecked and has no RUNTIME_DATABASE_URL or VITE_PLP_RUNTIME_URL. No Neon endpoint or imported production dataset is available in this session. A fresh empty Neon database would lose profiles, squads, tournaments, audit history, and current admin accounts unless migrated. Do not set production VITE_PLP_RUNTIME_URL or deploy this candidate until a Neon pooled URL, data migration, and first-admin bootstrap are ready.
- After provisioning: set server-only RUNTIME_DATABASE_URL to Neon's pooled endpoint, server-only PLP_CLERK_JWT_ISSUER, and existing media/scheduler secrets if used; set public VITE_PLP_RUNTIME_URL=/api/plp-runtime, VITE_PLP_BACKEND_SOURCE=vercel_neon, VITE_PLP_RUNTIME_ENVIRONMENT=production. Run scripts/bootstrap-neon-admin.mjs once with NEON_BOOTSTRAP_ADMIN_USERNAME/PASSWORD while Neon has zero Admin rows. Hermes endpoint becomes https://pakloginpak.web.id/api/plp-runtime with the existing service-side POST envelopes for hermesOnboarding:lookupMember and hermesOps:heartbeat.
- Cost check: Neon Free currently includes 5 GB egress/month, while Supabase PROD pooler alone reached 38.355 GB in one day in the prior cycle and 7.331 GB on 04 Dec. At comparable traffic, the requested <4 GB per cycle goal needs far more reduction than 80%; no post-cutover usage or zero-cost claim is verified.

## P0 Supabase egress emergency cutover: CANDIDATE / CUTOVER BLOCKED (2026-12-05)
- Starting state: canonical branch at 6e8550c, PROD plp-runtime v34 ACTIVE; organization Usage dashboard confirms all projects are restricted by Free Plan uncached egress. Current cycle 04 Dec 2026 to 04 Jan 2027: 11.87 GB total uncached egress vs 5 GB, 6.87 GB over, cached egress 0.00 GB. Daily 04 Dec all-project breakdown: Shared Pooler 11.022 GB (99.7%), Functions 21.146 MB, Realtime 9.609 MB, PostgREST 324.558 KB. PROD project: pooler 7.331 GB (99.6%), Functions 20.536 MB, Realtime 9.609 MB, PostgREST 313.743 KB. DEV: pooler 3.691 GB (~100%), Functions 624.425 KB, PostgREST 10.814 KB.
- Previous cycle dashboard daily samples: 30 Nov all projects 40.3 GB egress, PROD Shared Pooler 38.355 GB (98.8%) and DEV Shared Pooler 1.46 GB (99.6%). Later daily PROD pooler samples: 01 Dec 6.405 GB, 02 Dec 7.7 GB, 03 Dec 8.35 GB. The prior-cycle chart exposed daily values, not a reliable prior-cycle aggregate total.
- pg_stat_statements baseline is cumulative since Nov 17: collection full scan query 833,173 calls / 348,777,272 rows / 112.42 ms mean; containment query 18,035 / 11,377,297 / 14.49 ms; ordered bounded query 5,080 / 5,791,992 / 345.47 ms; another containment query 927,729 / 4,674,839 / 0.89 ms. Two snapshots 56 seconds apart showed zero delta on these top queries because PROD was quota-restricted and idle. Do not claim a production before/after reduction from this interval.
- Existing commit already implements SQL equality/filter/count/ordered keyset pushdown, Hermes whatsappPhoneNormalized indexed lookup/backfill, 15-minute unchanged presence no-op, approximate payload counters, and 402 circuit breaker. New candidate adds shared Vercel Node handler, pooled postgres max 1 and short idle/connection limits, idempotent Neon schema and GIN/order/phone indexes, Admin auth storage mapping and one-time bootstrap CLI, /api/plp-runtime, reversible VITE_PLP_RUNTIME_URL, runtime-aware landing reads, and operation metrics including response bytes.
- Verification so far: focused 9-file suite 76/76 PASS; typecheck and Convex API contract PASS; local npm run build PASS; Vercel production build with VITE_PLP_RUNTIME_URL=/api/plp-runtime and VITE_PLP_BACKEND_SOURCE=vercel_neon PASS. Local Vercel dev POST to /api/plp-runtime correctly returned the configuration 503 while RUNTIME_DATABASE_URL was absent. Build Output API initially exposed helpers as separate functions; shared files/tests were moved to server/, rebuilt, and the output now includes only api/plp-runtime.func.
- **No live Neon cutover performed.** Canonical Vercel production env inventory has no RUNTIME_DATABASE_URL or VITE_PLP_RUNTIME_URL. There is no verified Neon database connection in this session, no imported production dataset, and no verified plp-admin RPC migration. The serverless endpoint can start a fresh document store and bootstrap one superadmin, but an empty store has no profiles, squads, tournament schedule, or member data; the existing plp-admin Supabase RPC workflows (including manual approval) are not migrated. Do not set production runtime routing or deploy this candidate until a provisioned Neon pooled URL, data migration/bootstrap plan, and Admin RPC parity are available.
- Hermes endpoint after cutover: https://pakloginpak.web.id/api/plp-runtime, POST {kind:"action",path:"hermesOnboarding:lookupMember",args:{secret,phone}} and {kind:"action",path:"hermesOps:heartbeat",args:{secret,...}}. The same server-side Hermes secrets remain in process environment; do not place them in VITE variables or prompts.
- Cost target assessment: observed PROD Shared Pooler transfer alone ran 6.4–38.4 GB/day, while Neon Free's published transfer allowance is 5 GB/month. The stated <4 GB/billing cycle target requires workload measurement and a much larger reduction than 80% if traffic remains similar. No after-cutover or zero-cost claim is verified.

- Candidate commits: f643e71 (serverless runtime), bc45fe0 (SQL-call stats/cache accounting), 7eb3264 (landing runtime envelope test), a12971e (offline preview startup timeout). Final PUBLIC_UI_CHANGE release gate PASS 10/10 at a12971e: 537 files / 5,258 tests, typecheck, production build, 215-file artifact contract, 0.000% desktop/mobile visual diff, Hermes isolation, 29 routes, isolated browser smoke 52/52, diff, and release guard. ADMIN_FEATURE_FIX was attempted first but the release guard rejected the scope because landing data routing is part of the public surface.
- Candidate source and handoff commits are pushed on production/plp-canonical. Production Vercel has no RUNTIME_DATABASE_URL or VITE_PLP_RUNTIME_URL, so the live switch and deployment remain blocked. The existing Vercel build passed with the Neon route enabled. Admin RPC parity and a production data migration also remain required. No Vercel or Supabase PROD deployment was made; plp-runtime remains v34.

## P0 Supabase Pooler Egress Optimization — READY locally, LIVE DEPLOY BLOCKED by HTTP 402 (2026-12-05)
- **Root cause:** 99.7% of total egress (11.02 GB of 11.87 GB; PROD 7.33 GB, DEV 3.69 GB) came from Shared Pooler Egress (`SELECT payload FROM plp_runtime.documents WHERE collection_name = $1`), driven by: (1) `Query.paginate()`, `Query.unique()`, and `.filter()` queries bypassing `scanOrdered` and transferring entire collections; (2) `hermesOnboarding:findMembers` scanning up to 5,000 `profiles` rows per WhatsApp phone lookup; (3) unthrottled presence writes on pathname changes; and (4) client retries on HTTP 402.
- **Changes implemented (canonical branch `production/plp-canonical`):**
  1. **HTTP 402 circuit breaker + logout cache clear:** `src/lib/plp-runtime-client.ts` + tests.
  2. **Presence write throttling (15 min) + pathname-mutation removal:** `convex/signedUsers.ts`, `src/components/root/SignedInWithProfileGate.tsx` + tests.
  3. **Runtime SQL Pushdown & Instrumentation:** `supabase/runtime/database.ts`, `supabase/runtime/postgres_store.ts`, `supabase/runtime/http_api.ts`, `supabase/runtime/database.test.ts`:
     - `Query.paginate()` pushes down `limit: numItems + 1` and keyset cursor (`after`) to SQL instead of loading full collections.
     - `Query.unique()` pushes down `limit: 2`.
     - `filterBuilder` attaches an AST so simple `eq`/`neq`/`lt`/`lte`/`gt`/`gte`/`and`/`or`/`not` `.filter()` predicates push down to SQL (with JS re-verification preserving Convex `null` vs missing `undefined` semantics).
     - `Query.count()` pushes down `SELECT count(*)::int` to SQL.
     - Request-scoped query deduplication in `PostgresStore` (with `undefined`-safe cache keys and table invalidation on `insert`/`replace`/`delete`).
     - Per-request SQL instrumentation (`calls`, `rows`, `bytes`, `loadedRows`, `ms`) without logging PII or secrets.
  4. **Indexed Canonical Phone Lookup:** `convex/schema.ts` (`profiles.whatsappPhoneNormalized` optional + `by_whatsappPhoneNormalized` index), `convex/lib/phoneIdentity.ts`, `convex/hermesOnboarding.ts` (`findMembers` + `_backfillPhoneIndex`), and write-sync in `convex/lib/profileOnboarding.ts`, `convex/lib/profileMemberEditing.ts`, `convex/lib/profileUpdateReview.ts` + tests.
- **Deterministic BEFORE vs AFTER (1,000-profile local fixture via `PostgresStore` instrumentation; live DEV/PROD calls NOT executed due to HTTP 402):**
  - `paginate({ numItems: 20 })`: **1,000 rows / 199,064 bytes** → **21 rows / 4,068 bytes** (-97.9% rows, -98.0% bytes).
  - `withIndex("by_status").filter(score > 100).take(10)`: **500 rows / 99,781 bytes** → **10 rows / 1,941 bytes** (-98.0% rows, -98.1% bytes).
  - `withIndex("by_status").count()`: **500 rows / 99,781 bytes** → **1 scalar row / 8 bytes** (-99.99% bytes).
  - 3x identical query in one request: **3 SQL calls / 1,500 rows / 299,343 bytes** → **1 SQL call / 500 rows / 99,781 bytes** (-66.7%).
  - `hermesOnboarding` phone lookup (after `_backfillPhoneIndex` on 5,000 profiles): **5,000 rows** → **1 matching row** (or **0** for unknown phone).
- **Live Deploy Status:** **BLOCKED by organization HTTP 402** (Supabase billing/quota limit; resets **2027-01-04** unless upgraded). Code is tested, gated, committed, and pushed; once quota resets or plan is upgraded, deploy `plp-runtime` (and run `hermesOnboarding:_backfillPhoneIndex` in batches until `done: true`) before deploying the frontend.

## P0 SQUAD CLASH activation and broadcast frame — DEPLOYED / production verified (2026-12-04)
- Root cause: `mark_ready` accepted only a `ready` first stage while `start` requires the published stage; Bracket Match called stage activation before tournament start. Commit `cae596a` pushed on `production/plp-canonical` uses the existing authorized `mark_ready → start` workflow and preserves roster, revision, registration, publication, readiness, `startedAt`, and audit checks. Bracket-only Admins cannot start the tournament.
- Production Supabase `plp-runtime` **v34 ACTIVE**, bundle SHA `4acb8d67573f67772c5c03be7ad979442c956c1fe9aaca6db07ede2324f38d23`, identical to DEV v51. Previous PROD v33 source is saved at `/private/tmp/plp-runtime-v33-rollback.ts`; v33 deployment hash `34f1c9242591bf95e634e3b08a957ba2a8c30b651195ff7363ac2d184069d57d`. No Convex deployment or schema migration. Vercel production **dpl_HEx5yWqiDfcTsVeHaBB92TPGkJR2** READY, aliased to `pakloginpak.web.id`; prior READY deployment `dpl_4oiVHxbsgkCANFazJCv3SpbUbfVR` remains in history.
- `PLP_TEST_TIMEOUT_MS=60000 RELEASE_SCOPE=PUBLIC_UI_CHANGE npm run release:check` **10/10 PASS**: 532 files / 5,233 tests, typecheck, production build, public artifact 215 files, desktop/mobile visual diff 0.000%, Hermes isolation, 29 stable routes, browser smoke 52/52, diff check, canonical release guard. The timeout override retains the normal 5-second default; two architecture tests use a measured 60-second limit on this host. DEV isolated fixture PASS: published first stage start, all scheduled score controls, invalid BO1 rejection, official off-stream 1–0 persistence, standings/public bracket readback, unchanged fixture schedule/pairings, audit and cleanup.
- Owner-authorized production Admin action started the existing SQUAD CLASH Group Stage: tournament `ongoing`, `activeStageId=s17362cveajaq5xq226rd9kxz6td396b`, Group Stage `active`, Single Elimination `configured`, `startedAt` present. Audit records `registration_closed → ready` and `ready → ongoing`. After reload, all 12 official matches show enabled result controls; BO1 editor opens and was closed without save. **No production scores were entered.** Read-only database check: 12 match IDs/pairings/timestamps/revisions retain fingerprint `fe35dfeea31a338ed3e46489dedf8440` from before activation, 8 participants remain, two existing broadcast assignments preserved, zero finished results.
- Broadcast flag now reaches Admin and member/public cards; selected M2 and M7 show red 2px inset frames and accessible LIVE badges, while off-stream cards remain neutral. Actual public room bracket inspected on desktop and 390px mobile using Ego Lite; screenshots `/private/tmp/squad-admin-highlight.png`, `/private/tmp/squad-public-highlight.png`, `/private/tmp/squad-public-mobile.png`. Switching/clearing and reschedule reset verified in isolated DEV and component tests. Member Event Hub card treatment passed component tests; production logged-in member Hub cards were not available in the authenticated Admin account and remain visually unverified there.

## P0 SQUAD CLASH matchday format + broadcast — DEPLOYED / production repaired (2026-12-02)
- Code: 678c7d5 (feature) + a820a2a (handler split / entrypoint registry) + registry regen + DEV harness; pushed on production/plp-canonical (HEAD at deploy 0e4d503). release:check ADMIN_FEATURE_FIX 10/10 PASS (532 files / 5,227 tests, visual diff 0, smoke).
- Supabase DEV plp-runtime then PROD plp-runtime **v33** (rollback v32). No Convex, schema migration, Hermes, member approval or squad changes. Vercel production **dpl_4oiVHxbsgkCANFazJCv3SpbUbfVR** (pakloginpak.web.id, canonical project/team).
- DEV acceptance (qa/hotfix-bracket-schedule/dev-matchday-acceptance.mjs, live DEV v-new): repair to 3 matchdays x 2 sessions x 2 matches, broadcast one-per-session + public/member readback, reschedule clears flag, revision guard, weekend rejection, audits, fixture cleanup — all PASS. UI browser phase for the new view was verified on production instead (below).
- **Production repair applied** through the Admin UI (existing authenticated Ego Lite session) via canonical preview/apply: capacity 2, 21:00-23:00, 60 min, Mon-Fri, start 2026-12-03, all 12 matches selected for replacement; preview showed 11 changes, 0 conflicts. Persisted (DB read-only readback + reload): Thu 3 Dec 21:00 gA-m1+gB-m1, 22:00 gA-m2+gB-m2; Fri 4 Dec 21:00 gA-m3+gB-m3, 22:00 gA-m4+gB-m4; Mon 7 Dec 21:00 gA-m5+gB-m5, 22:00 gA-m6+gB-m6. 12 original match IDs/pairings/groups, all status scheduled, no scores, scheduleSource auto, no broadcast assigned. Public getPublishedBracketForRoom (anonymous) returns the same 12 epochs, weekdays only, broadcast=unassigned.
- Production UI acceptance: matchday view renders; broadcast select / switch-within-session / clear all worked and were reverted (final state unassigned; audit rows remain); manual editor preview: Saturday blocked (Save disabled), free weekday slot enables Save, occupied slot names conflicting matches. Save was NOT pressed in production, so no temporary schedule changes remain. Real Save/persist/revision/clear-broadcast was proven on DEV.
- Owner todo: choose the livestream match per session (Jadikan siaran). Member Hub label (Livestream / Off-stream / Siaran belum ditentukan) comes from the same projection; verified on DEV API, not in a logged-in member browser.
- Release procedure lesson: never chain release commands with `;`. Use `RELEASE_SCOPE=ADMIN_FEATURE_FIX npm run release:guard && npx vercel deploy --prod --yes` (guard needs RELEASE_SCOPE; on 2026-12-02 an unscoped guard failed but a `;` chain deployed anyway — the same commit then passed the guard, no redeploy needed).

## P0 manual bracket schedule — candidate / DEV acceptance (2026-12-02)
- Scope /admin/bracket-match only; member approval hotfix bea8b68/608c1e8 preserved.
- Authenticated production reproduction: an available weekday preview already enables Save; an occupied slot correctly blocks Save but only names capacity, and an excluded Saturday was incorrectly accepted. No production schedule mutation was sent. Production 12-match schedule/results baseline saved locally for post-release equality checks.
- Restored selected-stage saved policy, retained explicit per-match date/time controls, protected dirty drafts and preview identity/revisions, added saved local-weekday enforcement and named slot conflicts. Workspace opens the current canonical schedule. Historical replacement consent is not reused; existing explicit replacement remains supported.
- TDD RED before implementation for hydration, weekday policy, conflict identification, draft/revision race, replacement consent, squad revision requirement and workspace stale input. Focused 144 tests PASS; initial typecheck PASS. Authenticated DEV published squad_v1 8-team/2-group/12-match fixture acceptance PASS, including actual browser saves/reload/navigation, public/member/Hub readback, planner preservation/replacement, audit and cleanup; release gate/deployment pending.
- Unrelated room/squad edits preserved outside this release in stash c6cc3a506512cb358869f99a15f8f0c238dadafb; restore after the scoped release. No real SQUAD CLASH dates/results/participants changed.
- Evidence/harness: qa/hotfix-bracket-schedule/. Supabase plp-runtime only; do not deploy Convex. Do not continue Release C.


## P0 manual member approval — DEPLOYED / production verified (2026-12-01)
- Issue #29 only; canonical code commit bea8b683bec0ca7cd8f43190928b1e5951d2f2a1 pushed on production/plp-canonical. Existing manual contract forward-ported from f3ccf8e without reverting other features.
- Supabase PROD plp-runtime **v32**, exact final bundle accepted on DEV **v48**. Runtime v31 rollback source preserved at /private/tmp/plp-manual-prod-v31-rollback/; DEV v46 at /private/tmp/plp-manual-dev-v46.ts. No Convex deployment, schema migration, Hermes configuration/API/prompt/group/schedule or R2 changes.
- Vercel production **dpl_59HhABR7cn7N94nm2GRajYupShr9**, pakloginpak.web.id READY; canonical project/team verified by deploy:prod guard. Previous deployment dpl_8a9CJZQ4RgENzRaokgj6k92nuigv retained as release history.
- ADMIN_FEATURE_FIX release:check **10/10 PASS**: 528 files / 5,190 tests, typecheck/contracts, production build, public artifact, desktop/mobile diff 0.000%, Hermes isolation, stable routes, isolated smoke 52/52, diff and clean canonical guard.
- Authenticated production UI acceptance PASS using one clearly marked synthetic QA profile: no Hermes proof → required reason → explicit confirmation → approval → fresh reload → Verified Members. Counts 208/644 → 207/645. Audit recorded MANUAL_ADMIN_APPROVAL, authenticated Admin ID/label, exact reason and matching server timestamp; proof remained absent. Cancelled confirmation left status unchanged and zero audit rows.
- Fixture and its test audit removed; database remaining 0; reactive counters returned to Needs Review 207 / Verified 644. No real pending production member was approved or changed. DEV actual Clerk/member/Admin persistence acceptance and cleanup also PASS.
- Manual admission retains member_review, reviewed revision, completeness, eligibility, moderation/deactivation and valid transitions. Automated/Hermes/invitation proof admission unchanged; reconciliation preserves verified decisions and legitimate moderation remains available.
- Evidence: qa/hotfix-member-approval/production-acceptance.json and evidence.md. Unrelated room/tournament work excluded from this release; preserved backup stash 5a1a738a437b810a384ec52358068252bbababf0. This hotfix is complete; do not continue Release C without a new instruction.


## Release C continuation — schedule workspace + DEV acceptance (2026-12-01, candidate)
- DEV authenticated API squad/Inbox journey PASS 14/14; real upload/save/readback and ownership checks; fixture cleanup PASS. Browser mutation journey and physical push remain unverified.
- Updated outdated E2E fixture auth/profile/readback/cleanup contracts with regression coverage; key remains ignored/local.
- Schedule editor now follows supplied focused-drawer design; same APIs/timezone/revision guards, planner replacement stays in row, failed drafts retained.
- Mounted focused set PASS 20 tests. Actual component fixture PASS six exact widths, 26px heading/48px controls, no overflow/errors, conflict and failed-save checks.
- Final combined clean gate/commit/deployment pending. P0 production fix remains deployed and verified.
- Evidence qa/release-c/admin-portals/. No Hermes rule/config/API changes.


## Release C continuation — Admin portal scope (2026-12-01, candidate)
- Proven live Admin drawer lost font/surface tokens outside .plp-admin.
- Shared CSS selector fix covers dialog/alertdialog/menu/listbox portals while Admin is mounted; workflows unchanged.
- TDD red/green + focused 37 tests PASS. Release steps 1–9 PASS (5145 tests); clean final gate/deployment pending.
- Read-only Admin idle sample: 5 runtime requests / 36.3 s, 105–118 ms; not load testing.
- DEV database read access confirmed; Clerk testing key now configured locally and preflight underway. No key committed.
- Evidence qa/release-c/admin-portals/. Hermes unchanged; no API or configuration work authorized here.


## P0 member room — DEPLOYED / browser verified (2026-12-01)
- Fix 23b0c0e; integrated canonical runtime commits without force push; deployed source c961683.
- Production dpl_DUmbVbkmbdhMWVsfAi7kA4XW8E1H, canonical project/team; pakloginpak.web.id alias READY.
- Root cause: signed-out room lacked ancestor CSS scope; legacy individual roster ignored squad_v1 mode.
- Fixed route scope, policy-resolved individual roster admission, and vertical registration-button flex basis.
- Official PUBLIC_UI_CHANGE release gate 10/10 PASS: 525 files / 5144 tests, typecheck/contracts, build, public artifact/visual, Hermes isolation, routes and isolated smoke 52/52.
- Actual production: signed-out and existing authenticated Member App navigation, six exact CSS widths, correct fonts, overflow 0; individual/Mabar legacy rosters retained; squad unpublished roster remains private.
- Old service-worker/cache context recovered on normal reload without deleting cache or session. Chrome/Android emulation cold+warm PASS; WebKit iOS emulation final settled diagnostic PASS. Physical devices/WhatsApp WebView unavailable.
- Live capacity was 8/8 at initial reproduction and 7/8 before deployment; final public/member/list all read 7/8. This task performed no registration/squad/backend writes. Do not interpret historical 8/8 boolean probes as missing data.
- Evidence: qa/release-c/member-room-p0/ (production screenshots and JSON, including initial WebKit navigation errors).
- Remaining Release C: authenticated multi-member mutation E2E, workspace dialog design coverage, actual notification delivery, measured performance. Hermes remains unchanged per owner instruction. Resume from current code, not historical NOT STARTED table rows.


## DEPLOYED Release C batches 2-3 (2026-11-30 ~23:30 WIB, Claude Code) — CURRENT PRODUCTION
| Component | Current | Previous (rollback) |
|---|---|---|
| Source | 4f1b0ac | 73e0308 / 6b74ac5 |
| Supabase PROD `plp-runtime` | v28 (from 73e0308, bundle e8005471…) | v27: `~/Developer/plp-rollback/prod-runtime-v27-20261130/` |
| Vercel production | `dpl_BTaHuFmXd2toyQbM9NG1TDCjoHjF` | `dpl_2RSPrCzhLmgKCF2tHRVMivp5wZcB` (`vercel promote`) |
- Gates: 73e0308 10/10 (5130 tests); 4f1b0ac 10/10 (5133 tests, route smoke 52 offline). 24 live page loads at 1440/390: no page errors, 5xx or overflow (signed out).
- Shipped: format matrix + acceptance A/B fixtures, waitlist/published-team-name fixes, Member Event Hub (with `held`), all 17 Admin page groups redesigned (fixture QA at six widths for pages added here), batched runtime point reads, Hermes read scoping/campaign cache, realtime fallback.
- P0 PROVEN IN PRODUCTION (read-only 23:15 WIB): Admin approved 7 + rejected 2 Squad Clash squads 22:17-22:19; 8/8 approved all linked to selected participants, no member in two approved squads, audit rows present. PLP VIP still draft 6/7 (capacity full).
- Not done: authenticated E2E (`CLERK_SECRET_KEY` empty); tournament workspace dialog/drawer design coverage; `/private/tmp/plp-version-noop*.sql` NOT applied (no demonstrated no-op writes); performance gain from batching NOT yet measured under load (4 squad queries on v28, none slow).
- External Hermes agent calls `hermesOnboarding:lookupMemberByTag` and `hermesOps:recordReportOutcome`, which this repo has never had; owner decision on semantics.
- `docs/RELEASE.md` step 5 is stale: `check:route-smoke` refuses `PLP_SMOKE_BASE_URL`.

## DEPLOYED P0 squad approval (2026-11-30 22:10 WIB, Claude Code)
- Source 6b74ac5; `release:check` 10/10 (4985 tests, route smoke 52).
- PROD plp-runtime **v27** (bundle sha256 8ad17014…, 15:09Z; DEV same bundle first). Rollback source (downloaded live v26): `~/Developer/plp-rollback/prod-runtime-v26-20261130/`, copy into `supabase/functions/plp-runtime/` and deploy.
- Vercel production **dpl_Bka7EeFben1b7NUgQAaDeG3wTh1f** (aliases pakloginpak.web.id + www). Rollback: `vercel promote dpl_BRV16n8C5sgMNWNih8oSDMYkfJBR` (note: that frontend has no label for `held` squads). Preview dpl_CTodY… is obsolete; do not promote.
- Verified: review mutation accepts approve/hold/reject/resume on PROD and rejects invalid admin tokens; live JS chunk contains the controls; v27 errors seen: pre-existing `hermesOnboarding:lookupMemberByTag`, one CPU-time. **NOT VERIFIED:** authenticated Admin click-through (login handed to owner, Ego space 18). No real squad was reviewed.

## P0 squad approval — Claude Code owns Release C (2026-11-30 ~22:00 WIB)
- Owner transferred full ownership to Claude Code. Leftover Codex `release:check` (run with production VITE vars) terminated; Codex's last turn ended 21:40 WIB, nothing deployed by it.
- 4 TeamManagement failures reproduced: production `VITE_*` in the shell (4/4 fail "No QueryClient"), clean env 4/4 pass. `release:check` already strips VITE_ for its test step.
- PROD read-only root cause: 9 of 10 "waiting" Squad Clash squads are fully accepted but never finalized by the PIC; revoked-history invitations made current rows count short (7/8). Local replay of the live roster data (redacted, deleted afterwards): 9 ready + PLP VIP 6/7; each of 11 approvable, capacity stops at 8.
- Added on top of e0d29bc/f75b5b8: row-level Approve/Hold/Reject/Resume, one review dialog (roster, conflicts block confirm, approval note optional), named conflicts, hold/resume notify PIC only.
- PLP VIP pending invite expires 2026-12-01 12:00 WIB (registration deadline); expired invites are never overridden.

## P0 release-gate correction (2026-11-30 21:18 WIB)
- e0d29bc committed/pushed. Existing smoke completed PASS 52/52. Additional eight-current-accepted plus revoked-history regression PASS (56 rule tests).
- Official gate STOPPED: squad handler 712 lines exceeded 700; reset-teams elapsed-time assertion also failed at95ms boundary. No deployment performed.
- Minimal correction: review handler moved unchanged to `convex/tournament_squad_review.ts`, facade imports updated, runtime registry regenerated. Architecture/reset/squad focused tests PASS84/84; reset timing passed unchanged. No threshold weakened.
- Correction typecheck/full suite/build running session99327, logs `/private/tmp/plp-p0-final-tests.log` and `/private/tmp/plp-p0-final-build.log`. Changes uncommitted pending checks. Then commit/push correction and rerun official gate before backend/frontend deployment. PROD runtime26 preserved.

## Codex Release C squad P0 candidate (2026-11-30)
- Stable candidate verification: full suite PASS 503 files / 4978 tests; production build PASS. Route smoke running (`/private/tmp/plp-p0-smoke.log`); commit/release:check/deployment still pending. Six exact fixture widths PASS overflow 0, evidence `qa/release-c/squad-review/evidence/`. Production remains runtime v26; no real squad mutations.
- Recovery artifacts preserved: `/private/tmp/plp-hub-adapt.patch` (82 tests isolated), `/private/tmp/plp-performance.patch`, `/private/tmp/plp-campaign-cache.patch`, `/private/tmp/plp-admin-remaining-tests.patch` + `/private/tmp/plp-admin-remaining.patch` (8 tests isolated), `/private/tmp/plp-version-noop*.sql`. Apply recovered branch commits first where documented. Later Community/Landing/Analytics/Admins artifact was interrupted by agent usage limits and is not complete.
- Canonical clean baseline b6d627d recovered; acceptance/design branches and uncommitted Player Badges preserved.
- Global review supports draft/pending/held approval, pending-only Admin consent override with separate provenance, Hold/resume and reasoned rejection. Last member acceptance automatically enters review; legacy finalize stays idempotent.
- Approved squads cannot be removed after fixture creation. Approval validates configured roster rules, eligibility, conflicts, capacity and identity; audit/notifications/participant creation are atomic.
- PROD read-only reproduction: room `squadclash`, 11 squads (1 approved, 10 draft), four fully confirmed squads lacked review actions. No real squad reviewed or event recreated. Several rosters have three substitutes; configured limits are preserved.
- Targeted squad regression PASS 97 tests before invitation-history display regression; typecheck PASS; production build PASS with required local-server permissions. Official gate and deployment pending.
- Owner steered to PROD only; DEV credentials/E2E deferred. Authenticated mutation E2E is not claimed.
- Recovered Event Hub six commits and Admin six commits reviewed separately; integration follows independently released P0.

## DEPLOYED performance batch (2026-11-30 11:42-11:49Z, Claude Code)
- PROD runtime v26 (0c97ad4, gates 10/10, 4959 tests) + Vercel `dpl_BRV16n8C5sgMNWNih8oSDMYkfJBR` promoted 11:49Z.
  Rollback: `vercel promote dpl_HCtYFa4vydYagNYYZX1uEQmrbKy1`; runtime rebuild from 636bece.
- AFTER (authenticated /admin overview, 20 s idle): 15 calls (was 42); pendingCount 148 ms (was 5-6 s),
  dashboardSummary 144 ms (was up to 4.7 s), auth ~0.1 s (was up to 2.7 s). Remaining slow: hermesOps:getOps
  2-4 s / 23 KB, polled. PROD edge requests fell from ~22k/5 min as tabs reload the new bundle (verify later).
- Ready, NOT deployed: branch `claude/acceptance-defects` (scratch worktree `fixes`) = format matrix 18/18 PASS +
  fixture acceptance A/B PASS + fixes (waitlist blocked 5v5 solo brackets; members saw catalog not published
  team names) + Member Event Hub/cards (`memberEventHub:getForRoom`; deploy runtime BEFORE frontend).
  Needs full gate. Admin Pencil agent stopped at usage limit: branch `worktree-agent-a82ade35884b21300`
  (review its commits; partial). E2E still needs DEV CLERK_SECRET_KEY in `.env.e2e.local`.

## Admin/Member performance batch (2026-11-30, Claude Code) — DEV, pending PROD window
- BEFORE (PROD v25, authenticated Superadmin, Ego-Lite, idle /admin overview, 15 s window): 42 runtime calls,
  the same 10 queries refetched every 2-3 s (getCurrentAdmin x9, getVapidConfig x6); publicReviews:pendingCount
  5.3-6.3 s for 30 bytes; getAdminDashboardStats 3.7-5.3 s; dashboardSummary 1.7-4.7 s; getVapidConfig (no DB
  access) 0.6-7.9 s = queueing.
- Root causes: (1) every write to ANY collection bumps plp_runtime_table_versions_v1 and each client refetched ALL
  watched queries (live registration traffic = continuous refetch on every open tab, which also loads the DB);
  (2) take(n)/first() pushed to SQL only for 4 large tables, so "latest N" loaded whole tables; (3) N+1 profile
  lookups in pendingCount; (4) member picker loaded every profile per search.
- Fixes: query responses carry `tables` read; realtime events refetch only watches that read the changed table,
  coalesced per 500 ms (unknown/legacy watches still refresh); top-n pushdown for every document table with
  byte-order-safe ordering (DB collation is en_US, Convex is byte order; string range bounds are not pushed
  down); pendingCount looks up profiles only for pending candidates; member picker uses by_memberStatus.
- Reliability: runSerializable probes the transaction after the handler; a handled DB error (e.g. subscribePush
  catch-all) used to COMMIT->silent ROLLBACK while reporting success, now retried. Per-request logs:
  `{start,kind,correlationId}` and `{slow,ms,calls,rows,dbMs,loadedRows}` (>300 ms or >2000 loaded rows); no
  args/payloads. CPU-limit kills = start line without end line.
- Hermes `lookupMemberByTag`: never existed on canonical (only a Hermes test fixture); Hermes wraps it in
  try/catch -> harmless 400. Not recreated: tag->profile matching semantics need an owner decision.
- Known contention source (not changed): the table-version trigger upserts one row per collection inside every
  write transaction -> concurrent writers to one collection serialize/abort.

## Lifecycle notifications + checkpoint (2026-11-30 ~10:00Z, Claude Code)
- Checkpoint 36e8595 = origin. PROD stable after the pooler fix: 0 slot errors since 09:32Z, ~0.6 errors/min
  (CPU-limit kills, push serialization swallowed inside `push:subscribePush`, external Hermes agent calling the
  removed `hermesOnboarding:lookupMemberByTag`). None in the registration path.
- `.env.e2e.local` exists but CLERK_SECRET_KEY is still empty: authenticated E2E NOT RUN.
- New (committed, NOT deployed; needs the next runtime window): group-assignment notice at stage apply (round
  robin, per squad/team member), schedule-change notice when a live room's matchAt/matchTime changes (deduped
  per new time), cancellation notice when a live (Open/Closed) room is archived; archiving a Finished room is
  silent. Audience: valid room players + selected participants + non-rejected/withdrawn squads.
  Transition table: `convex/room_lifecycle_notices.test.ts`. Notification references reject "+" and ":" in
  ways that fail silently (notifyMemberProfile swallows) — dedupe keys are sanitized.

## P0 registration outage — PRODUCTION FIXED (2026-11-30 09:31Z, Claude Code)
- Actual incident: PROD runtime failed continuously 08:34Z–09:31Z (peak 1,121 errors/min; v23 did NOT
  fix it; the earlier "30 s per deploy" estimate was wrong). Errors: 53300 "remaining connection slots",
  "too many clients", CPU Time exceeded, serialization failures. Registration, profile, event reads all failed.
- Root cause (postgres + function logs): `PostgresStore` loaded WHOLE collections on every request
  (getMyProfile read all 904 profiles; scheduler read 5,380 jobs) inside serializable transactions. Under
  Squad Clash traffic reads took 10–14 s, isolates hit CPU limits, up to ~490 isolates x 4 direct
  connections exhausted max_connections=60 (Micro compute).
- Fix 1112f3d (release:check 10/10, 4927 tests): point gets by primary key, index lookups via the GIN
  containment query, full load only for unfiltered scans or after 8 lookups per request; optional Supavisor
  transaction pooler via secret `PLP_DB_POOLER_HOST` (PROD aws-1-ap-southeast-1, DEV aws-0-ap-southeast-1;
  port 6543, prepare:false already). Deployed PROD plp-runtime v25 (v24 = secret-set restart) 09:31Z.
- Verified PROD: 0 slot errors after 09:32Z; public probes 72/72, p50 ~150 ms (was 10 s+); DB backends
  16 Supavisor + platform, no direct runtime connections. Live `squadclash` (room jd75k5zd..., Open,
  1 tournament, 2 draft squads, last 08:46Z) untouched.
- DEV: pooler + fix deployed; deployment-overlap test 2,400/2,400 OK at 40 concurrent during a redeploy,
  backends capped at 16.
- Rollback: `supabase secrets unset PLP_DB_POOLER_HOST --remote=suvtgnqkjbafvaqcnpes` (direct connections)
  and/or redeploy v23 bundle built from 919421f (scratch worktree rollback-v23, sha256 2341d21d...).
- Remaining PROD noise: a few "CPU Time exceeded"/min from handlers that legitimately scan whole tables
  (e.g. listMemberPickerOptions over all profiles). Path is not logged; not yet attributed.
- Canonical after the fix (DEV only, NOT on PROD): ea27a3f runtime client keeps last good query value on
  transient failure (form no longer wiped by the error boundary) + per-event sessionStorage squad draft +
  Indonesian "Server sedang sibuk ... (Kode: xxxx)" for transient DB errors; 97b5938 E2E Clerk Testing
  Token; squad picker search debounced (300 ms, shared `src/hooks/useDebouncedValue.ts`).
- E2E owner step (once): fill `CLERK_SECRET_KEY=` (DEV sk_test_ from Clerk instance renewing-colt-76) in the
  gitignored `.env.e2e.local` (already created, chmod 600), then run
  `node --env-file-if-exists=.env.e2e.local scripts/runtime-squad-invitation-e2e.mjs` with the documented
  env. The script refuses non-sk_test_ keys.

## Release C continuation — PRODUCTION (2026-11-30 late, Claude Code)
- Live: PROD plp-runtime v23 (HEAD of production/plp-canonical), Vercel `dpl_HCtYFa4vydYagNYYZX1uEQmrbKy1`.
  The owner has since created the official event `squadclash` (Open); agents must not modify it.
- INCIDENT 15:3x WIB+: after runtime redeploy v21, PROD Postgres hit 53300 (connection slots
  exhausted); every runtime query returned Server Error for ~10 min until isolates drained. Code was not
  the cause (v20 rollback also failed). Fix: `idle_timeout: 20` on the runtime pool (supabase/runtime/index.ts).
  Each deploy still produces ~30 s of errors while old isolates release slots: deploy outside peak
  registration hours and watch `rooms:getRoomByCode` until stable. Consider the Supavisor pooler URL.
- Shipped: spent p5ju44 exception removed; Member Home "Undangan Squad"
  (`tournamentSquads.listMyPendingInvitations`); Team Splitter team logo upload (draft `logoStorageId`,
  optimizeLogoImage, 2 MB, copied to `catalogIdentity.logoSrc` at publish; `generateTeamLogoUploadUrl`);
  event-completion notification to all participants (deduped, deep link); Round Robin -> Double
  Elimination playthrough test (all six formats now have full simulations). Gates 10/10, 4919 tests.
- Cleanup debt: recovery snapshot moved to `~/Documents/PAKLOGINPAK/backups/release-c/` (chmod 600,
  sha256 8d98eb76...). 108 July orphan rows belong to 6 rooms deleted before the Supabase migration (absent
  from compat snapshot, no registrations or audit rows, unreachable by any consumer): left in place.
  /about shows 1,005 members / 0 active rooms = DB at check time; deleted URLs show "Room mabar tidak ditemukan".
- NOT DONE: remaining Admin Pencil page groups (14 x 6 widths), Event Hub card redesign, schedule-change /
  cancellation / group-assignment notifications, acceptance runs A/B, Team Splitter logo browser test.
- DEV E2E blocker unchanged. Owner action (once): put the DEV Clerk secret key (instance renewing-colt-76)
  in a local gitignored `.env.e2e.local` as CLERK_SECRET_KEY, OR disable Bot sign-up protection on that DEV
  instance. The script then needs a Backend-API user-creation path (not yet written).

## Release C event cleanup — PRODUCTION (2026-11-30, Claude Code)
- Deleting dummy events was broken for three reasons: (1) plain rooms (no tournament) never
  appear in the tournament-based Event Management list, so a trashed plain room could not be
  reached again; (2) test events with results/completed status were blocked from Trash;
  (3) purge was two separate client calls and left squads and room-scoped rows behind.
- Fix: `tournaments.previewEventPurge/purgeEvent` (one transaction, previewToken, retry-safe),
  `markLegacyTestEvent` (rejects rooms with registrations/squads/matches/results; one
  owner-authorized exception `OWNER_AUTHORIZED_TEST_ROOMS` = p5ju44), Room Management Trash
  with restore/purge, shared `src/components/admin/EventPurgeDialog.tsx` (shows real counts).
- "Members already joined" on a new room: NOT database contamination. The room-tools page fell back to
  another open room while the new room was still loading. Fixed with `src/lib/roomSelection.ts` (tests).
- Gates: release:check 10/10 at 154f99a (4915 tests) and 05c63eb (4916). Pushed 05c63eb.
- Deployed: PROD plp-runtime v19 (v18 = 154f99a), DEV same source; Vercel prod
  `dpl_61inLJpDbk455MuwtFxhZXYZaC6h` (154f99a frontend; 05c63eb is backend-only).
- Rollback: frontend `vercel promote dpl_5htu9in7KeDfKngCABq7hXguFe7A`; runtime: build from 5bf37dc and deploy.
- Cleanup executed through the PROD admin UI after owner authorization: purged d2js9f, peeycv,
  iuzeyd, bqziip, itqnng, ihbp5x, zso7s4, testroom, fqv662, bi2q2j, p5ju44 (11; p5ju44 had 10 solo
  rows). c4g5jm archived (15 registrations kept). Recovery snapshot (46 docs, contains member
  data, NOT in Git): scratchpad `prod-cleanup-snapshot-2026-11-30.json` of session 2f65f727.
- Verified after cleanup: 0 snapshot docs remain; 0 orphan tournaments/children/players; profiles 882;
  15 audit rows (event.purge/event.mark_test). 108 orphan room-scoped rows are older (July 2026) leftovers
  from rooms deleted before this cleanup; left untouched.
  Active (Open/Closed) rooms: none. Remaining rooms (7): afterbedtimemabar, pakloginpakseason2, 2dogru,
  turney17agus, tn6uxn, player-cadangan, c4g5jm (all Finished/Archived). Deleted codes resolve null.
- New-event isolation on PROD: test event ufps3i created with Squad Clash preset -> squad_v1, 8 squads,
  max 2 subs, group_to_single BO1/BO3/BO5, 0 rows; admin shows "0 / 8 squad disetujui"; then purged.
- Official Squad Clash: NOT created (owner decision; schedule pending).
- Still open: authenticated DEV squad E2E (Clerk bot protection), Admin Pencil pages, Event Hub cards,
  Team Splitter logo, six-format matrix, lifecycle notifications, acceptance runs A/B.

## Release C squad invitations + logo optimizer — PRODUCTION (2026-11-30, Claude Code)
- Owner screenshot root cause (read-only PROD SQL + runtime): event `p5ju44` "SQUAD CLASH"
  (room jd7czc053w802jh8263tmdnhbtnrqvsr, created 2026-11-29 16:31Z) is a plain room with NO
  tournament record; `roomTournamentSummary:getForRoom` returns null, so the member page
  correctly renders the solo card. Its 8 records are real solo `players` rows (status Ready).
  Every squad_v1 tournament on PROD is archived/trashed. Frontend logic was correct; no code
  hides Solo. NOT converted: owner decision required (see options below).
- Invitation system (170554a, e38e7fe): squad status `draft` (awaiting member confirmation) ->
  `finalize` -> `pending` (admin) -> approved/rejected. Invitations embedded on the squad doc
  (pending/accepted/rejected/revoked + derived expired, 48h capped by registration deadline).
  Playing PIC auto-accepted; non-playing PIC allowed. Only the invitee responds; idempotent;
  accepting declines the member's other open invitations; one committed squad per member per
  event; role change = renewed consent; roster change after finalize/approve -> draft; admin
  cannot approve unready rosters; resend rate-limited 10 min. Legacy squads (no invitations)
  stay `captain_confirmed`, never marked accepted. Notifications: invite (Pemain Utama/Cadangan
  copy), accepted, rejected, auto-rejected, revoked, ready-to-finalize, approve/reject.
  No new table (no runtime table number). Schema change additive (consentConfirmedAt optional).
- Logo: `optimizeLogoImage` (src/lib/compress-image.ts): decode with EXIF orientation, <=20 MB
  source, <=50 MP decode, fit 1024, WebP<=2 MB (PNG/JPEG fallback), metadata dropped. Squad form
  accepts image/*; server 2 MB/type validation unchanged. HEIC only where the browser decodes it.
- Gates: release:check 10/10 PASS at e38e7fe (4905 tests, visual 0.000%, artifact 212, smoke 52/52).
- Deployed: DEV runtime (post-v28), PROD plp-runtime v17 ACTIVE; Vercel prod
  `dpl_5htu9in7KeDfKngCABq7hXguFe7A` (includes 255278e profile-loader fix and 747513c Pengumuman).
  Live room chunk contains the invitation UI; /, /home, /room/p5ju44, /admin = 200.
- Rollback: frontend `vercel promote dpl_GngTp7HKBT4R59jyDnnPHECasBSP`; runtime v16 source
  `/private/tmp/claude-501/rollback-v16/supabase/functions/plp-runtime/index.ts`
  (sha256 78d1cd59...) -> `supabase functions deploy plp-runtime --project-ref suvtgnqkjbafvaqcnpes --no-verify-jwt --use-api --yes` from that dir.
- NOT VERIFIED: authenticated multi-member E2E. `scripts/runtime-squad-invitation-e2e.mjs`
  (8 Clerk test identities, temp DEV admin, test event, cleanup) is blocked at Clerk sign-up:
  "Authentication unsuccessful due to failed security validations" (DEV bot protection).
  Owner action: disable bot sign-up protection on the DEV Clerk instance
  (renewing-colt-76) or provide a DEV Clerk secret key, then run the script.
- Owner decision for p5ju44: (A) leave as solo mabar; (B) create a new event with the Squad
  Clash preset (new URL), set p5ju44 closedMessage to point there, tell the 8 registrants;
  (C) attach a squad_v1 tournament to p5ju44 (keeps URL; 8 solo rows ignored by squad flow,
  needs a reviewed one-off migration). B is safest.
- Still open (unchanged scope): Member Home invitation surface, Admin Pencil pages/dialogs,
  Event Hub cards, Team Splitter logo reuse of optimizeLogoImage, format matrix, notifications
  for event lifecycle, acceptance runs A/B, dummy lifecycle run.

## Release C squad-submit P0 — RUNTIME DEPLOYED, MEMBER RETRY PENDING (2026-11-30, Claude Code)
- Root cause (PROD edge log, correlation 0cd303ba-b408-4c60-8108-f6f97d7e3d39, 03:38:55Z):
  `tournamentSquads:submit` -> "Unknown table tournamentSquads". The table had no entry in
  `supabase/runtime/tables.ts`, so `newId()` threw before insert: no partial writes, every
  squad submit failed on every room (existing and new). Not a logo/roster/room-config issue.
- Fix b82e4f5 (`tables.ts`): `tournamentSquads: 10072` (next unused). Guard test
  `scripts/runtime/tables.test.ts` fails for any schema table without a number; red reproduced
  the exact PROD message, green after. Insert/readback through runtime DB tested.
- Recovered Codex worktree `codex/release-c-auth-seen` as 255278e (seen-write loop fix) and
  747513c (Pengumuman). Its serial suite 4865/4865, typecheck, build were green.
- Gates at 32493e6: release:check 10/10 PASS (ADMIN_FEATURE_FIX, 4869 tests, smoke 52/52).
  Pushed: origin/production/plp-canonical = 32493e6.
- Deployed plp-runtime DEV v28, PROD v16 (05:39Z). Frontend NOT redeployed (backend-only).
- Rollback PROD: redeploy `/private/tmp/plp-logo-hotfix-32559f4/supabase/functions/plp-runtime`
  (v15 source) with `--project-ref suvtgnqkjbafvaqcnpes --no-verify-jwt --use-api --yes`.
- NOT VERIFIED: authenticated squad submit end-to-end (DEV lacks a verified DaddyMissWar profile
  and 4 eligible roster profiles); admin review; DEV profile-loader fix in browser (frontend not
  deployed). Next: owner retries registration on PROD, then image pipeline, team logos, Admin pages.

## Release C P0 live statistics — VERIFIED IN PRODUCTION (2026-11-30, Codex)
- Canonical 25012ac is pushed. All ten official release:check gates PASS (4856 tests,
  typecheck/contracts, production build, artifact, public visuals, Hermes isolation,
  routes, smoke 52/52, diff, clean release guard).
- Applied reviewed SQL `20261130120000_plp_public_landing_summary_live.sql` once via
  Supabase db query to PROD suvtgnqkjbafvaqcnpes, after checking it still read the
  snapshot. Post-change definition reads plp_runtime.documents. No domain-row writes.
- Anonymous public RPC equals authoritative SELECT at inspection: signed members
  1002, active rooms 5, seasons 10, cities 297, public reviews 20. `/about` visibly
  renders those four aggregates; Landing renders the current live RPC review. The
  approved Landing layout does not render its aggregate stats prop, so no new panel
  was invented. Exact rollback and evidence: `qa/release-c/p0-production/`.
- No frontend/runtime redeploy for P0. Frontend unchanged GngTp7...; PROD runtime v15
  inspected (the separate storage hotfix), plp-admin v10. Worker version not freshly
  verified and not changed. Vercel provider exposes no production Git SHA metadata.
- Native production browser zoom yielded actual CSS widths 1309/291 for requested
  1440/320; recorded as actual, not claimed as the requested widths. Both overflow 0.
  Earlier Tim before-capture filenames corrected to `requested-*`; their actual CSS
  widths were not recorded. Fixture after-captures have separately asserted widths.
- Next work remains isolated in `/private/tmp/plp-release-c-auth-seen` (branch
  codex/release-c-auth-seen, base 25012ac): tracking-effect regression fix + Pengumuman
  redesign and broadcast review dialog. Read its `qa/release-c/NEXT-BATCH.md` before
  integration. Typecheck/staging build PASS; two parallel backend timeouts passed
  on isolated 16-test recheck; full serial test run still IN PROGRESS. No commit,
  integration or deployment of that next batch yet.
- DEV Clerk login daddymisswar is now verified; profile query succeeds with null.
  Actual loader resolution after the tracking fix and acceptance A/B are NOT VERIFIED.
  Release C remains incomplete; retain every remaining workstream in the tracker.

## Release C release gate / DEV access follow-up (2026-11-30, Codex) — IN PROGRESS
- Admin checkpoint `6731af1` committed and pushed to canonical. First complete gate
  attempt passed steps 1–9 (4852 tests, production build, artifact, public visual,
  Hermes isolation, 29 routes, 52-route smoke, diff) but FAILED the final guard.
- Proven guard defect: it required literal `<CommunityEditorial />`; the existing
  media implementation renders `<CommunityEditorial image={communityImage} />`.
  Regression failed first for props/multiline props. Minimal guard correction accepts
  tag attributes and requires a JSX name boundary; absent/lookalike names still fail.
  Guard/runner tests 31/31 PASS; real source/dependency projection passes. Full suite
  4856/4856 PASS. Final clean release:check must still pass before P0 deployment.
- Repaired canonical **Preview only** Vercel bindings: nine public DEV values from
  the approved Member preview plus the existing runtime-enable flag, validated by
  the environment guard (DEV Supabase and Clerk test). No production env changed.
  Preview `dpl_6yPaDTp99DSmGfchRnztdkdJGL1b` from 6731af1 is READY:
  `https://teamsplitterplp-dzybd2r7m-masjaaks-projects.vercel.app`.
- Owner authorized test identity DaddyMissWar. Supplied screenshot confirms login
  on PRODUCTION `/home` in the other "PLP Release C squad upload" browser space,
  not the DEV preview in space 9. Correct DEV login requested; no production test
  mutation, auth bypass or session extraction. Preserve the other browser space.
- P0 database migration remains unapplied by this workstream. Latest production
  definition still reads the snapshot; anonymous RPC verified 995 signed members,
  active rooms 0, seasons 12 at inspection. Live SELECT output was 1000/5/10 earlier;
  compare fresh data after deployment rather than treating these as fixed expectations.
  Exact pre-change function rollback saved locally in `/private/tmp/plp-summary-prod-rollback.sql`.

## Release C Admin continuation (2026-11-30, Codex) — IMPLEMENTED LOCALLY, NOT DEPLOYED
- Initial canonical worktree was clean and local/remote HEAD both `130162b`; the
  squad logo fix was preserved. Concurrent storage follow-up commits `32559f4` and
  `a0af323` are preserved too; they are a separate session's work.
- Current requirement/design/deployment tracker: `docs/RELEASE-C-TRACKER.md`.
  Native design inventory verified: 194 root frames, 17 main groups × six widths.
- Tim page now follows desktop catalog/mobile records; duplicate breadcrumb removed,
  real logos/actions and server readback preserved. Moderasi Review now has search,
  status selector, full review context, house role selector, vertical actions and
  filtered-empty feedback. Server statuses, RBAC and mutation handlers are unchanged.
- Admin-only stylesheet `adminDesign.css` aligns the actual V01.1 palette and local
  Bricolage/DM Sans pairing. Protected public stylesheet/source remains unchanged.
- TDD red/green recorded; focused tests 28/28 and token/architecture tests 78/78 PASS.
  Full pre-token suite 4851/4851 PASS; stable batch 4852/4852 PASS. Typecheck/contracts,
  local/production-bound builds, offline route smoke 52/52 PASS. Six measured fixture widths per page
  have zero overflow and exact palette assertions; screenshots in `qa/release-c/`.
- Live read-only baseline: Vercel `dpl_GngTp7HKBT4R59jyDnnPHECasBSP`, PROD runtime v14.
  P0 summary function is live-store on DEV and snapshot on PROD. Reviewed migration
  SELECT runs on PROD without mutation (active rooms 5, signed members 1000, seasons
  10 at inspection); actual migration/release gates still pending. Admin saved login
  works. DEV Member identity requested for acceptance; no production test mutation.
- Release C is NOT complete: 14 other main page layouts, fresh verification of the
  prior Overview implementation, tournament workspace/dialogs,
  hub/cards/team logo/formats/notifications/isolation and acceptance A/B remain.
- Public artifact 211 files PASS; public visual gate PASS (desktop 0.000%, mobile
  0.146%). Final release:check from a clean committed candidate still required.

## Release C P0 metadata hotfix — PRODUCTION runtime v15 (2026-11-30)
- Supersedes the production-pending checkpoints below. Deployed **32559f4c267ea323f4fce9480fe2fa7cc7a96f56** from clean detached worktree `/private/tmp/plp-logo-hotfix-32559f4` to project `suvtgnqkjbafvaqcnpes`, function `plp-runtime`. Management API confirms **ACTIVE v15**, updated `2026-11-30T03:30:55Z`. Frontend was not deployed; unfinished Admin work was preserved without stash/reset.
- Owner explicitly authorized an isolated backend-only release, independent of frontend/Admin gates. Reused existing `assertCleanWorktree` and `assertReleaseScope(ADMIN_FEATURE_FIX)` guards; asserted exact commit, canonical remote, and exact changed-file allowlist (handoff, storage regression, runtime adapter). Runtime build PASS; runtime suite **27/27 PASS**. Earlier full-suite/typecheck/build/smoke evidence remains above/below; no claim that the frontend/Vercel release:check passed in the isolated worktree. No production Vercel linkage was created there.
- Downloaded live v14 before deploy. After normalizing dependency source-path labels for comparison only, its bundle differs from the release solely in the intended system.get adapter fix. Downloaded live v15 after deploy; SHA-256 matches built artifact exactly: `25f2861c0df5fe52093fb01d6308b92c3c3e467c545962ec0c439fe44ec512c3`.
- Production verification PASS: community settings query, public tournament query, unauthenticated squad-logo upload authorization rejection. No registration or production data was modified. Existing R2 image fetch NOT VERIFIED: community query has no heroImageUrl configured. Actual authenticated upload → registration → reload → admin logo readback remains owner acceptance; owner can retest now. Universal optimization and remaining Release C work remain open.
- Rollback: saved exact v14 source at `/private/tmp/plp-logo-rollback-v14/supabase/functions/plp-runtime/index.ts` (SHA-256 `1b0ac4154cc1e361a45f777c97b40b208a0272e01e860d8629642923ef4c7b9a`); redeploy `plp-runtime` from that directory with `--project-ref suvtgnqkjbafvaqcnpes --no-verify-jwt --use-api --yes`. Rebuildable previous source: canonical `130162b`. Redeploy creates a new version; it does not restore the version number.

## Release C P0 universal image upload (2026-11-30, Codex) — DEV v27, production pending
- Reproduced the misleading squad logo error at the runtime compatibility boundary: `assertValidLogo` calls `ctx.db.system.get("_storage", storageId)` but the runtime aliased this to the one-argument `db.get`. It looked up `_storage` as an ID and returned null even for registered valid uploads. This is a proven local failure, not authenticated production reproduction.
- Minimal adapter correction in `supabase/runtime/database.ts` supports both system.get signatures. Regression added first in `scripts/runtime/storage.test.ts`: red before correction, green after. Targeted storage/database suites: 12/12 PASS. Runtime bundle regenerated locally (gitignored).
- Initial full suite PASS 4850/4850, typecheck/contracts PASS, local build PASS, route smoke PASS 52/52, public artifact PASS 211 files, stable routes PASS 29, diff check PASS. Latest storage/database rerun PASS 12/12 including registerUpload → system.get metadata readback. Concurrent Admin edits introduced a temporary Review Approval test failure in release:check; fresh focused run now PASS 22/22. Full suite rerun pending. Production build fails for missing VITE_SUPABASE_URL even with .vercel/.env.production.local loaded; release guard also fails for dirty concurrent Admin worktree. Do not bypass these gates.
- DEV runtime deployed and confirmed ACTIVE v27 (2026-11-30T03:19:26Z), anonymous community query returned success. PROD inspected ACTIVE v14 and is not changed. Rollback source is canonical 130162b (rebuild runtime and deploy the previous source). Frontend deployment unnecessary for this adapter-only correction. No production registrations modified.
- Hotfix committed and pushed to canonical as 32559f4. Final full rerun: 4848/4851 PASS; three backend proxy tests failed under sandbox networking restrictions, then the entire affected 15-test suite passed with escalation. No test assertions weakened. Production remains blocked by the dirty concurrent Admin worktree and missing production build configuration; runtime v14 remains unchanged. Owner member acceptance remains explicitly deferred to the owner.
- Universal optimization is NOT IMPLEMENTED: frontend still rejects source logos above 2 MB/by MIME; shared public optimizer is best effort and not used by SquadForm. Worker trusts declared MIME; safe content decoding/dimension validation, upload ownership/rate limits, optional logo and replacement propagation still need implementation and tests. Do not declare this P0 resolved.
- Owner explicitly elected to perform authenticated member acceptance themselves (2026-11-30); do not request login access again. Browser showed unauthenticated registration screen; no registration submitted. Actual registration, admin logo readback, HEIC/HEIF conversion and actual mobile behavior NOT VERIFIED.
- Remaining Release C scope stays in `docs/RELEASE-C-TRACKER.md`; this checkpoint does not replace or close those workstreams.

## Admin Overview, media sync, notifications (2026-11-29 night, Claude Code): uncommitted, local only
- **Admin:** breadcrumb (`AdminBreadcrumb`) and V01.1 Overview on `/admin`, titled "Ringkasan" (header and nav):
  - "Perlu perhatian" table on desktop, blocks on mobile.
  - Counted rows are hidden at 0, show "Memuat…" while loading, and the page shows an empty state when no rows remain.
  - Review row requires `dashboard` + `review_approval`; Hermes row requires `hermes_ops`.
  - Three flat figures, plus an upcoming-tournament line.
  - Harness: `npx vite --config qa/member-redesign/vite.config.ts` → `/admin-overview` (`?hermes=0`, `?empty=1`).
- **Media:** `docs/MEDIA-SYNC.md`.
  - Landing reads Admin publications after the 2026-11-30T00:00Z cutoff through anonymous plp-runtime queries, with bundled art as fallback, so no live change on deploy:
    - Champion Showcase (`createdAt`, so reorder/toggle never publishes old slides).
    - New Landing Asset slots `community_editorial_visual` ("Kenal PLP" image) and `photo_story_visual` (photo stories, max 2).
  - Worker slots hero/tournament/upcoming_event_* have NO CONSUMER.
  - NOT SYNCED: activity cards (text-bearing posters, need a real record).
  - Release-A batch (owner approved 21:2x):
    - Landing merch reads `merch:getLandingShowcase`, publishing products by `createdAt`; the projection now returns `createdAt`.
    - Admin Landing Assets hides the 4 NO CONSUMER worker slots.
    - Slots and worker publish on the new image `uploadedAt` / row `imageUploadedAt` (set only by uploads), so a toggle of an old `/about` slot no longer publishes. Schema: optional image `uploadedAt`.
    - Squad approve/reject notifies the roster in-app.
  - Harness: `/admin-landing-assets`, `/landing-media` (`?published=1`).
  - Deploy order: plp-runtime (schema optional field, showcase `createdAt`, `imageUploadedAt`, squad notifications) → worker → frontend. Each part is a no-op for live images until a publication after the cutoff.
- **Notifications:** `docs/NOTIFICATION-FLOW.md`. Fixed: one duplicate-profile member aborted every admin announcement; ambiguous owners are now filtered in memory, no per-member queries. Needs a plp-runtime rebuild and deploy. Gaps: squad/tournament decisions send no member notification.
- **Checks:** 4762/4762 tests, typecheck, build, route smoke 52/52, public visual 0.000%, diff check clean.
- **NOT VERIFIED:** DEV/PROD authenticated Inbox, device push, live landing champions fetch (CORS: production origin only).

## Squad Clash + squad registration (2026-11-29, Claude Code) — NOT released, local commits only
- Commits on production/plp-canonical (not pushed): bf4a502 format, 0629523 squad backend, 4c83c84 member card, 3fd8117 admin squad panel, 8e9186a Format-tab playoff BO, ffa63d0 admin V01.1 tokens.
- squad_v1: captain registers name + R2 logo + 5 players/2 subs from verified members; admin approves up to capacity; approved squad becomes a normal tournament participant (logo = avatarUrl). No Supabase migration (generic runtime document store).
- Checks: 4732/4732 tests, typecheck, build, route smoke 52/52, public visual 0.000%.
- BLOCKED: DEV runtime deploy (Supabase CLI not logged in) → no DEV/authenticated E2E. Landing images are a hardcoded worker map, so Admin Landing Assets don't reach the public page (documented, not fixed). Admin redesign is foundation only.
- Session 3: 2aa308d landing worker resolves Admin Landing Assets (cutoff + fallback; no live change on deploy), 7d0a1f3 configurable substitutes + squad in all formats, 9e61cae squad UI fixes from synthetic harness. DEV deploy now 403 (CLI account lacks pakloginpak-dev access).
- Release order: deploy plp-runtime DEV → verify → PROD, then frontend. Details: `docs/SQUAD-CLASH-PROGRESS.md`.

## Release 2026-11-29 — landing map sync, member notifications, nav underline

- Production frontend: `dpl_BgHsjsEUUrKqBPAK5NcLMjgj7zEt` (from 1db1e3a). Rollback: `vercel promote dpl_FKazSXGfS8QaNUjq1WK6FXzhJayg`.
- PROD Edge `plp-runtime` v9 (was v8, bundle d0563ac8 from 7df8de4; rollback = rebuild 7df8de4 with `node scripts/runtime/build.mjs` + `supabase functions deploy plp-runtime --project-ref suvtgnqkjbafvaqcnpes --no-verify-jwt --yes`). DEV runtime redeployed first.
- Map contract: landing, /distribution-map and /map all read `memberDirectory:getLiveMemberDistribution` (anonymous, city/province aggregates only; landing whitelists fields in `parseLiveDistribution`). Prod at release: 574 mapped / 638 verified, 90 cities, 24 provinces (city and province sums both 574). `/about` "Kota terpantau" (297) is a different metric: distinct raw `city_or_regency` strings from the public summary RPC. Runtime CORS only allows the production origin, so the map shows "unavailable" on `*.vercel.app` staged URLs by design.
- Notifications: announcements + push scheduling now gated on `isNotificationOperationEnabled` (side effects verified) instead of cron mode; `PLP_CRON_MODE` stays unset (no crons/invites/reminders). Scheduler outbox had no pending notification jobs. Native push: owner-authorized copy of the original `VAPID_*` from Convex `mellow-ermine-742` into Supabase prod secrets (2026-11-29); runtime serves the same public key, so existing subscriptions stay valid. Authenticated admin→member E2E and device push NOT VERIFIED (needs owner session/device).
- Gates: 4693/4693 tests, typecheck, public artifact, visual 0.000% desktop/mobile, routes, smoke 52/52, diff, release guard PASS; build:production via Vercel hosted build (READY); Hermes isolation not run (needs Vercel Secret vars; no Hermes change).
- Landing optimization: no separate Codex optimization branch/worktree/stash/session found; only the already-merged perf commits (c9242ee, d1988d4, 73878c7). No new perf changes made.
Project context entrypoint for `teamsplitterplp` (Pak Login Pak Team Splitter).

Read this file before starting any new task. Update the **Recent changes** section after every meaningful change.

---

## Final polish: footer centering, splash/loader, brand icons (2026-11-29, Claude Code) — RELEASED
- Production `dpl_FKazSXGfS8QaNUjq1WK6FXzhJayg` from canonical `50bcfdc` (feature `0a8a647`). Rollback: `dpl_J1t7EzQEj6yqbRb7k7pSGDwptz5a`.
- **Owner manual acceptance (2026-11-29):** owner manually reviewed the production member app, social links and Map dropdown and reports them working. This is owner acceptance only — it does not replace the automated production checks below.
- Footer: landing `.plp-public-footer-top` becomes a `minmax(0,1fr) auto minmax(0,1fr)` grid from 1024px; nav center = footer center (0px offset at 1024/1440/1920). ≤768 keeps the existing wrapping layout. No overlap/overflow 320–1920.
- Boot splash (`PlpSplash`): original logo on #FFDE50, no text/animation/minimum; manifest `background_color` #FFDE50 so the native PWA splash hands over without a color change. iOS startup images not added (iOS shows its own launch screen; not verified on device).
- In-app loader (`PlpLoadingScreen` member surface): 48px logo, three CSS dots (static under reduced motion), "Sebentar, Pak." + caller context, retry action kept. Public landing-gate variant unchanged. No new dependency; entry JS 192,957 B gzip vs 193,213 B before.
- Icons v4 from `qa/branding/plp-logo-source-1254.png` via `qa/branding/make-icons.py` (the older `scripts/generate-plp-notification-assets.mjs` still produces v3 + notification badges; left as is). Replaced the navy text `favicon.svg`. Root links `?v=6`, manifest `?v=7`, SW cache `v2026-11-29-plp-brand-icons` (old `plp-*` caches purged on activate).
- release:check (PUBLIC_UI_CHANGE) on 50bcfdc: typecheck, 4687/4687 tests, public artifact, public visual 0.000%, routes, smoke 52/52, diff, release guard PASS. `build:production` / `check:hermes-isolation` need Vercel Secret prod vars — production build done by Vercel (`dpl_FKazSX…` Ready). Hermes isolation not run locally (no Hermes change in this release).
- Live: icons/manifest/sw 200 with correct types; returning SW updates to the new cache and controls the page; 0 console errors on checked routes.
- Still unverified (automated): production member security (MEMBER-SEC-001/QA-001), Analytics-only admin RBAC (MEMBER-SEC-002), real-device iOS/Android install/update. Gates 9/11.

## Social icons + footer CTA (2026-11-29, Claude Code) — RELEASED
- Production `dpl_J1t7EzQEj6yqbRb7k7pSGDwptz5a` from canonical `6b28328` (contains `1cbd32f` social icons + landing session's `863e78f`, `6b28328` and earlier `6e9f291` Gallery fix — the Gallery change therefore shipped together with this release, not in isolation). Rollback: `dpl_ChPB7YRgL8PiSR7ZTB5Fb5X3gzpL`.
- `src/components/SocialBrandIcon.tsx` (`SocialBrandLink`): Phosphor brand glyphs (selective `ssr` imports, no new dependency), monochrome currentColor, 44×44 target, aria-label "<Platform> Pak Login Pak", focus outline, unknown platforms keep their name with a link glyph. Used by `PublicFooter` (same order/URLs: Instagram, TikTok, YouTube, Threads, Discord) and member `HomeSocialLinks` (settings or fallbacks, separators removed, merch link kept).
- Removed the duplicate "Masuk PLP Apps" link (`.plp-closing-login`) under Gabung Komunitas; login remains via nav/footer "Apps" → /sign-in.
- Evidence: `qa/social/shots/cmp-footer.png`, `cmp-closing-1440.png`, `cmp-home-social-390.png`, `footer-live-1440.png`; 320–1920 no overflow, all icons 44×44.
- release:check steps on 6b28328: typecheck, 4683/4683 tests (single worker), public artifact contract (210 files), public visual 0.000%, routes, route smoke 52/52, diff, release guard PASS. NOT runnable locally: `build:production` and `check:hermes-isolation` (both need Vercel Secret production VITE_* vars) — covered by Vercel's hosted production build.
- Live (signed-out): footer icons + destinations, closing link gone, OG v3 unchanged (200, image/jpeg, 1200×630, single tag set), CSP includes OpenFreeMap, PWA SW registered/controls page with cache `plp-v2026-11-27-asset-html-guard` (browser emulation only).
- Still owner-dependent: production QA members (MEMBER-SEC-001/MEMBER-QA-001), Analytics-only admin (MEMBER-SEC-002), real-phone PWA check. Gates 9/11.

## Production maintenance (2026-11-29, Claude Code) — RELEASED
- Production `dpl_ChPB7YRgL8PiSR7ZTB5Fb5X3gzpL` from canonical `d35c109` (built `vercel deploy --prod --skip-domain`, verified, promoted). Rollback: `dpl_5VBPzSfCxh8A6stnsF4MuLC7CJbZ` (e859488).
- Member Map dropdown fix (`becbe54`): root cause — Leaflet panes (z-index 400) / controls (1000) shared the root stacking context with the body-portalled Radix Select (z-50), so the map painted over the open Provinsi list. Fix: `isolate` on the DistributionMap root (Leaflet's internal order unchanged; no global z-index changes). Regression: `DistributionMap.test.ts` + `qa/member-redesign/dropdown-over-map.mjs` (pixel check: unfixed 5/5 options covered at 320–1024, fixed 0 at 320/390/430/768/1024/1440; province selection, map pan after close, no overflow). Live signed-in dropdown not re-checked (no member session).
- OG image (`d35c109`): `public/images/og-pakloginpak-hero-v3.jpg` — 1200×630 JPEG, 106,756 B, hero headline (PLP A Bricolage) + live-rendered trophy-hall artwork, 48px margins, no nav/CTAs. `src/lib/og-image.ts` (`plpOgImageMeta`) feeds root defaults and `/`: og:image, secure_url, type, width, height, alt, twitter:card=summary_large_image, twitter:image(+alt). Other SEO routes still use their own `og-image.png` (unchanged on purpose). Live: single tag set in SSR HTML, image 200 image/jpeg. Social platform caches (WhatsApp/Facebook/Discord/X/LinkedIn) not verified — preview simulated in `qa/member-redesign/shots/og-share-preview.png`.
- Gate: 4666/4666 tests, typecheck, build, smoke 52/52, diff --check, public visual 0.000%. release:check production build still cannot run locally (production VITE_* are Vercel Secret) — hosted build used. Security status unchanged: gates 9/11.

## Production release — final Gallery / Reviews, 2026-11-28

- Live deployment `dpl_5VBPzSfCxh8A6stnsF4MuLC7CJbZ` serves `pakloginpak.web.id` and `www` (308 to apex), source `e859488c1dc35891fb9d93f46e013a90e1dcbe17`; focused Landing implementation `5dfec2b`, merged PR #23. The merged source includes the concurrent member workstream, so the historical NOT released labels below no longer describe its frontend deployment status. Authenticated member/admin acceptance is not asserted by this Landing release.
- All ten canonical gates pass on `e859488`: 4,662 tests / 452 files, typecheck/contracts, production build/artifact, desktop/mobile visual diff 0.000%, build isolation and 52/52 isolated route smoke. Actual production passes four automatic review transitions, pointer resumption, looping, 20 exact author/avatar mappings, three engines, seven widths, reduced motion, 12 direct deployed routes and warm reload. Protected Landing source remains unchanged by the focused correction.
- Gallery's exact linked native document contains pending photography, and the current public payload has no `photoStories`. The three-slot shell and QA-only scroll/reverse/hold/release interaction are complete; three genuine production stories remain a content dependency. QA fixtures are not deployed.
- Rollback reference remains READY: `dpl_6iRKxb9xoxcbQ3gjJ8xQThx5a5wP` / `c119130`. No backend/schema/auth/R2 change was made by this correction. Full source, recordings, screenshots, startup findings and deployment evidence: `qa/final-gallery-review/PRODUCTION-RELEASE.md` and `/Users/masjak/qa/final-gallery-review-production-release.md`.

## Member app redesign (in progress, 2026-11-27, Claude Code) — NOT released

- **Release candidate (2026-11-28): `bb56ecf`** on `redesign/member-app-v01` (local only, not pushed). origin canonical `c119130` is an ancestor → integration = fast-forward. Hotfixes 85620dc/3ab8435/ba11420/dcdf26b present.
  - Checks on `bb56ecf`: 4656/4656 tests, typecheck, build, route smoke 52/52 (incl. /map, /distribution-map), diff --check, public visual 0.000%; `/distribution-map` 320px overflow fixed (4bbae19). `RELEASE_SCOPE=PUBLIC_UI_CHANGE npm run release:check`: all tests pass, then stops at the production build here (no production env) — must run from the canonical checkout.
  - Production today (read-only, 2026-11-28): canonical host `pakloginpak.web.id` (www → apex 308); live `/map` still 308s to `/distribution-map`; live CSP has no OpenFreeMap → both change with this release. Current deployment = rollback target (record its dpl ID in Vercel before promoting).
  - 2026-11-28: branch pushed to origin (`redesign/member-app-v01`, head af1e310). Vercel Preview `dpl_CAhCpcRSnkrRcBHLs3HK5efZqNRq` FAILED at the prebuild guard: "Vercel Preview builds must declare VITE_PLP_RUNTIME_ENVIRONMENT=staging". Fix = branch-scoped Preview env vars like the landing branches use (10 public VITE_* config vars, e.g. copied from Preview (fix/landing-gallery-review-final)); adding them was not authorized in-session. Then redeploy the preview.
  - Concurrent: local canonical checkout has unpushed `5dfec2b` (landing gallery/review fix, branch fix/landing-gallery-review-final) on top of origin c119130 — canonical fast-forward to this branch must wait for / merge that work, never overwrite it.
  - 2026-11-28 (owner-authorized): 10 public VITE_* Preview vars copied from Preview(fix/landing-gallery-review-final) to Preview(redesign/member-app-v01) only (staging runtime, DEV Supabase rlbyswuwtbhssbicgeao, Clerk test instance); production vars untouched. Preview **dpl_2BH43V25wL3s93xT9YsjBsud3Pr1** built OK: https://teamsplitterplp-a7lwrj00k-masjaaks-projects.vercel.app (behind Vercel team SSO; not verified in a browser by the agent — no bypass token created, Chrome extension not connected).
  - QA identities: `scripts/runtime-member-e2e.mjs` (DEV, +clerk_test) now fails at Clerk sign-up "failed security validations" — bot protection active on the dev instance; not bypassed. Limited admin needs superadmin login (agent may not enter passwords). MEMBER-SEC-001/002, MEMBER-QA-001 still NOT run; gates 9/11.
  - NOT done: authenticated E2E / MEMBER-SEC-001/002 / MEMBER-QA-001 (no test identities) → gates still 9/11; owner visual acceptance; real-phone PWA update; production deploy.

- Branch `redesign/member-app-v01`, worktree `/Users/masjak/Developer/teamsplitterplp-member-redesign`, based on local canonical `96be682`; head `HEAD` (see git log). Not pushed, not deployed.
- Source: `PLP-Member-App-V01.3.pen` (read directly, no Pencil MCP). Compare only against `evidence/v01.3/*` exports.
- Done: tokens + shell (Phosphor, Akun), Home, Player Passport, Profile Edit (all states). Batches C, D, D-FINAL and E done; F done except authenticated checks (see MEMBER-REDESIGN-IMPLEMENTATION.md, MEMBER-PERFORMANCE-REPORT.md). Canonical 56e8768 merged into the branch (c2840ee). Release prep (2026-11-27): canonical c119130 merged (a37171c) — canonical is an ancestor, so integration is a fast-forward of production/plp-canonical to this branch after acceptance. Gate: 4653/4653 tests, typecheck, build, smoke 52/52 (now incl. /map, /distribution-map), public visual 0.000%. docs/MIGRATION-CLOSURE.md recovered (f9f31f2); gates still 9/11. Map: CARTO replaced by OpenFreeMap Positron (keyless, free) on both /map and /distribution-map — see docs/MAP-PROVIDER.md; CSP connect-src now includes tiles.openfreemap.org. Redesign is frontend-only (no schema changes) and leaves sw.js/PWA update code untouched. Open: test identities for AUTH-01/MEMBER-SEC-001/002/MEMBER-QA-001, owner visual sign-off, real-device PWA update, rollback drill. Scheduler test fixed (c0b2bf7). Release note: vercel `/map` redirect removed on this branch. Logs: `docs/MEMBER-REDESIGN-IMPLEMENTATION.md`, mapping: `docs/MEMBER-DESIGN-MAPPING.md`.
- Visual harness: `npx vite --config qa/member-redesign/vite.config.ts` (synthetic fixtures, not in app build).

## Landing release coordination — issue 17

- PR #18 released Landing commit `0c8c6fc` as `dpl_9P2A3npPAYxNFAcTsL7hqMfja5yh`; all ten canonical gates, native comparisons, and actual production recordings completed. The later member release `ba11420` / `dpl_5xddnxCgADXRk9pwQWoXv33caRfo` replaced its Landing runtime files with the older source.
- The forward candidate preserves the already-live member fixes unchanged and restores the reviewed Landing correction. Fresh Hall module and review-font URLs protect caches populated during the intervening deployment. The later live deployment `dpl_APXNukLmYaUhFf3quS3Hxq3J4wHd` also includes `dcdf26b`; its uploaded runtime-client file matched SHA-1 `8ca279db1063baf4a42392922bd6498d20b1ba66`. That source is preserved unchanged too. Deploy only the canonical union containing both workstreams; do not redeploy a checkout that omits the Landing release.
- The owner selected “Keep Landing-only; report separately” for the observed Clerk startup / CDN cookie diagnostics. This workstream does not repair authentication or backend/migration logic.

## "Loading profil lu Pak..." fix released (2026-11-27, Claude Code)

- Root cause: SignedInWithProfileGate subscribes getMyProfile in a child effect, before ConvexProviderWithClerk's setAuth effect, so the first request carried no token ("Unauthorized"). When the token arrived, PlpRuntimeClient.invalidate() reused that still-in-flight request (`inFlight ??=`) and the gate kept the unauthenticated result. Fix `dcdf26b`: invalidation during a flight marks the watch stale and refetches. Regression test in plp-runtime-client.test.ts.
- Not verified with a real signed-in session (no browser session available to the agent; Clerk bot protection).

## P0 member launch/onboarding fixes released (2026-11-27, Claude Code)

- PRODUCTION: `dpl_5xddnxCgADXRk9pwQWoXv33caRfo` from `ba11420`. Rollback `dpl_B9e7zkkYAhUkfMkkZeXyQYobmNDH`.
- Root causes (reproduced on production):
  1. /app-launch (PWA start, landing CTA) used member-core (`plp_domain.profiles`) although the canonical runtime is on. Profiles created through plp-runtime are invisible there → new members looped to registration / "Aplikasi belum berhasil dibuka". `isSupabaseMemberRuntime` now returns false when VITE_PLP_CONVEX_RUNTIME=enabled.
  2. Clerk's nested steps (/sign-up/verify-email-address, /sign-in/factor-one, /sign-up/sso-callback) had no route → client Not Found / React #418 mid-registration. Added `sign-up.$` / `sign-in.$` catch-alls.
  3. Missing hashed assets (old release in a cached tab/PWA) returned the SPA shell as HTTP 200; the SW cached that HTML as JS → install broken until data cleared. Rewrite now excludes /assets/ (404), SW never caches HTML for assets and bumped cache version (purges poisoned caches on activate), stale tabs reload once on vite:preloadError.
- Verified live: 0 React errors on /, /sign-up, /home, /app-launch, nested auth paths; missing asset → 404.
- Visual workstream: merge `migration/hermes-supabase-20261127` (contains 85620dc, 3ab8435, ba11420).

## Member registration check (2026-11-27, Claude Code)

- No new profile since cutover. Signed-in user "Salman" (existing Clerk user user_3ISg0…, pre-cutover record) signed in 23:18Z and has no profile → onboarding (complete-profile) not finished yet. Owner admin ran membership_reactivated on deleted profile kx77vt… 23:19Z: only updatedAt changed — deleted (anonymized) profiles stay deleted per original rules; reactivation applies to deactivated ones.
- Hermes job execution through Supabase: member.reconciliation_scan every ~15 min writes hermesEventLog (websitePending 232, whatsappPendingRequests 0); WhatsApp connect/disconnect events logged.

## Production admin E2E PASSED (2026-11-27, Claude Code)

- Owner account `masjak` (password via owner-local file, deleted before the run, never printed) on dpl_B9e7zkkYAhUkfMkkZeXyQYobmNDH: session restoration PASS; R2 upload → save → refresh → signed readback → restore PASS; tampered upload token rejected PASS; 26/26 admin routes rendered with 0 Convex requests, 0 runtime errors, 0 page errors (dashboard 22 runtime calls = original widgets live). Test sessions revoked; owner sessions untouched.
- Remaining for full_e2e_regression_verified / clerk_auth_rls_verified / hermes_guardian_jobs_verified: new member registration through the restored sign-up (fresh Hermes admin alert + verification queue + approval), second member for cross-member denial, limited-admin RBAC case.

## P0 fixes released (2026-11-27, Claude Code)

- PRODUCTION: `dpl_B9e7zkkYAhUkfMkkZeXyQYobmNDH` built from `85620dc` (= deployed f38dcdc lineage + fixes; no landing changes). Rollback `dpl_Hg7dg3YYcpTjwDbULH4n3QgJkTia`.
- Member app: signed-out /home, /profile, /complete-profile showed an empty "Daftar dulu Pak" card (Clerk <SignUp routing=path path=/sign-up> renders nothing off /sign-up; latent since pre-migration). Now redirect to /sign-up?redirectTo=<target>. Live: all member entry paths show working sign-in/sign-up forms.
- Admin dashboard: DashboardPage/AdminDashboardWidgets used the Supabase-only summary branch ("Rincian analytics belum diaktifkan"). With VITE_PLP_CONVEX_RUNTIME=enabled the original dashboard + widgets run through plp-runtime (verified on DEV in a browser: signed-in users, landing views, app opens, activity overview, review queue, user activity, landing health, room status, bracket pipeline, RSVP, last announcement; 0 errors). Production dashboard check needs an admin login (owner password via secure input).
- RELEASE COORDINATION: canonical worktree holds the visual workstream's unreleased landing work (bc34fc0, feb69ee incl. 20da920). The P0 release deliberately excluded it; canonical was left at their feb69ee. Visual workstream: merge branch `migration/hermes-supabase-20261127` (contains 85620dc) before your next release so it does not regress these fixes.

## Hermes connected to Supabase (2026-11-27 ~15:47Z, Claude Code)

- Owner authorized: MasJak admin account for E2E (password via secure local input only), Hermes→Supabase, admin-group alerts resume.
- PROD runtime secrets set (values never printed): HERMES_HEARTBEAT_SECRET, PLP_HERMES_INVENTORY_ENABLED, PLP_HERMES_NGOBROL_JID (copied from Convex env), PLP_SIDE_EFFECTS_MODE=production, PLP_RUNTIME_ENVIRONMENT=production, APP_ORIGIN/PLP_EXPECTED_APP_ORIGIN, CLERK_JWT_ISSUER_DOMAIN/PLP_EXPECTED_CLERK_JWT_ISSUER_DOMAIN, and identity labels CONVEX_CLOUD_URL/CONVEX_SITE_URL/PLP_EXPECTED_CONVEX_* (runtimeEnvironment.ts recognizes production only by these deployment-URL strings; they are compared, never fetched). PLP_CRON_MODE, PLP_WHATSAPP_INVITATIONS_ENABLED and VAPID keys deliberately unset → no noon job, reminders, member invitations or push.
- Bridge (owner machine): `plp_ops_bridge.js` `convexEndpoint()` accepts exactly the PROD runtime URL (backup `.bak-20261127`); `~/.hermes/config.yaml` hermes_ops.convex_url = PROD runtime (backup `config.yaml.bak-20261127-supabase`); bridge tests 17/17. Note: the gateway reuses a healthy bridge, so env changes need bridge kill + `launchctl kickstart -k gui/$UID/ai.hermes.gateway` (a bridge-only kill leaves WhatsApp down until the gateway restarts — happened once, ~2 min).
- Evidence: hermesAgents.lastHeartbeatAt advances every minute from 15:47Z (WhatsApp connected, queue 0); bridge log clean after redeploy; `enqueueControlledTest` returned the existing August test event (created=false, delivered) → dedupe/idempotency, no replay; outbound history unchanged 427/103/61. Pending for the gate: one fresh delivery acknowledged through Supabase.

## Hermes controlled-connection preparation (2026-11-27, Claude Code)

- Hermes connection plan that keeps real-member delivery off: set PROD runtime env `PLP_SIDE_EFFECTS_MODE=production` (+ APP_ORIGIN, PLP_RUNTIME_ENVIRONMENT=production, CLERK_JWT_ISSUER_DOMAIN = PLP_EXPECTED_CLERK_JWT_ISSUER_DOMAIN = https://clerk.pakloginpak.web.id, HERMES_HEARTBEAT_SECRET copied from Convex env), leave `PLP_CRON_MODE`, `PLP_WHATSAPP_INVITATIONS_ENABLED` and VAPID keys unset (no noon job, no reminders, no invitations, no push), then allow the runtime URL in the bridge's `convexEndpoint()` and restore `hermes_ops.convex_url`.
- Live producer on connect: `hermesFeatureFlags.admin_bridge` is enabled → new app events would go to the admin WhatsApp group. Pausing it by direct DB write was blocked by the permission system; the owner can switch it off in /admin/hermes (Hermes Ops feature control) or approve admin-group alerts. Not connected yet.
- Queues safe: hermesOutboundEvents 0 claimable; hermesInvitationOutbox 30/30 sent; hermesRuntimeControl plp-hermes desiredState ON.
- Next phase baseline: `docs/BASELINE-member-redesign.md` (contracts, auth boundaries, member route → function inventory, reusable UI, redesign rules).

## Owner confirmations and verification (2026-11-27, Claude Code)

- Owner confirmed: production admin dashboard works, admin login tested manually, Hermes running, Worker deletion approved.
- `tanstack-start-app` DELETED (account 65fb03db…, only the two accidental 2026-11-26 deployments; no routes/domains/bindings). plp-media-dev/prod and plp-public-landing-assets intact; prod signed media 200 and landing images 200 after deletion.
- Clerk in production: a real member session passed runtime JWT verification (issuer https://clerk.pakloginpak.web.id, template `convex`) and `signedUsers:upsertCurrentUserSeen` updated that member's existing record (2026-11-26 15:05Z, no duplicate) — token propagation and identity mapping evidence. Member functions bind identity from the token only (`requireCurrentClerkUserId`), not args. PROD negatives: no token → Unauthorized; forged JWT → rejected; plp_runtime/plp_app/plp_domain not exposed via PostgREST (PGRST106).
- Two-identity cross-member test (`scripts/runtime-member-e2e.mjs`, DEV Clerk test emails) blocked: DEV Clerk bot protection rejects programmatic sign-up ("failed security validations"); not bypassed. Needs two owner-created test member accounts.
- Production admin E2E: fixture admins via SQL are blocked by the permission system; use the owner invite path (`scripts/e2e/prod-admin-e2e.mjs`, now also supports an RBAC-limited second account).
- Hermes actual state: WhatsApp bridge connected (queue 0) but PLP Ops not connected to Supabase (no runtime URL, no heartbeat). Connecting requires PLP_SIDE_EFFECTS_MODE=production, which globally enables notification/push/invitation delivery → owner activation decision.

## Pre-activation verification (2026-11-27, Claude Code)

- Live production on `dpl_Hg7dg3YYcpTjwDbULH4n3QgJkTia`: Convex logs show 0 executions while public, admin, room (incl. server-side OG) and sign-in routes were exercised; only DB cron is `plp-runtime-scheduler` (30/30 ticks HTTP 200 in 30 min).
- Queues before delivery activation: hermesOutboundEvents has 0 claimable (427 delivered / 103 failed / 61 suppressed). 15 community-invite campaigns are `ready` (2026-07-23..09-14); they are sent only by an explicit admin queue action (`queueCampaignImpl`, rejects expired) — the noon job creates its own per-day campaign by idempotency key and does not release them. 494 push subscriptions are preserved.
- Still owner-blocked: admin invite (no `/private/tmp/claude-501/invite` yet), member session, controlled recipients + activation approval, `tanstack-start-app` deletion (still present).

## Release 5 — runtime hardening, admin identities, edge OG (2026-11-27, Claude Code)

- PRODUCTION: `dpl_Hg7dg3YYcpTjwDbULH4n3QgJkTia` from `f38dcdc` (canonical now `5bf455e`, docs after). Rollback target `dpl_J7YvZnvEGm1oWtqRPeWrNeLbZYNu`.
- Gates 8/11 (DEV+PROD): added `all_collections_modeled`, `app_backend_replaced` with `docs/migration/runtime-cutover-evidence-2026-11-26.md`. Remaining: `clerk_auth_rls_verified`, `full_e2e_regression_verified` (need owner admin invite + member session), `hermes_guardian_jobs_verified` (needs owner-approved activation with controlled recipients).
- Fixed: 7 Convex admins missing from plp_app (4 active admins could not log in) → migration `20261126150000` (PROD+DEV). Middleware room OG queried Convex (`convex-error` on every shared room link) → runtime. Convex preconnect removed. Serializable retries (12, jittered) after `scripts/runtime-concurrency.mjs` found 2/12 failures under contention. Scheduler reports `skipped` for concurrently claimed jobs.
- Runtime now bundles notificationActions/pushActions/sheetsBackupActions (web-push verified under Deno) and accepts Convex HTTP API `/api/{kind}` (Hermes bridge compatible); both inert until activation. Attendance modules were always registered (not Node-only).
- Activation checklist (owner approval): copy VAPID_* and HERMES_HEARTBEAT_SECRET plus PLP_* flags from Convex env to Supabase PROD secrets (set PLP_SIDE_EFFECTS_MODE=production, CLERK_JWT_ISSUER_DOMAIN=PLP_EXPECTED_CLERK_JWT_ISSUER_DOMAIN=https://clerk.pakloginpak.web.id, APP_ORIGIN, PLP_RUNTIME_ENVIRONMENT=production, PLP_CRON_MODE=production); allow `https://suvtgnqkjbafvaqcnpes.supabase.co/functions/v1/plp-runtime` in `convexEndpoint()` of `~/.hermes/hermes-agent/scripts/whatsapp-bridge/plp_ops_bridge.js` and restore `hermes_ops.convex_url` to that URL; test with the owner's own recipients first.

## Release 4 — scheduler + hydration fix (2026-11-26 late night, Claude Code)

- PRODUCTION: `dpl_J7YvZnvEGm1oWtqRPeWrNeLbZYNu` from `98d6c77`. Rollback target `dpl_4BEWC6FS1eGr37rXrX8rPKBQ3cJG`.
- React #418 root cause: vercel.json serves the prerendered `/spa-shell` document for every non-root URL; RootApp branched on the real pathname during hydration. Fix: shell documents (marked by `<meta name="plp-spa-shell">`, which survives postbuild) hydrate with the masked path, then the real path after mount. Live: 0 page errors on /, /admin, /merch, /sign-in; staged: 0 on 11 routes.
- Scheduler: `supabase/runtime/scheduler.ts` (outbox `_scheduled_functions`, crons, leases, retries, retention) driven by pg_cron every minute (`plp_runtime.scheduler_tick_v1`, Vault secrets `plp_scheduler_secret` / `plp_runtime_url`, Edge secret `PLP_SCHEDULER_SECRET`). DEV+PROD: `rooms:autoCloseRegistrations` runs every minute (HTTP 200 reports in `net._http_response`). External side effects remain OFF (`PLP_SIDE_EFFECTS_MODE` unset in Supabase), so crons.ts registers nothing else; notification delivery, invitation batches, match reminders and Hermes stay inactive until the owner approves activation with controlled recipients.
- Hermes safety: all 591 historical `hermesOutboundEvents` are delivered/failed/suppressed; `claimOutbound` only claims pending/retry/expired-processing, so connecting Hermes cannot replay them.
- Convex prod env inventory: no Google Sheets credentials were ever configured (Sheets backup had nothing to carry over). VAPID keys and HERMES_HEARTBEAT_SECRET exist on Convex and are needed for push/Hermes activation.
- Owner-run harness: `scripts/e2e/prod-admin-e2e.mjs` (invite code via a private file, deleted on read, never printed).
- Cloudflare: `tanstack-start-app` verified to have no routes, domains, workers.dev subdomain or bindings except the rotated SIGNING_KEY; media Workers independent. Deletion still blocked by the permission system (owner runs it).

## Release 3 — Convex-compatible Supabase runtime live (2026-11-26 night, Claude Code)

- PRODUCTION: `dpl_4BEWC6FS1eGr37rXrX8rPKBQ3cJG` from `27f2fc0` with Vercel production env `VITE_PLP_CONVEX_RUNTIME=enabled`. Rollback target `dpl_DFhxdvCYLWmnqMnXNGAbkYiNMjoc` (see docs/RELEASE-ROLLBACK.md); removing the env flag and rebuilding also returns to the previous routing.
- Architecture (owner decision): `plp-runtime` Edge Function runs the unchanged `convex/*.ts` functions on Supabase. Source `supabase/runtime/`, bundle via `node scripts/runtime/generate-modules.mjs && node scripts/runtime/build.mjs` (output gitignored), deploy `supabase functions deploy plp-runtime --remote=<ref> --no-verify-jwt --use-api`. Data: `plp_runtime.documents` (seeded from the immutable `compat_documents`, 0 payload mismatches DEV and PROD). Settings collections read/write `plp_app.*_settings`; admin auth (`adminSessions/adminAccess/admins`) is read-only from `plp_app` (plp-admin owns login/RBAC). Identity: Clerk JWT template `convex`, issuer secret `PLP_CLERK_JWT_ISSUER` (PROD `https://clerk.pakloginpak.web.id`). Clerk config unchanged.
- Storage: R2 via `cloudflare/workers/plp-media` (`plp-media-dev` / `plp-media-prod` Workers, deploy with `--config wrangler.toml --env ""|production`; NEVER run wrangler from the repo root, the root wrangler.jsonc is the app). Signed capability reads, expiring signed uploads/deletes, metadata registered only with runtime-signed tokens. Secrets `PLP_MEDIA_URL`, `PLP_MEDIA_SIGNING_KEY` (Supabase) / `SIGNING_KEY` (Worker). 137/137 `_storage` records match source sha256/size.
- Client: `src/lib/plp-runtime-client.ts` (ConvexReactClient-compatible) returned by `getConvexClient()`; realtime invalidation via `public.plp_runtime_table_versions_v1`.
- Verification: `npm test` 4577/4577; runtime unit tests 17; `scripts/runtime-integration.mjs` DEV 6/6 (R2 upload → register → save → refresh → signed readback, RBAC, invalid session, tampered token, replacement cleanup); DEV local crawl with flag: 26/26 admin routes, 0 runtime errors, 0 Convex; staged and live PROD: landing pixel-identical, public/member/admin entry routes 0 Convex, 0 runtime errors; PROD runtime read/media/CORS checks pass.
- NOT YET: scheduled-function processor (`_scheduled_functions` outbox accumulates; notification delivery/campaign batches/purge do not run — dispatch stays off), Node-runtime actions (push, notificationActions, sheetsBackup, attendance) not ported, Hermes/Guardian worker on Supabase, PROD upload test and logged-in admin/member browser E2E on the production domain (owner invite code / member test pending), `/jadwal`-style React #418 hydration warnings (pre-existing, recoverable).
- OWNER ACTION: delete the Cloudflare Worker `tanstack-start-app` (accidentally deployed from the repo-root wrangler.jsonc at 2026-11-26 10:56Z; its signing key was rotated, deletion was blocked by the permission system).

## Release 2 — 2026-11-26 night (Claude Code)

- PRODUCTION: `dpl_DFhxdvCYLWmnqMnXNGAbkYiNMjoc` from `582e0a6` (canonical now `2ca0147`, docs only after). Rollback target `dpl_83TZXV6ggtuzxgy1L2fKbA4PpHAo`. `/about` (landing summary stats + allowlisted R2 images) and `/turnamen` (`plp_public_tournament_list_v1`, migration `20261126120000`, DEV+PROD) restored, Convex-free; verified on the staged build and live domain with real PROD data.
- Rollback drill executed on production 10:36:32Z–10:37:13Z (both directions ~20 s). `docs/RELEASE-ROLLBACK.md` is the release/failback checklist. `rollback_plan_verified` PASSED in DEV and PROD → gates 6/11.
- Remaining scope measured: 328 distinct Convex operations still referenced from `src/` (largest: tournaments 42, merch 25, players 24, rooms 22, auth 18, brackets 16, profiles 15, landingAssets 15), backed by ~81.5k lines in 206 `convex/*.ts` files. Remaining gates (all_collections_modeled, app_backend_replaced, clerk_auth_rls_verified, full_e2e_regression_verified, hermes_guardian_jobs_verified) depend on replacing them. Approach decision pending with the owner (per-operation SQL ports vs. running the existing Convex handlers on a Postgres document runtime).
- `/jadwal` logs React #418 hydration warnings on production before and after these releases (pre-existing).

## Production release — 2026-11-26 evening (Claude Code)

- PRODUCTION: `dpl_83TZXV6ggtuzxgy1L2fKbA4PpHAo` from `production/plp-canonical` @ `107fd1e` (pushed, fast-forward from `993276f`), staged with `vercel deploy --prod --skip-domain`, verified, then promoted. Serves `pakloginpak.web.id` and `www`. ROLLBACK TARGET: `dpl_4dCMnnSeSrmNRbkCGvXm7SadzxTc` (previous production, PR #16 landing). Backend changes are additive; the previous frontend's operations stay allowed, so `vercel promote dpl_4dCMnn…` is a safe rollback (not exercised).
- `/admin/*` on production mounts the canonical admin (login, shell, nav, header, capability gate) without Convex. Supabase-ready: dashboard, Kelola Admin, team management/teams, member verification (embedded Supabase queue/manual approve/profile-update review). Other modules show "Modul sedang dipindahkan…" inside the shell and never mount Convex code. `/admin/recovery` still exists. List: `SUPABASE_READY_ADMIN_PATHS` in `src/lib/plp-supabase-admin.ts`.
- Source write cutoff: owner-authorized. Final exports 08:29Z (docs) and 08:29:55Z (storage) byte-identical; 137/137 storage records. Hermes bridge Convex polling disabled (`~/.hermes/config.yaml` hermes_ops.convex_url removed, backup `config.yaml.bak-20261126-convex-cutoff`); 0 Convex calls observed after. `source_deltas_synced` PASSED in DEV and PROD (evidence `docs/migration/convex-source-write-cutoff-2026-11-26.json` @ 75eec08). Gates now 5/11 in both.
- PROD migrations: 64 (added 20261126005822, 005835, 050743, 050857 settings import, 090000 portal status, 091000 rooms registration columns). DEV: 74. Settings rows imported in both (mabar newer runtime timestamps kept). `plp-admin` deployed to DEV and PROD from 844050d: PROD allowlist adds dashboard, settings, admin settings and admin-management ops; member claims and registration open/close stay 503; `saveAdminSettings` rejects merch `orderingMode`.
- Verification: `npm test` 4548/4548; typecheck PASS; ESLint clean on changed files (repo-wide lint has 2,327 pre-existing Prettier errors); staging build PASS; route smoke 50/50; `scripts/admin-edge-integration.mjs` DEV 11/11 and PROD 10/10 (PLP_TARGET=prod, no-change mode); `scripts/e2e/admin-supabase-crawl.mjs` on local DEV: 26 admin routes, 0 Convex requests, 0 page errors; staged and live production: landing pixel-identical to previous production at equal Hall scene state (desktop+mobile), member/public routes identical, 0 Convex requests.
- NOT VERIFIED: authenticated admin browser login on the production domain (creating a PROD test superadmin was blocked by the permission system; owner login needed), authenticated member E2E, R2 upload (no endpoint yet), `/about` and `/turnamen` (error boundary before and after this release: still Convex-backed).
- Remaining Convex-bound: admin modules other than the ready list; public `/about`, `/turnamen`; member app features beyond profile core; merch ordering readiness; community settings uploads (needs R2 upload Worker); Hermes replacement worker.

## Continuation — 2026-11-26 (afternoon, Claude Code)

- Candidate branch `release/plp-v02-production-candidate-20261123` (worktree `/private/tmp/plp-v02-release-candidate`), unpushed. New commits on top of `2a925c7`: `1c63ca8` merge of production landing `85dd93b`, `2603da7` cutover evidence, `91b4b23` team catalog, `889d9e4` mabar/portal settings, `92f7559` architecture test.
- Production serves `85dd93b` (`dpl_5V3B3Z8UqjEsJowR6GmioSDwVhQU`, branch `fix/plp-landing-production-visual-recovery-20261123`, also `origin/production/plp-canonical`). That is the approved visual; it is now merged into the candidate. 12 tests (landing V3/ReleaseA/Editorial + merch QuickView) already fail on `85dd93b` itself; they remain failing and are not regressions.
- CORRECTION: the candidate RootApp still sends every production `/admin/*` path to `AdminRecoveryPage` (`prodCoreCutover && isAdminPath`). Only exact staging `/admin` mounts the canonical dashboard.
- Source write cutoff evidence: `docs/migration/convex-source-write-cutoff-2026-11-26.json`. Convex logs (07:20–08:01Z) show 202/202 executions rejected: "exceeded the free plan limits, so your deployments have been disabled" (includes write-capable Hermes actions; an external Hermes worker still polls every minute). A fresh export (07:22:21Z, sha256 `b09c0098…`) is byte-identical to the 04:33Z export across all 143 jsonl files (71 tables / 63,571 docs). DEV/PROD `source_deltas_synced` gate rows were NOT changed: the update was blocked pending owner approval. Settings import `20261126050857` and the dashboard RPC stay gated on it.
- Settings wiring: team catalog (`getAdminSettings`/`saveAdminSettings`, collection `teamCatalogSettings`) and mabar/portal (`getSettings`/`ensureDefaultSettings`/`saveSettings`/`setPortalStatus`) now use plp-admin when `isSupabaseAdminRuntime`. Merch `orderingMode` stays on Convex: `setOrderingMode` enforces catalog readiness with no Supabase contract yet. CommunityForm needs an R2 upload path that does not exist (no upload worker/presign; wrangler is authenticated). communityInviteSettings has no admin form caller (only campaign ops).
- Live state: DEV 71 / PROD 58 migrations; PROD lacks `plp_settings_v1`, `plp_admin_settings_v1`, `plp_admin_dashboard_summary_v1`, `plp_public_portal_status_v1`. Gates 4/11 in both.
- Tools: Supabase CLI 3.2.0 at `~/.npm/_npx/b96a6bd565c470ce/node_modules/.bin/supabase` is authenticated (`db query --remote=<ref> --read-only`). Vercel CLI at `~/.npm/_npx/69f9afb961c37556/node_modules/.bin/vercel`. `npx convex logs/export --deployment mellow-ermine-742` works read-only.

## Current migration and recovery continuation — 2026-11-26

This section supersedes the 2026-11-23 checkpoint below for current DEV, Preview, and release-candidate status.

- The isolated candidate is `/private/tmp/plp-v02-release-candidate`, branch `release/plp-v02-production-candidate-20261123`. PR #15's corrected dashboard migration/test are reconciled locally; the PR remains draft, with no merge or push. Existing worktree edits and other worktrees were preserved.
- The branch-scoped Preview bindings for `fix/plp-dashboard-schema-preflight-20261124` still target staging, DEV Supabase, the non-production Convex deployment, and the Clerk test issuer. The previously verified Preview deployment `dpl_5o51HXkDzPsW5mtkCCsksBLGjDR6` remains a Preview of PR head `94a6b496`; this execution made no Preview redeploy or production Vercel change. Local Vite, using the actual branch values, returned HTTP 200 for `/admin`.
- DEV has 71 tracked migrations. Applied versions `20261126005822 plp_settings_runtime_schema`, `20261126005835 plp_admin_dashboard_runtime`, and `20261126050743 plp_admin_settings_runtime` match their local SQL byte-for-byte by SHA-256. Pending source import is `20261126050857_plp_settings_source_import.sql`; it is deliberately unapplied because the source write cutoff is not attested. PROD remains at 58 migrations.
- Read-only production Convex export `mellow-ermine-742`, timestamp `2026-11-26T04:33:59.772Z`, SHA-256 `81c0794e7ffc89f56a73440cf8cbfdcecf59a929d14d70fbf715e4d5062ce43c`, matched all 71 collections / 63,571 documents with zero inserts, updates, or deletes. All 137 storage metadata records matched. This establishes zero net deltas only through the export timestamp; no write freeze is attested. DEV and PROD `source_deltas_synced` remain BLOCKED (4/11 gates passed in each project); no gate was changed and no production import occurred.
- A transactional DEV dry-run of the pending source import inserted the four absent settings rows, preserved the existing mabar row and newer `updatedAt` / `portalUpdatedAt`, and passed assertions for matching ID/source run and all five row counts. The transaction rolled back, including its temporary gate update. Runtime counts remain mabar=1 and merch/community/community-invite/team-catalog=0. The source invite mode is `controlled_test`; fixtures reject `production_enabled`, and no campaign or delivery operation was called.
- Applied DEV migration `20261126050743` adds `plp_admin_settings_v1` for merch, community, community-invite, and team-catalog settings with per-capability authorization, field validation, and service-role-only execution. `plp-admin` is ACTIVE DEV v13 (`verify_jwt=false`); PROD remains v3. Authenticated Edge requests verified login/current-admin/access, read → write → refreshed readback for all four settings, a team-catalog RBAC denial (403), production invitation mode rejection, and dashboard summary fail-closed (503) while source reconciliation is blocked. Temporary test accounts, login attempts, and settings rows were deleted and follow-up counts were zero. The existing settings admin forms are still wired to Convex; these new contracts are not yet their UI backend.
- The exact staging `/admin` route now skips the Convex provider, push lifecycle, Convex capability query, dashboard queries, header search, and Convex notification reads. Supabase admin session/access/dashboard RPCs are selected for that route. Authenticated browser request capture is NOT VERIFIED because isolated Chromium did not launch in this environment; direct authenticated Edge runtime tests passed. Do not count static Convex imports as active requests. Other admin/member/community paths, including the settings forms, still have Convex callers; the inventory's 191 `anyApi` entries are source references, not an active-runtime count.
- Verification: `npm test` PASS (416 files, 4,413/4,413); `npm run typecheck` PASS; `npm run build` PASS; `npm run check:route-smoke` PASS (50/50 offline-fixture routes, zero runtime errors/external attempts); three DEV SQL fixtures PASS transactionally; DEV security/performance/health advisors returned no lints. No production database, Edge Function, or deployment changed. No GitHub push occurred.

## Historical migration and recovery checkpoint — 2026-11-23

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

## Release C — P0 squad logo upload fix (2026-11-30, Claude Code) — DEPLOYED
- Root cause, reproduced in Chrome on production: CSP `connect-src` lacked `https://plp-media-prod.palevvi-bfg.workers.dev`, so the browser blocked every signed R2 upload POST ("Upload gambar gagal"). PROD had 0 new `_storage` rows in the last 12 h. Reads worked (`img-src https:`). This affected every browser upload to R2, not only squad logos. Fixed in `vercel.json` (prod + dev hosts); regression `src/lib/media-upload-csp.test.ts`. After the deploy, the live probe reaches the Worker.
- Logo limit 2,097,152 B in `convex/logo_rules.ts`. Form and backend (`assertValidLogo`) share it; the Team Splitter logo upload must reuse it. Corrupted images are rejected via `createImageBitmap` before upload. Helper text "Upload logo squad dalam format PNG, JPG, atau WebP. Maksimal 2 MB." Preview, replace, loading state and retry already existed.
- Tests: backend accepts 512 KB / 1.5 MB / exactly 2 MB and rejects 2 MB+1, SVG, unauthorized and unverified upload URLs; form covers the same sizes, wrong format, corrupt file, failed upload then retry. Full suite 4848/4848, typecheck PASS.
- Deploy: runtime DEV → PROD (from `d9dbcfd`; smoke: unauthenticated upload URL → Unauthorized, public query OK). Rollback = build from `e83e500` and redeploy. Vercel `dpl_8N9sfmLGuSBD8DgFNWwtP4F95fqf` → `dpl_GngTp7HKBT4R59jyDnnPHECasBSP` (rollback `npx vercel promote dpl_8N9sfmLGuSBD8DgFNWwtP4F95fqf`). Owner's Squad Clash room `jd73j49c…` / tournament `s573zhkv…` were not touched.
- NOT VERIFIED: real signed-in member upload → submit → reload (no member session available to the agent). Owner: retry the squad registration on the same page.

## Release C — P0 live-data audit (2026-11-30, Claude Code) — DEV applied, PROD PENDING
- Commit `841f405`: migration `20261130120000_plp_public_landing_summary_live.sql` + `scripts/public-landing-summary-live.test.ts`.
- Confirmed stale (PROD counts, snapshot vs live): signedUsers 995/1000, profiles 873/879, rooms 8/12, reviews 75/76. `plp_public_landing_summary_v1` (Landing + /about) read `plp_domain.*` and counted lowercase `'open'` rooms → activeRoomCount was always 0. Now reads `plp_runtime.documents`, Open/Closed listed rooms like `convex/landingStats.ts`, hides test/trashed events. Same output shape.
- Applied on DEV (verified: no `sourceSnapshotDate`, active 2). PROD apply was denied by the agent permission classifier. Owner: `npx supabase db query --remote=suvtgnqkjbafvaqcnpes --yes -f supabase/migrations/20261130120000_plp_public_landing_summary_live.sql`. Rollback: re-run `20261127064200_plp_public_review_avatar_projection.sql`. The function body was already run read-only on PROD: active 5, members 1000, reviews 20, seasons 10. No frontend deploy needed.
- Not stale: `/turnamen` (fixed in C4); `plp_admin_dashboard_summary_v1` still reads the snapshot but has no production caller (dashboard uses plp-runtime). Announcements, Team catalog and Mabar settings use plp-admin on `plp_app.*_settings`, the same tables the runtime uses. Member Home, /jadwal, rooms, brackets, Team Management and cards read plp-runtime (live documents).

## Release C — checkpoint 2026-11-30 (C4) — DEPLOYED TO PRODUCTION (owner approved)

- HEAD `94c67e6`. Gates: vitest 4835/4835, typecheck + contract, build, route smoke 52/52.
- PROD: migration `20261130090000` applied (DEV then PROD), runtime v12 → **v13**, Vercel `dpl_JeHMLhWCGdNzXTqBf6qK6UWdpqqk` → **`dpl_8N9sfmLGuSBD8DgFNWwtP4F95fqf`**. Rollback: re-run `20261126120000_plp_public_tournament_list.sql` via `npx supabase db query --remote=<ref> --yes -f`; runtime from `cfa6f22`; `npx vercel promote dpl_JeHMLhWCGdNzXTqBf6qK6UWdpqqk`.
- **Team Splitter draft**: `tournament.teamDraft` + `tournaments:saveTeamDraft` (lenient: pool, incomplete teams) and `tournaments:publishTeamDraft` (team count, size, captains, nobody unassigned; then existing `generateTeams` role check + roster lock + member notification, names/captains applied, draft cleared; one transaction). UI `TeamDraftBoard` replaces the V2 preview/save/edit/lock sequence whenever the V2 roster is unpublished and the eligible count fits. Rules: `convex/team_draft_rules.ts`; ops: `team-draft-ops.ts`. Old `TournamentGenerationPreview`/`random-teams`/hook preview actions are now unreachable for V2 (left in place; remove later). Team logo upload: NOT DONE.
- **One event URL**: `/tournament/$id` forwards to `/room/$roomCode` (route kept for stable links); admin has one "Salin link event". Hub bracket section now shows per-stage standings (`StageStandings`). The per-participant page `/tournament/$id/player/$pid` is unchanged.
- **Dummy isolation**: member history skips test/trashed rooms. `/turnamen` RPC now reads live `plp_runtime.documents` (was frozen 26-Nov snapshot `plp_domain.rooms`/`compat_documents`, missing 3 of 11 PROD rooms) and hides test/trashed rooms. Other public RPCs reading `plp_domain.*` (landing summary, published content, admin dashboard summary, review avatar) likely have the same staleness: NOT FIXED.
- Admin view now exposes `squadCapacity` (rail showed "?") and `teamDraft`.
- Browser (Ego-Lite, read-only): `/turnamen` lists 3× SQUAD CLASH + "testroom" (real, unflagged PROD rooms — owner may trash). `/tournament/<id>` → sign-up (no member session in profile): redirect NOT VERIFIED in browser.
- NOT DONE: acceptance scenarios A/B (need DEV member sessions: Clerk bot protection + Vercel SSO), Pencil page groups, Squad/Player/Match card redesign beyond existing cards, new notifications/formats, team logo upload.

## Release C — checkpoint 2026-11-30 (C3) — DEPLOYED TO PRODUCTION (owner approved)

- PROD `plp-runtime` v11 → **v12** from `925c19b` sources; smoke: `trashEvent`/`updateTeamDetails` resolve, public queries OK. Rollback: check out `e97a329`, `node scripts/runtime/build.mjs`, redeploy to `suvtgnqkjbafvaqcnpes`.
- Vercel production `dpl_E9ytmGa3w5rLL7A94z3khFGVdaej` → **`dpl_JeHMLhWCGdNzXTqBf6qK6UWdpqqk`** (`vercel deploy --prod` from this checkout, aliased pakloginpak.web.id). Rollback: `npx vercel promote dpl_E9ytmGa3w5rLL7A94z3khFGVdaej`. `/`, `/jadwal`, `/admin/tournaments`, `/room/fqv662` return 200.
- Ego-Lite (MasJak, read-only): event list loads (10 events), status filter includes "Trash", completed event has no Hapus; wizard Squad Clash preset → "Jumlah squad / 8 squad / 8 × 5 = 40 pemain inti, maks 2 cadangan" (not submitted). NOT VERIFIED: /jadwal capacity text (no capacity lines rendered in that session), trash/restore/purge clicks, team rename in a real review roster, member captain label.

- Commits after `fea7a9a`: `1ff91e9` test events + locked-down purge, `2e758b4` team rename/captain, uneven-count guidance, member captain label. Gates: vitest 4823/4823, typecheck + contract, build, route smoke 52/52. DEV `plp-runtime` redeployed from this HEAD; new mutations resolve.
- Purge policy: `tournaments:deletePermanent` refuses every non-test event; `rooms:deleteRoomWithCascade` refuses non-test rooms, test rooms not in Trash, and rooms that still have a tournament. Test events (`createEvent testEvent`, wizard "Event uji (dummy)", `rooms.isTestEvent`) are hidden from `/jadwal`, `/t`, active-room pickers, community/landing stats and public content; reachable by direct link; Trash shows "Hapus permanen" only for them (tournament then room).
- Squad unit now also in `/jadwal`, admin RoomStatusCard, workspace Overview and readiness rail (`listRoomsWithCounts` carries squad counts).
- Team Splitter: `tournaments:updateTeamDetails` (rename 2–40 unique, captain from roster; only while rosterStatus=review). "Setujui & kunci roster" renamed "Publikasikan team" (it was already the publication + notification step). Uneven counts show the exact shortfall/excess and the fix. Member team card shows "Kapten".
- NOT DONE: free move of a single player / unassigned pool (server requires full role-valid teams), team logo upload, Event Hub/Player Card/Squad Card redesign, single URL redirects, new formats/presets/notifications, Pencil page groups, authenticated browser E2E, PROD.

## Release C — checkpoint 2026-11-30 (C2: Trash, squad capacity, Team Splitter board) — PROD RUNTIME DEPLOY BLOCKED

- Commits on `production/plp-canonical`: `94509fc`+`ab4efc1` Trash, `2f45a04` squad capacity, `a7a2ad5` Team Splitter board. Gates: vitest 480 files / 4804+ PASS (one known load flake `TournamentSubstitutionPanel.lifecycle` passes alone), typecheck + Convex contract PASS, build PASS, route smoke 52/52 (offline fixture).
- **Trash (replaces hard delete):** `tournaments:trashEvent` / `tournaments:restoreEventFromTrash` (`convex/event_trash_handlers.ts`). Trash = room `Archived` + registration closed + `deletedAt` on room and linked tournament (tournament archived with `archivedFromStatus`). Nothing is deleted. Restore clears `deletedAt` and leaves the event ARCHIVED (no reopen, no republish, no notifications); admin reopens via existing archive restore. Refused for ongoing/completed tournaments, Finished rooms, or any match result (archive instead). Idempotent. State machine in `convex/event_trash.integration.test.ts`. UI: event list "Trash" filter + per-row Hapus/Pulihkan; Settings "Danger Zone" and legacy room "Hapus Room" now move to Trash. The backend hard-delete mutations (`deletePermanent`, `rooms:deleteRoomWithCascade`) still exist but have no UI entry.
- **Squad capacity:** squad_v1 events count squads: list "2 / 8 squad disetujui · N menunggu review · M slot tersisa", next action "Review N squad", wizard "Jumlah squad / 8 squad (40 pemain inti)", member room "x dari 8 squad disetujui". Data: `squadCounts()` in `convex/tournament_list_counts.ts` (list rows + `roomTournamentSummary.getForRoom`). NOT changed: `/jadwal` room list and admin `RoomStatusCard` still show player slots (no tournament data there).
- **Team Splitter:** all team rosters visible (were collapsed); tap player → tap player on another team swaps (server re-validates); "Acak team" = random within assigned role (`random-teams.ts`), so sizes/role coverage hold. Uneven counts, captain, rename, manual unassigned pool: NOT DONE.
- Runtime: DEV `plp-runtime` deployed from `a7a2ad5` (was v22, sha ca102d4d); smoke: new mutations resolve (arg validation), public query OK. **PROD NOT DEPLOYED** (agent permission denied) — still v11. **Frontend NOT deployed**; do not deploy it before PROD runtime (Trash/squad UI would call missing functions). Release: `node scripts/runtime/build.mjs && npx supabase functions deploy plp-runtime --project-ref suvtgnqkjbafvaqcnpes --no-verify-jwt --use-api --yes`, smoke, then `vercel deploy --prod`. Runtime rollback: build from `e97a329` and redeploy. Frontend rollback: `dpl_E9ytmGa3w5rLL7A94z3khFGVdaej`.
- Still NOT STARTED in Release C: Event Hub/Player/Squad cards redesign, single URL redirects, extra formats/presets, new notifications, remaining Pencil page groups, authenticated E2E.

## Release C — checkpoint 2026-11-30 ~00:30 WIB (C1 slice live; most of C NOT STARTED)

- Discovery (prod, read-only, Ego-Lite MasJak): event creation is ALREADY unified — `/admin/tournaments/new` 4-step wizard (Event → Kapasitas → Waktu → Review) creates room + tournament together. Workspace `/admin/tournaments/<id>` already has tabs Ringkasan / Peserta & waiting list / Format / Lifecycle & riwayat / Bracket Match, a state-derived "LANGKAH BERIKUTNYA", format consequence preview (groups, match count, BYE) and group review. Real friction found: list clutter (11 events, 8 archived incl. 5× "PLP Tourney Season 3"), "Needs Attention" on every old casual room, duplicate breadcrumb.
- **OWNER ATTENTION:** the real "SQUAD CLASH" event is room `fqv662` — Solo Only, registration Closed, 0/40, deadline 2026-11-30T17:00Z, NO linked tournament. It does not use the released squad tournament flow (Buat event → Squad Clash preset). Not changed by the agent (real public event; needs owner decision).
- Shipped: `9cd9c4b` → Vercel `dpl_E9ytmGa3w5rLL7A94z3khFGVdaej` (rollback `dpl_66PsoHThGhXuNz6HcZJmRwawu75o`). Runtime v11 / worker 5bb8b26b unchanged. Event list defaults to "Aktif (tanpa arsip)"; Needs Attention only for live unlinked rooms (`roomNeedsAttention`); list page uses shell breadcrumb only. Tests 477 files / 4790 PASS, typecheck, build, smoke 52/52. Prod check: list 3 of 11, no duplicate breadcrumb, 4 Needs Attention badges (3 live rooms + panel).
- NOT STARTED (remaining Release C): random/manual team-formation changes, extra formats/presets, member event-page changes, new event notifications (team publication, completion), remaining Pencil page groups, authenticated DEV E2E (blocked: Vercel SSO + Clerk DEV accounts), real Inbox/push, media upload E2E. Formats in UI: 6 options + `group_to_double`/`custom` in model; the 2 formats beyond the 4-format matrix are Round Robin → Single and Round Robin → Double (covered by the hybrid test for → single only).

## Release B — 2026-11-29 ~23:50 WIB (DEPLOYED TO PRODUCTION)

| Component | Previous | New | Rollback |
|---|---|---|---|
| Supabase DEV `plp-runtime` | v21 | v22 (from 5c1d2f4) | redeploy previous source |
| Supabase PROD `plp-runtime` | v10 (sha f09daeb9) | v11 (from 5c1d2f4) | `~/Developer/plp-rollback/prod-runtime-v10-20261129/index.ts` (downloaded live v10 source): copy to `supabase/functions/plp-runtime/index.ts`, `npx supabase functions deploy plp-runtime --project-ref suvtgnqkjbafvaqcnpes --no-verify-jwt --use-api --yes` |
| Vercel production | `dpl_BgHsjsEUUrKqBPAK5NcLMjgj7zEt` | `dpl_66PsoHThGhXuNz6HcZJmRwawu75o` (CLI `vercel deploy --prod` from 5c1d2f4), aliased pakloginpak.web.id + www | `npx vercel promote dpl_BgHsjsEUUrKqBPAK5NcLMjgj7zEt` (or `vercel rollback`) |
| Worker `plp-public-landing-assets` | `b8990560` (no runtime) | `5bb8b26b` with `RUNTIME_URL` var + `RUNTIME_PUBLISHABLE_KEY` secret (public anon key) | `npx wrangler rollback b8990560-0c38-4fb6-9802-c3ad2240143b --config wrangler.toml` |

- Access: Supabase CLI now sees pakloginpak-dev and pakloginpak-prod; functions list/deploy work on both (deploy needs `--yes` in agent mode).
- Migrations: none needed (no migration file changed since PROD v10); PROD has all tracked migrations except the two never-applied `20261122*`; DEV lacks `20261127064200` (pre-existing).
- DEV/PROD runtime API smoke (public key): `merch:getLandingShowcase` (createdAt present), `landingAssets:listPublic` (imageUploadedAt present, all null), `listUpcomingEventPublic`, `community:getCommunitySettings` success; `tournamentSquads:getMine` went from "not found" (PROD v10) to argument validation (exists).
- Production Ego-Lite smoke (MasJak, saved credentials, read-only): login OK; Ringkasan overview + breadcrumb live with real data; `/admin/tournaments/new` lists all 6 formats incl. Group Stage + Playoffs; "Pakai preset" sets Group Stage + Playoffs, 5v5, squad registration on (NOT submitted). `/`, `/about`, `/turnamen`, `/admin` at 1440/768/390/320: horizontal overflow 0, broken images 0 (window capped emulated 1440 to 1309).
- Worker: 7 public images byte-identical before/after both worker deploys; all slots have imageUploadedAt null, so nothing changes until an admin uploads after 2026-11-30T00:00Z.
- NOT VERIFIED: authenticated DEV E2E (staging behind Vercel SSO; Ego-Lite has no Vercel session; DEV member accounts blocked by Clerk bot protection), member squad registration/logo upload, real Inbox delivery, native push, a live 8-squad run (engine verified by automated tests only).
- Visible change: landing merch now shows only products created or explicitly re-published after the cutoff; the existing "PLP Horror Story Tee" (no `landingPublishedAt`) falls back to the bundled archive until an admin toggles Show on landing off and on.
- Release C (admin route redesign) NOT STARTED. Correction: no Pencil tool is needed — `PLP-Admin-Dashboard-V01.1.pen` is plain JSON (v2.22; read frames with `json.load`), plus specs in the same folder (`ADMIN-UX-REDESIGN-V01.md`, `ADMIN-V01.1-DESIGN-SYSTEM-SYNC.md`, `ADMIN-IMPLEMENTATION-PLAN.md`). Frames: 18 page groups × 1440/1024/768/390/360/320 (Overview done; Verifikasi member, Database member, Player Badges, Turnamen, Tim, Bracket Match, Pengumuman, Moderasi review, Inbox admin, Community Settings, Landing Assets, Merch, Hermes Ops, Analytics, Backup Center, Kelola admin remain) + tournament manager set (overview, participants, Team Balancer, bracket generator/board, schedule, result management, settings) + ~20 workflow dialogs/drawers.

## Checkpoint 2026-11-29 ~23:30 WIB (Release A live; Release B blocked on Supabase)

- Release A DONE: Worker `plp-public-landing-assets` version `b8990560-0c38-4fb6-9802-c3ad2240143b` (was `60517cce-3708-4121-b1d6-bfcb4f39b174`, the rollback target: `npx wrangler rollback 60517cce-3708-4121-b1d6-bfcb4f39b174 --config wrangler.toml` from the worker folder). Bindings: R2 `PUBLIC_LANDING_R2` → `plp-media-prod` only; no `RUNTIME_URL`, so it always serves the verified fallback art (the 07:00 WIB toggle risk does not exist live). All 7 public images byte-identical before/after (sha1 prefixes in scratch evidence); query strings and other keys still 404; `/` and `/about` 200. `wrangler.toml` now committed; ALWAYS pass `--config wrangler.toml` (without it wrangler picks the repo-root app config).
- Git: pushed fast-forward to `origin/production/plp-canonical`. Vercel production branch is `main`, so this branch only builds Previews; production frontend unchanged (`dpl_BgHsjsEUUrKqBPAK5NcLMjgj7zEt`, rollback target).
- New code (TESTED LOCALLY, needs plp-runtime deploy): merch explicit landing publication (`landingPublishedAt`), notifications for tournament participant selection (roster lock) and room decisions (`markPlayerValid`), shared `notifyMemberProfile`, squad review deep link `open_room`. Merch orders: no status transition exists, so no notification (not invented).
- Format matrix: 4 formats × individual/squad, 8/8 end-to-end (creation → champion) in `tournament_format_simulation.test.ts` + `tournamentSquads.integration.test.ts`. Squad Clash = form preset (`useEventFormat.applySquadClashPreset`), no event-specific engine.
- Gates: vitest 476 files / 4788 PASS; typecheck + contract PASS; build PASS; route smoke 52/52 (offline fixture).
- BLOCKED: Supabase CLI account sees no PLP project → no DEV/PROD runtime deploy → Release B (squad registration etc.) cannot ship; frontend must NOT be promoted to production before the runtime. Admin redesign: no Pencil tool available in this session to read `PLP-Admin-Dashboard-V01.1.pen`. Authenticated E2E, real Inbox delivery, visual 1440/768/390/320: NOT VERIFIED.

## Checkpoint 2026-11-29 ~22:15 WIB (Batch 1 stabilized)

- HEAD after Batch 1: `8ef565c` (3 commits on top of `f4464f9`: media-sync `5c71563`, notifications `adb2d6a`, admin shell/overview `8ef565c`) plus this docs commit. NOT pushed.
- Squad review notification: captain only (was whole roster). Dedupe key `squad-review:<squadId>:<status>:<reviewedAt>`; ineligible captain skipped; failed transitions throw before notifying; notification errors never undo the review. TESTED LOCALLY (`tournamentSquads.integration.test.ts`).
- Hidden Landing Assets entries `hero_visual`, `tournament_visual`, `upcoming_event_*`: data/R2/backend untouched. `upcoming_event_*` rows still reach Member Home and stay editable via Upcoming Event slides (MERGE). Tournament posters unaffected.
- Landing merch: `getLandingShowcase` returns additive `createdAt`; landing shows only products created after `LANDING_PUBLISHED_AFTER`. TESTED LOCALLY.
- Evidence: vitest 475 files / 4785 tests PASS; typecheck + Convex contract PASS; build PASS; isolated route smoke 52/52 PASS. Visual regression at 1440/768/390/320 NOT re-run this checkpoint.
- /about cutoff (2026-11-30 00:00 UTC = 07:00 WIB): nothing publishes by itself. RISK: the deployed worker (if it is the pre-fix build) publishes on `row.updatedAt`, so any toggle/text edit of an /about slot after the cutoff swaps in that slot's stored R2 image. Committed worker keys on `imageUploadedAt` and fails closed (fallback art) when the runtime lacks that field, so it is safe to deploy before the runtime. Owner action: deploy worker, or do not edit /about slots after 07:00 WIB until it is deployed. Deployed worker version NOT VERIFIED.
- Blocked: Supabase PLP access (owner must `npx supabase login` with the PLP account). Batches 2–8 NOT STARTED this session.

## Recent changes (newest first — keep ≤ 10 entries)

- **`(local release candidate, 2026-11-26)`** — Reconciled PR #15 locally; PR remains draft and no push/merge occurred. DEV has 71 tracked migrations (the three latest local SQL files match applied versions/names/hashes) and `plp-admin` v13. The four settings RPC contracts pass authenticated Edge read/write/refresh and RBAC checks, but their existing admin forms still use Convex. Source export showed zero deltas at its timestamp; no write freeze is attested, so `source_deltas_synced` stays blocked and import remains pending. SQL fixtures, full tests (416/4,413), typecheck, build, and route smoke (50/50) PASS. Authenticated browser E2E NOT VERIFIED; direct Edge runtime evidence PASS. PROD remains 58 migrations / `plp-admin` v3 with 4/11 gates passed and no changes.

- **`(working tree, 2026-11-23; HEAD b725256)`** — Closed the source-model gap for settings: the guarded migration now preserves one exact source document per collection across five separate private tables, with `source_deltas_synced` preflight, ID/payload/source-run preservation, conflicting-replay rejection, RLS, and service-role-only access. Added SQL and Vitest contract fixtures. Focused tests 30/30; full suite 410 files / 4,378 tests; typecheck, build, env safety, and 50-route smoke PASS. No runtime operations for merch/community/invite/team-catalog have moved off Convex (191-operation backlog unchanged). Migration/SQL fixture remain unapplied and unexecuted: the existing Supabase CLI has no token, the MCP plugin is not installed, and gates were not refreshed; user separately confirmed DEV/PROD ACTIVE_HEALTHY. `plp-admin` remains an undeployed profile-review candidate; last known versions PROD v3 / DEV v10, with real authenticated read/review/readback NOT VERIFIED. Isolated branch `release/plp-v02-production-candidate-20261123` produced Preview `dpl_C5i8duXqtFvpebiPUz5RBp8BHJ9P`, READY at `https://teamsplitterplp-bnpk1mowv-masjaaks-projects.vercel.app`; prebuild confirmed staging with DEV Supabase and public VITE bindings only. Preview returns Vercel SSO, so browser response/visual check is NOT VERIFIED. Latest inspected PROD deployment `dpl_8VCuEFkEYZuqLr9KJkovzBrm1dy2` is READY and aliases both production domains; homepage HEAD returned 200. No Production deploy/environment edit or Git push occurred.

- **`(working tree, 2026-11-23)`** — Verified the current READY Vercel production deployment and canonical domain responses; remote production branch is unchanged at `798cf689`. Corrected the stale `/turnamen` Supabase claim: its current route still calls Convex. Current schema has 70 tables (66 direct plus 4 tournament tables) versus 71 historical source collections; `hermesRuntimeControl` is snapshot-only in the local source view and remains UNVERIFIED.

- **`(working tree, 2026-11-23)`** — Reused the preserved 71-collection parity manifest and AST dependency inventory in canonical, with tests. Added a source-callsite matrix for 191 unique frontend `anyApi` operations (257 call sites across 80 files/37 modules), a broader typed/API/backend scan, and a 71-row collection usage/disposition overlay. Candidate roles are provisional; every final collection disposition remains UNVERIFIED.

- **`(working tree, 2026-11-23)`** — Confirmed PROD `plp-admin` v3's six-operation production allowlist is the source of 503 responses for profile-update review; local candidate keeps the guard and enables only the two profile-review operations backed by the existing `member_review` RPC. Added correlation IDs and secret-safe infrastructure failure logs with contract coverage. Vercel CLI is authenticated and linked, but required `VITE_*` values are typed Secret and unreadable to local builds; Supabase MCP/CLI authorization requires reconnect. No database write or deployment occurred.

- **`(working tree, 2026-11-23)`** — Production recovery and gate checkpoint. Added production profile-update review UI/handler source with production-only operation allowlisting and approve/reject UI coverage. Added a staging-only portal-settings panel using the deployed DEV RPC, plus an unapplied PROD settings migration guarded by the source-delta gate. Ported the staging `/jadwal` Supabase/Realtime path and moved the PWA `/app-launch` profile gate to the Clerk+Supabase owner-read adapter under Supabase core flags; both bypass Convex only in those explicit runtimes. Removed Convex client startup from static `/faq`, `/upcoming-event`, and `/spa-shell` paths. Added offline-only landing-media fixtures and a fail-closed production Vercel binding guard. See the dated checkpoint above for evidence, current gate statuses, deployment reference, and unresolved verification.

- **`(working tree)`** — Removed two unreferenced `" 2"` merge-artifact copies that made the admin mutation guard and client error-handling scan inspect dead code. Full suite: 3,037 tests pass; production build and 36-route browser smoke pass.

- **`(this commit)`** — **Phase 4a: Add to Calendar (URL + ICS, no OAuth)**. Pure helpers `src/lib/calendar.ts` + 15 tests in `calendar.test.ts` (formatDateForCalendar UTC string, resolveEndAt with 4h default, buildGoogleCalendarUrl `?action=TEMPLATE`, buildIcsContent RFC 5545 compliant with CRLF + escape + folding, downloadIcs blob). `<AddToCalendarButton>` component (3 variants: primary/ghost/icon) with dropdown popup offering Google Calendar (new tab pre-filled URL) + Apple/Outlook (.ics download). Wired on `/room/$roomCode` (after RsvpCard, ghost variant) and `/jadwal` row icon variant with `e.stopPropagation()` wrapper to avoid Link nav. **Phase 4b (full Google Calendar OAuth + auto-sync) on HOLD** — needs user setup of Google Cloud Console (1-2 hrs) + Convex+Clerk JWT integration first. Phase 4a covers 95% of community value (works on Apple/Outlook/Samsung too) without external prep. 675 tests pass.

- **`(prev)`** — **Phase 3: Tournament RSVP / Availability**. Schema additive `tournamentResponses(clerkUserId, roomId, response: yes|no|maybe, note?, timestamps)` with indexes by_clerkUserId_roomId + by_roomId. `convex/tournamentResponses.ts`: 3 public queries (getMyResponse, summarizeResponses, listResponsesForRoom with profile join) + 2 mutations (setMyResponse upsert, clearMyResponse). PUBLIC_BY_DESIGN allowlist updated. Frontend: `<RsvpCard>` member-side at `/room/$roomCode` (3 buttons + optional 200-char note + live summary), `<RsvpSummaryAdmin>` admin-side at `/admin/bracket/$roomCode` header (compact pills + expandable detail list with nickname/role/rank/note). Hidden for guests (component returns null when !user).

- **`(prev)`** — **Phase 2: Profile system + Mobile shell + PWA**. Schema additive `profiles(clerkUserId, whatsappName, ingameNickname [unique], mobileLegendId, mainRole, secondaryRole?, currentRank, participationStatus, allowNotifications, calendarConnected, registrationMode, avatar?, timestamps)`. `convex/profiles.ts`: getMyProfile, checkNicknameAvailable, createProfile, updateProfile. `<SignedInWithProfileGate>` redirects to `/complete-profile` if profile null. `/profile` view+edit shared `<ProfileForm>` with `<SoftSelect>` (Radix-Select-backed, NONE_VALUE sentinel for empty). **Avatar overlap-card style**: profile.tsx redesigned with `<UserButton>` (96-112px) absolutely-positioned poking 50% above card top edge + small pencil overlay (28px) at bottom-right (matches user-provided ID-badge ref). 3-stat pills (rank/role/member-since) inside card. `<MobileShell>` 5-tab bottom nav (Home/Jadwal/Map/History/Profil) with safe-area iOS notch padding. Stub routes `/jadwal` `/map` `/history`. PWA: manifest.webmanifest with cream `#F8F7F4` theme + bg, icons composited via Python+PIL (logo on cream square, no transparent corners → iOS no white frame), apple-touch-startup meta, manual `public/sw.js` (now v5 — cache-first hashed assets, network-first HTML, stale-while-revalidate other GET). `<PlpSplash>` boot splash with logo pop animation (700ms cubic-bezier 0.34,1.56) + tagline "Mabar dulu, kantor mah urusan nanti" + Pak Login Pak wordmark. **Single splash render path** (combined `!useAuth().isLoaded || !bootHoldElapsed` — was bug: dual ClerkLoading/timer → animation re-trigger). Splash min hold 800ms (down from 1.8s) for faster perceived boot. Resource hints (preconnect Clerk + Google Fonts, dns-prefetch Convex). **Poppins font** replacing Inter globally.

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
