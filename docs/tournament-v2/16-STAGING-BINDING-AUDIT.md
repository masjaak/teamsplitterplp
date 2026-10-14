# Tournament V2 — Staging Binding Audit

**Audit date:** 2026-10-14 (Asia/Jakarta)
**Repository state:** `codex/tournament-v2` at `3d982e8a44fbc82ea9f04d51a18b935c19185821`
**Overall status:** **NO-GO — Convex staging candidate exists; Vercel binding and V2 runtime contract are not ready**

## Evidence boundary

This is a metadata-only audit. No project, deployment, environment variable, Clerk instance, credential, schema, or data was changed. No production data or production deployment endpoint was queried. Secret values were not printed or recorded.

Evidence came from the local feature checkout and ignored `.env.local`, the read-only Vercel and Clerk metadata tools, Convex CLI metadata against the documented staging candidate, and prior dated audit records. “Present” does not mean “valid”; “valid” does not mean “runtime verified.”

## Staging binding matrix

| SERVICE | EXPECTED ENVIRONMENT | ACTUAL IDENTITY | ACTUAL HOSTNAME | VARIABLE SCOPE | CONFIGURED? | CONFIGURATION VALID? | RUNTIME VERIFIED? | ISOLATED FROM PRODUCTION? | VERIFIED BY | STATUS |
|---|---|---|---|---|---|---|---|---|---|---|
| Vercel project | Dedicated staging project, or a demonstrated isolated Preview target | **Unknown.** `STAGING.md` describes project `teamsplitterplp`; the tracked release contract identifies that project as the canonical production project (`prj_q1DQnttZX1oNNRWi8UQlmuhRAZjZ`). No separate staging project ID was obtained. | Staging alias unknown. Production alias in local release contract: `pakloginpak.web.id`. | Vercel project/environment settings; not readable in current account scope | Unknown | Unknown | No | Unknown | Vercel project listing returned 403 for scope `masjaaks-projects`; local Vercel CLI is absent; this checkout has no `.vercel` directory | BLOCKED |
| Vercel deployment environment | Preview or custom environment for the approved staging branch | No current deployment or branch mapping verified. `STAGING.md` proposes branch `staging`; current local branch is `codex/tournament-v2`. | Unknown | Vercel Production/Preview/Development scopes and any branch override | Unknown | Unknown | No | Unknown | Local `vercel.json` only; platform environment metadata unavailable | BLOCKED |
| Vercel build configuration | Vite staging build using the staging Convex and test Clerk values | Repo config: `framework: vite`, output `dist/client`; `VERCEL_ENV=production` explicitly injects production Convex URLs, while non-production builds consume Vercel-scoped env values | Build output has no staging host configured | `vercel.json` plus platform environment variables | Present locally | Production branch is explicit; Preview values and scopes are unknown | No | Unknown | `vercel.json`; no platform settings | PARTIAL |
| Convex deployment | Separate staging deployment | `hardy-panther-832`, the candidate named as staging in `STAGING.md`; function metadata returned 241 functions | `hardy-panther-832.convex.cloud` | Convex deployment environment | Yes | **No for V2 contract.** Canonical table names exist, but there is no `tournaments.js` function module; the staging `playerHistory.js` lacks `getPlayerHistoryPage`. QA records also note missing `tournaments.by_updatedAt`. | No V2 staging workflow run | Backend separated by deployment host. The 2026-10-10 inventory reported no copies of the six production room codes; that data check is dated and was not repeated here. | `convex function-spec --deployment hardy-panther-832`; `convex data --deployment hardy-panther-832` table listing; `12-QA-EVIDENCE.md` | FAIL / BLOCKING |
| Convex staging tables | V2 canonical schema and indexes | Table names `tournaments`, `tournamentParticipants`, `tournamentStages`, and `tournamentMatches` are present on `hardy-panther-832` | Same staging Convex host | Deployed Convex schema | Present by table name | Exact field validators and indexes are **not** proven by a table-name listing; known `tournaments.by_updatedAt` gap remains | No | Separate backend host; current data isolation is only supported by the dated inventory | Convex table listing and QA record | PARTIAL |
| Local/development Convex binding | Development only, never treated as staging | `reza-pahlevi:teamsplitterplp:dev/tournament-v2` | `formal-peccary-255.convex.cloud` / `.convex.site` | Local ignored `.env.local` | Yes | Valid as the dedicated dev target recorded in the ledger; not a staging target | Prior dev contract/E2E evidence exists; not rerun here | Separate from production by deployment identity | `.env.local` with values redacted; ledger and prior dev contract evidence | VERIFIED — DEVELOPMENT ONLY |
| Clerk application | One application with separate test and production instances | `TEAMSPLITTER`, app `app_3E5G2PzXg65ShKIakIn0z2rSf6E` | Instance hosts differ by environment | Clerk app metadata | Yes | App identity verified | No staging browser runtime | Production instance exists separately; current test binding maps to development | `clerk apps list --json`, output filtered to IDs/environment types and key prefixes | VERIFIED — APP METADATA |
| Clerk instance for current dev/staging candidate | Test/development instance; a staging-specific instance is preferred for isolation | Development instance `ins_3E5G2PPQppEvieD9fVYw8PdVbEf`; the same instance is used by local `.env.local` and the current staging Convex issuer | `renewing-colt-76.clerk.accounts.dev` | Local dev variables and the staging Convex issuer env | Present | The `convex` JWT template exists on this dev instance. No separate staging instance exists in the application inventory. | No staging frontend login test | Isolated from production Clerk identity; shared with development | Clerk app/instance list, dev JWT-template metadata, redacted environment inspection | PARTIAL |
| Clerk sign-in and session configuration | Explicitly reviewed non-production auth policy | Development instance supports `email_code` / `email_link` sign-in and `email_code` verification; 7-day maximum lifetime enabled, inactivity timeout disabled, multi-session disabled | Same development issuer host | Clerk development instance configuration; no stage-specific policy | Present for development | Staging suitability and owner approval of the shared session policy are unknown | No | Separate from production; shared with local development | Clerk instance config metadata, with secret values excluded | PARTIAL |
| Clerk production instance | Production only; must not be used by staging | Production instance `ins_3FphpIStN4xb4Eqeb6jRQPJLDFw`; key value not read | Production host/key not reproduced | Production-only Clerk scope | Present in app metadata | Not evaluated for staging | No | Separate instance from development | Clerk app metadata only | VERIFIED — IDENTITY EXISTS; NOT USED |
| Clerk issuer | Development/test issuer for current non-production binding | `CLERK_JWT_ISSUER_DOMAIN` on staging Convex resolves to the same development issuer as local dev | `renewing-colt-76.clerk.accounts.dev` | Convex environment variable; value not written to this audit | Present | Valid for the existing dev `convex` JWT template; staging-specific origin/instance relationship is not established | No | Not production; shared with dev | `convex env list` filtered to issuer hostname; Clerk JWT template list | PARTIAL |
| Frontend Convex URL | Staging URL `https://hardy-panther-832.convex.cloud` | Local `.env.local` points to `formal-peccary-255.convex.cloud` (development). Vercel Preview value is unknown. | Local dev host verified; staging frontend host unknown | Local `.env.local` vs inaccessible Vercel scopes | Present locally; unknown on Vercel | Local value is not suitable as proof of staging binding | No | Vercel isolation unknown | Redacted local env parsing; Vercel 403 | BLOCKED |
| Frontend Clerk publishable key | Test key tied to the selected non-production instance | Local `.env.local` key prefix is `pk_test`; Vercel Preview key is unknown | Local issuer host maps to development instance | Local `.env.local` vs inaccessible Vercel scopes | Present locally; unknown on Vercel | Local test key matches dev identity; no proof that Vercel Preview uses it | No | Local is separate from production; Vercel unknown | Redacted local env parsing and Clerk instance metadata | BLOCKED |
| Clerk backend secret | Test-only where server-side use is required | Local secret key prefix is `sk_test`; full value was not read into the audit output. Vercel scope unknown. | Same development instance | Local `.env.local` vs inaccessible Vercel scopes | Present locally; unknown on Vercel | No Vercel validity evidence | No | Local is test-only; Vercel unknown | Redacted local env parsing | NOT VERIFIED |
| Convex auth configuration | Clerk provider `domain = CLERK_JWT_ISSUER_DOMAIN`, `applicationID = "convex"` | `convex/auth.config.ts`; staging issuer matches the current development Clerk instance | Issuer above | Per-deployment Convex env | Present | Present and consistent for dev; staging origin/runtime remains unverified | No | Not production issuer; shared with dev | `convex/auth.config.ts`, staging env names/value host, Clerk template | PARTIAL |
| Admin custom-session configuration | Stage-local admin records/session and required capabilities; no Clerk-session substitution | Stage contains `ADMIN_PIN` env name and `admins` / `adminSessions` table names. Secret and rows were not read. | Convex staging host | Convex deployment environment | Present by variable/table name | Active admin, setup state, session issuance, and `tournament_management` / `bracket_match` access are unverified | No | Backend isolated by host; credential isolation not proven beyond non-disclosure | Stage env-name and table-name metadata; prior architecture ledger | NOT VERIFIED |
| Domain / redirect configuration | Stable staging Vercel origin allowlisted in the selected test Clerk instance | No Vercel staging domain was identified. The development Clerk redirect URL list returned zero explicit entries; exact origin policy is unknown. | Unknown | Vercel project domains and Clerk instance redirects/origins | Unknown | Cannot validate without a staging hostname and environment binding | No | Unknown | Vercel listing blocked; Clerk development redirect list; local config | NOT VERIFIED |

### Identity and contract interpretation

- `hardy-panther-832` is a reachable, distinct Convex host and is documented as staging. Its table list includes the four canonical tournament tables, but its function spec is behind the V2 dev contract. The table names do not prove current field validators or indexes.
- The stage issuer currently points at a **development** Clerk instance. This is non-production, but it shares test identity state with local development. No Vercel binding proves what key the actual Preview frontend uses.
- The Clerk app has one production and one development instance, with no third staging instance. The development instance has a `convex` JWT template, but the explicit redirect URL list is empty and no staging hostname is known.
- The development Clerk instance reports a 604,800-second maximum session lifetime, enabled; inactivity timeout is disabled; multi-session is disabled. These are development-instance settings, not verified staging policy. Its configured sign-in strategies are email code/link with email-code verification.
- `vercel.json` pins production builds to the production Convex host. Non-production builds depend on Vercel-provided variables. The Preview values, branch override, deployment protection, domains, Git integration, and production-project separation cannot be verified from local config alone.
- The current local `.env.local` is development-only: Convex is `formal-peccary-255`, Clerk key modes are test, and the issuer is the development host. This proves local identity only.

## V2 schema and function readiness

| Requirement | Finding | Readiness |
|---|---|---|
| Canonical tables | All four table names exist on `hardy-panther-832` | PARTIAL |
| Exact V2 fields and indexes | Not exposed by table-name metadata; prior staging probe found `tournaments.by_updatedAt` missing | FAIL / NOT VERIFIED |
| V2 public functions | Stage function spec has no `tournaments.js` module. It exposes the older `brackets.js`, legacy `playerHistory.js` (without `getPlayerHistoryPage`), `tournamentParticipation.js`, and `tournamentResponses.js` APIs. Local V2 requires `api.tournaments.*` event, capacity, waitlist, roster, format, scheduling, result/correction, and published-bracket operations. | FAIL |
| Clerk/Convex auth | Stage issuer variable is set to the dev Clerk issuer and that dev instance has a `convex` template | CONFIGURATION PRESENT; RUNTIME NOT VERIFIED |
| Admin capabilities | Tournament Management and Bracket Match require their server-side capabilities. Stage env/table names exist; usable stage admin and capability assignments were not inspected. | NOT VERIFIED |
| Data bootstrap | No production copy is authorized. Use only namespaced synthetic stage fixtures with exact stage-target guard and cleanup readback. | PLAN REQUIRED |

Do not deploy V2 functions or a Vercel frontend in this audit. A staging contract sync would be a later, separately authorized mutation.

## Exact staging rollout proposal

1. **Resolve Vercel identity first.** A Vercel owner must provide read access to the correct team/project scope or confirm the dashboard identity. Verify the production project ID against `release-contract.json`. Prefer a dedicated staging Vercel project; the current evidence does not justify sharing the production project with Preview.
2. **Confirm the Convex stage owner.** Reuse `hardy-panther-832` only after its project/owner is confirmed. If it is not the intended stage, provision a separate stage deployment after approval. Do not point staging at `formal-peccary-255` or production.
3. **Approve the V2 contract sync.** Stage the additive schema and current V2 functions to the confirmed non-production Convex target, then verify the required `tournaments.*` API and `playerHistory.getPlayerHistoryPage` with `function-spec`. Verify the missing index and exact schema contract. Do not copy production rows.
4. **Choose a Clerk test identity.** Create a dedicated Clerk development instance for staging, or have the Clerk owner explicitly accept shared use of the existing development instance. Add the exact staging origin and callback paths, confirm the `convex` JWT template, and set the issuer on staging Convex. Use only test keys.
5. **Bind Vercel staging values.** In the staging project/Preview scope, set `VITE_CONVEX_URL`, `VITE_CONVEX_SITE_URL`, `VITE_CLERK_PUBLISHABLE_KEY`, and only required server-side test keys. Branch-scope them to the approved staging branch. Confirm `ADMIN_PIN` and a stage-only admin bootstrap path without recording secret values. Never place staging values in Production scope.
6. **Run bounded staging acceptance.** Run the required repository `npm run release:check` gate in the approved checkout; then verify stage function spec, admin/member authentication, legacy Season 2 fixture read, canonical completed-event fixture read, and `/history` privacy. Run the existing isolated route smoke against the exact staging URL. Use synthetic namespaced fixtures and prove cleanup by readback. Do not repeat the full development E2E unless staging reveals a changed behavior.
7. **Record rollback coordinates before any stage deployment.** Capture the previous Vercel stage deployment ID/alias and Convex stage version. Keep schema changes additive, retain old fields and readers, and keep all test fixtures stage-only.

## Access and approval required

- Vercel account/team owner: restore the correct project-scope read access (current API returned 403) and confirm project, branch mapping, domains, protection, Git integration, and environment scopes.
- Convex owner: confirm `hardy-panther-832` ownership/type and separately authorize any future stage schema/function sync.
- Clerk owner: confirm whether to provision a separate development instance and allowlist the approved staging origin.
- Competition owner plus separate data approver: map 1vs1/Friendly labels and authorize any future production read-only refresh; detailed query plan is in document 15.
- Product/release owner: explicitly authorize a later staging deployment. **No such deployment authorization is present in this audit.**

## Controlled staging identity refresh — 2026-10-14

The current user authorized preparation and a conditional staging deployment. The prior audit statement that deployment authorization was absent applies only to that earlier audit. This refresh remained read-only and stopped before deployment.

| Service | Expected target | Actual verified target | Deployment type / scope | Isolation status | Validation |
|---|---|---|---|---|---|
| Vercel | Dedicated non-production project, separate from `teamsplitterplp` production | Authenticated user `masjaak`; default team ID `team_E99dpe08xO9ya2nG299DLdit`; default inventory listed 13 projects including production project `prj_q1DQnttZX1oNNRWi8UQlmuhRAZjZ`. No separate staging project was visible in that inventory. | Team-scoped project settings and Preview scope unavailable | NOT VERIFIED | Read-only account/team/project listing; team-scoped `GET /v10/projects` returned 403 for scope `masjaaks-projects`. CLI and `.vercel` link absent. |
| Convex | Dedicated stage, distinct from current V2 dev and production | Candidate `hardy-panther-832`, `https://hardy-panther-832.convex.cloud`; live function spec returned 241 functions and lacks `tournaments.js` plus `playerHistory.getPlayerHistoryPage`. | Owner, project, deployment type, environment variables, schema and indexes not confirmed | PARTIAL / FAIL for V2 readiness | Explicit read-only `function-spec --deployment hardy-panther-832`; no row query or mutation. |
| Clerk and JWT issuer | Test-only non-production Clerk instance with matching Convex `convex` JWT template | Linked app `TEAMSPLITTER` resolves to development instance `ins_3E5G2PPQppEvieD9fVYw8PdVbEf`; CLI token is expired or invalid. Prior audit found the staging issuer shared with development. | Staging issuer and environment scope not verified | NOT VERIFIED | `clerk doctor --json`; no secret values read. |
| Frontend Convex URL / WebSocket | Staging host only | No Vercel Preview values or built staging artifact available. | Unknown | NOT VERIFIED | No Vite build or runtime request inspection. |
| Clerk publishable key / redirects / domain | Test key and exact staging origin | No Vercel environment values, staging domain, or Clerk origin allowlist could be read. | Unknown | NOT VERIFIED | No staging frontend or Clerk API authorization. |
| Admin session and capabilities | Stage-local custom username/password session with required server capabilities | Candidate table/function names were not treated as proof of working admin access; stage credentials and `tournament_management` / `bracket_match` assignments were not read. | Candidate Convex environment | NOT VERIFIED | No login or admin operation executed. |
| External integrations | Disabled, mocked, or provider test modes | No deployed runtime configuration available; no integrations were invoked. | Unknown | NOT VERIFIED | No outbound runtime tests. |

### Refresh decision

Vercel staging identity is **BLOCKED** by the explicit 403. The accessible inventory does not prove a staging project is absent, but it provides no independently verified staging target. Do not deploy, create a project, or change configuration until the Vercel owner restores access or provides owner-verified stage details. Convex and Clerk also fail readiness checks; no production credentials or member data were used.

## Infrastructure access recovery and execution proposal — 2026-10-14

### Vercel access

- `get_auth_user` returns `masjaak`, default team `team_E99dpe08xO9ya2nG299DLdit`, and user-profile plan `hobby`. `list_teams` returns zero teams. Exact team, project-list and member reads using that team ID return 403 for scope `masjaaks-projects`; the response says to reauthenticate to the scope or use a token with access. Membership and role are **NOT VERIFIED**.
- The unscoped inventory contains 13 projects, including protected production `teamsplitterplp` / `prj_q1DQnttZX1oNNRWi8UQlmuhRAZjZ`. No separate staging-named project is visible. Other projects are not certified safe to repurpose.
- Neither `vercel` nor `vc` is installed in this checkout or checked global paths; `.vercel` is absent. CLI authentication status and stage project settings cannot be queried. No environment-variable listing was attempted through the denied team scope.
- A reconnect choice was submitted, but no successful post-reconnect verification is available yet.
- `STAGING.md` proposes Preview deployments on the production Vercel project. Local Git refs show `origin/staging` at the production commit `45319871e0a7046623ac2a795d5cf9174ae51b46`; `codex/tournament-v2` has no upstream. The Vercel branch mapping remains unknown.

### Existing project decision and proposed resource

**No existing Vercel project is verified as a safe separate stage.** The only visible PLP project is the protected production project; its Preview settings cannot be checked. The other accessible projects are not identified as PLP staging.

Proposed resource, not created:

| Setting | Proposal |
|---|---|
| Name / owner | `teamsplitterplp-staging`, under `masjaaks-projects` after access is restored |
| Git integration | Disabled initially to prevent automatic builds. Later branch mapping only after verification; any required remote push needs separate approval. |
| Framework / root | Vite / repository root |
| Build / output | Existing `vercel.json` build command / `dist/client` |
| Environment | Default Preview; project-level Preview variables only. No Production values. Avoid a custom environment for the first stage. |
| Protection | Vercel Authentication Standard Protection on generated Preview URLs |
| Domain | No production domain or alias; use the protected Preview URL |

The build config hardcodes the production Convex URL whenever `VERCEL_ENV=production`; stage deployments must stay in Preview and must never use `--prod`. Proposed frontend variables: `VITE_CONVEX_URL`, `VITE_CONVEX_SITE_URL`, test-only `VITE_CLERK_PUBLISHABLE_KEY`, and `CLERK_SECRET_KEY` as a Secret only if SSR requires it. Optional sign-in/up route values stay project-scoped. Set no team-wide or production values. The app returns no Convex client when `VITE_CONVEX_URL` is absent, but artifact destination checks are still required.

Convex stage variables: test-instance `CLERK_JWT_ISSUER_DOMAIN` and `APP_ORIGIN` set to the protected stage URL. Source currently falls back to `https://pakloginpak.web.id` when `APP_ORIGIN` is absent. Keep `HERMES_HEARTBEAT_SECRET`, `VAPID_*`, Google service-account keys and spreadsheet IDs unset or on isolated test sinks. Do not document secret values.

### Expected Vercel cost

The connected user profile reports Hobby, but the team plan is inaccessible. Published pricing lists Hobby at $0/month and up to 200 projects, restricted to personal/non-commercial use. Pro lists $20/month with $20 usage credit; additional paid deploying seats are $20/month and usage beyond included credit may be billed. The exact incremental cost is unknown without team billing and usage. Default Preview avoids buying a custom environment; custom environments are offered on Pro or Enterprise. Obtain owner cost approval before creating the project or changing plans. [Hobby plan](https://vercel.com/docs/plans/hobby), [Pro plan](https://vercel.com/docs/plans/pro-plan), [Vercel pricing](https://vercel.com/pricing), [environment scopes](https://vercel.com/docs/environment-variables/manage-across-environments).

### Convex identity and V2 contract comparison

- Current V2 development is `reza-pahlevi:teamsplitterplp:dev/tournament-v2` → `formal-peccary-255.convex.cloud`; live metadata returned 491 functions and includes V2 tournament/history APIs. It is not staging.
- `hardy-panther-832` resolves to `https://hardy-panther-832.convex.cloud`; live function spec returned 241 functions and has no `tournaments.js` or `playerHistory.getPlayerHistoryPage`. A table-name-only query returned 58 names, including the four canonical tournament tables plus rooms, profiles, admins, merch and notifications. No row values/counts were read.
- Local V2 `tournament_schema.ts` expects `tournaments.by_updatedAt` and the V2 field/index contract. The previous stage probe reported that index missing on `hardy`; exact remote validators/indexes were not available from table-name metadata.
- `exciting-goose-514` appears in an old source comment as `staging dev`. Its host is `https://exciting-goose-514.convex.cloud` and function spec returned 467 functions. Comparison against current local exports found 12 missing `tournaments.ts` functions and `tournamentParticipation.listMyActiveTournamentParticipations`; its player-history page is present.
- Exact project references `reza-pahlevi:teamsplitterplp:staging` and `dev/staging` both return not found. Autogenerated names `hardy-panther-832` and `exciting-goose-514` cannot be qualified as references by the supported CLI selector. Their owning project, deployment type, active consumers, current data and recovery state remain unverified.
- The 2026-10-10 inventory found no copies of six known production room codes on `hardy`, but that does not prove current data ownership or emptiness. No snapshot or compatible rollback version is known. Do not delete, wipe, or sync into either candidate.

### Background jobs and external integrations

`convex/crons.ts` registers four jobs with no environment gate: match reminders, notification purge, room registration auto-close, and daily community invitations. The invite job may create/queue campaigns. `APP_ORIGIN` falls back to the production domain; push delivery uses `VAPID_*`; Hermes actions require `HERMES_HEARTBEAT_SECRET`; Sheets backup uses Google service-account values. No staging values or remote schedules were inspected. Suppress or safely gate these paths before contract sync.

### Binding matrix

| Boundary | Expected stage binding | Actual verified binding | Isolation / status |
|---|---|---|---|
| Vercel project ID | Dedicated `teamsplitterplp-staging` | None | NOT VERIFIED — team scope 403 |
| Convex deployment | Fresh dedicated V2 staging deployment under confirmed project | `hardy` stale contract; `exciting` partial contract; no `staging` reference in current V2 project | NOT VERIFIED — recommend new dedicated stage |
| Clerk instance / JWT issuer | Dedicated Clerk Development instance and `convex` template | Linked dev instance `ins_3E5G2PPQppEvieD9fVYw8PdVbEf`; CLI token remains invalid | NOT VERIFIED |
| Frontend variables | Project-level Preview: stage Convex URLs and test Clerk keys | No Preview values accessible | NOT VERIFIED |
| Backend variables | Stage Clerk issuer and `APP_ORIGIN`; no production push/Hermes/Sheets credentials | Stage env unread | NOT VERIFIED |
| Deployment protection | Vercel Authentication on Preview; no production alias | Project settings inaccessible | NOT VERIFIED |
| Rollback | Previous Preview ID and compatible Convex version/snapshot | None known | NOT VERIFIED |

**Decision:** No infrastructure target is execution-ready. Recommend a fresh dedicated V2 Convex staging deployment after owner/project access is established. Do not reuse `hardy` or `exciting` until identity, consumers, data lifecycle, schema/indexes and recovery are verified. Do not create the proposed Vercel project until access and cost approval are resolved.

## Source safety binding contract — 2026-10-15

This section records the local source contract added for future staging. It is not evidence that any remote environment is configured or isolated.

| SERVICE | EXPECTED TARGET | ACTUAL VERIFIED TARGET | DEPLOYMENT TYPE | VARIABLE SCOPE | ISOLATION STATUS | VALIDATION METHOD | PASS/FAIL |
|---|---|---|---|---|---|---|---|
| Vercel project | Dedicated `teamsplitterplp-staging` under owner-confirmed team; Preview only; no production alias | No project ID or Preview deployment verified; team-scoped access still 403 | Vercel Preview | Project-level Preview values only | NOT VERIFIED | Read-only identity inventory; Preview settings unavailable | BLOCKED |
| Vercel Preview build | `VITE_PLP_RUNTIME_ENVIRONMENT=staging`; stage cloud/site pair; Clerk test publishable key | No Preview build or values available | Preview | `VITE_*` build-time values | SOURCE PASS / INFRA NOT VERIFIED | Build assertion rejects prod Convex and `pk_live_` on Preview | NOT DEPLOYED |
| Convex | Fresh dedicated V2 staging deployment, distinct from `formal-peccary-255`, `hardy-panther-832`, and production | No verified staging deployment; `hardy` remains V2-incomplete; `exciting` remains partial | Dedicated non-production Convex deployment | Backend deployment environment | NOT VERIFIED | Runtime requires staging marker, expected cloud/site URLs, and matching system URLs | BLOCKED |
| Clerk / JWT | Dedicated or owner-approved non-production test instance with `convex` template | Linked development instance is known; staging instance and issuer remain unverified; CLI auth remains invalid | Clerk Development/test instance | Convex auth config plus Vercel Preview publishable key | NOT VERIFIED | Hosted issuer must match expected issuer; Preview key host must match expected issuer | BLOCKED |
| APP origin / callbacks | One exact HTTPS staging origin; no production host/alias | No stage hostname or callback allowlist verified | Staging Preview origin | Convex backend env and Clerk allowed origins | NOT VERIFIED | Exact `APP_ORIGIN` / expected-origin pair; production aliases rejected in stage | BLOCKED |
| Frontend Convex / WebSocket | `VITE_CONVEX_URL` and `VITE_CONVEX_SITE_URL` identify the same staging deployment | No built staging artifact | Vercel Preview build | Project-level `VITE_*` | NOT VERIFIED | Build assertion checks paired stage cloud/site endpoints | BLOCKED |
| External integration config | No real VAPID, Google Sheets, Hermes, email/SMS, payment, or webhook secrets in staging | Remote values were not read; none were provisioned by this task | Backend staging environment | Stage-only; provider test sinks only if separately approved | NOT VERIFIED | Side-effect mode defaults disabled; direct handlers and retries enforce server gate | SOURCE PASS / INFRA NOT VERIFIED |
| Rollback | Prior Preview deployment ID, compatible backend version, and recovery/snapshot path recorded before sync | None known because no stage deployment exists | Vercel + Convex stage | Deployment/version records | NOT VERIFIED | Capture before future mutation; schema rollback may require forward repair | BLOCKED |

### Required staging variables and safe defaults

Set these only after the exact staging project, deployment, issuer, and origin are owner-verified:

- Convex backend: `PLP_RUNTIME_ENVIRONMENT=staging`; `PLP_EXPECTED_CONVEX_CLOUD_URL` and `PLP_EXPECTED_CONVEX_SITE_URL` equal that exact deployment's system `CONVEX_CLOUD_URL` and `CONVEX_SITE_URL`; `APP_ORIGIN` equals `PLP_EXPECTED_APP_ORIGIN` and is the exact HTTPS stage origin; `CLERK_JWT_ISSUER_DOMAIN` equals `PLP_EXPECTED_CLERK_JWT_ISSUER_DOMAIN`; `PLP_SIDE_EFFECTS_MODE=disabled`; `PLP_CRON_MODE=disabled`.
- Vercel Preview: `VITE_PLP_RUNTIME_ENVIRONMENT=staging`; `VITE_CONVEX_URL` / `VITE_CONVEX_SITE_URL` use the same staging deployment; `VITE_CLERK_PUBLISHABLE_KEY` is `pk_test_` and its encoded host equals `VITE_EXPECTED_CLERK_JWT_ISSUER_DOMAIN`.
- Do not configure `VAPID_*`, `GOOGLE_SERVICE_ACCOUNT_*`, `GOOGLE_SHEETS_SPREADSHEET_ID`, or `HERMES_HEARTBEAT_SECRET` in staging. Do not copy production Clerk, admin-session, provider, webhook, or payment credentials. `PLP_TEST_AUTOMATION=enabled` is test-harness-only and must not be set in a deployment.
- Missing, malformed, mismatched, production, or unknown runtime bindings fail closed for automation and external side effects. No frontend variable authorizes backend actions.
- For explicitly verified development only, `APP_ORIGIN` may be an HTTP loopback origin (`localhost` or `127.0.0.1`). Hosted staging and production still require HTTPS.

### Production compatibility transition

The currently deployed production application was not changed. Before a future production release of these guards, configure and verify the production Convex marker, exact expected cloud/site URLs, exact production `APP_ORIGIN` and expected origin, matching production Clerk issuer pair, `PLP_SIDE_EFFECTS_MODE=production`, and `PLP_CRON_MODE=production`. The production Vercel build assertion requires the existing `mellow-ermine-742` endpoints and `VITE_PLP_RUNTIME_ENVIRONMENT=production`. Do not release the new backend code until these values are in place and separately approved; otherwise its external integrations and crons intentionally remain disabled.

**Updated decision: source safety contract PASS locally; infrastructure binding remains NO-GO / NOT VERIFIED.** No remote configuration, project, deployment, schema, data, or credential was modified.
