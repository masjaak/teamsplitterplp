# Tournament V2 — Pre-Staging Go / No-Go

**Decision date:** 2026-10-14 (Asia/Jakarta)
**Reviewed source:** `codex/tournament-v2` at `3d982e8a44fbc82ea9f04d51a18b935c19185821`
**Decision:** **NO-GO for staging deployment**
**Production:** Limited read-only Queries were authorized and executed; no production data was changed.

This decision is about whether the current evidence supports a staging deployment. The local V2 acceptance remains prior evidence; this audit did not repeat the full E2E or build suite.

## Production connection safety

- **PASS:** The current CLI project context is team `reza-pahlevi`, project `teamsplitterplp`; its configured deployment remains `formal-peccary-255` / `dev`.
- **PASS:** `function-spec --prod` selected that project's default production deployment and resolved to `mellow-ermine-742.convex.cloud` (473 functions). Production metadata confirmed the selected existing event readers are Queries. No local deployment binding was switched.
- **PASS:** Six read-only data-query executions ran against the explicitly verified `mellow-ermine-742` target: one public room summary, four exact room-code bracket lookups, and one repeat to confirm null output handling. The bounded summary returned six room rows; the Season 2 bracket/champion row was returned. No member data was returned or retained.
- **READ_ONLY_QUERY_UNAVAILABLE:** Canonical tournament and per-match result details were not queried because the available readers return participant/profile data or use unbounded `.collect()` results. The query audit and stop rationale are in document 15.
- **PASS — NO MUTATION:** No action/mutation, import/export, `convex data`, schema sync, deploy, credential/config change, push, or merge occurred.

## A. Historical record mapping status

**PARTIAL / P1-01 OPEN.** The authorized 2026-10-14 bounded public query returned six current room summaries. Exact-room legacy bracket lookups verified Season 2’s finished Double Elimination bracket and `Kredit Immortal` champion. Season 1 has a current finished room but no legacy bracket in the safe lookup; canonical/result ownership remains unverified. 17 Agustus has a current finished room but its canonical tournament candidates and winner remain unverified. No room title matched Friendly Match; `2dogru` is a rematch title, but canonical ownership remains unverified. Per-match and canonical tournament details are `READ_ONLY_QUERY_UNAVAILABLE` because existing readers return unbounded match rows or member-level participant data. See [15-HISTORICAL-OWNERSHIP-AUDIT.md](15-HISTORICAL-OWNERSHIP-AUDIT.md).

## B. Legacy read compatibility

**PARTIAL — source, local fixtures, and limited production ownership evidence.** Legacy room/bracket readers remain registered, and Bracket Match has an explicit legacy source. `/history` keeps separate canonical projection and legacy history-table reads. **155 targeted tests across 10 files passed.** The current Season 2 bracket and champion field were read safely, but match-row scores and live UI rendering were not. Current production member-history output was not queried.

No migration, backfill, or legacy-reader retirement was performed.

## C. Staging Vercel identity

**NOT VERIFIED / BLOCKED.** Local `release-contract.json` identifies the production Vercel project (`teamsplitterplp`, project `prj_q1DQnttZX1oNNRWi8UQlmuhRAZjZ`, team `team_E99dpe08xO9ya2nG299DLdit`) and production alias `pakloginpak.web.id`. It does not identify a separate staging project. `STAGING.md` describes Preview on the `staging` branch, but the Vercel environment metadata request returned 403 and the local Vercel CLI and `.vercel` link are absent. Branch mapping, Preview values, domains, deployment protection, Git integration, and project separation remain unknown.

## D. Staging Convex identity

**PARTIAL — backend candidate exists, V2 contract not ready.** `hardy-panther-832` is reachable at `hardy-panther-832.convex.cloud` and is named as staging in `STAGING.md`. Its table listing includes the canonical tournament table names. Its function spec does not contain the V2 `tournaments.js` API and its history facade lacks `getPlayerHistoryPage`; a prior staging probe also found `tournaments.by_updatedAt` missing. The exact deployed schema fields/indexes are not verified. The dedicated development deployment remains `formal-peccary-255.convex.cloud` and is not staging.

## E. Staging Clerk identity

**PARTIAL / NOT BOUND TO A VERIFIED FRONTEND.** The connected Clerk app has one production and one development instance. The local feature checkout uses the development instance and `pk_test` / `sk_test` key modes; the staging Convex issuer currently matches that development issuer. The development instance has a `convex` JWT template. Its current settings allow email-code/link sign-in and email-code verification, enable a seven-day maximum session lifetime, disable inactivity timeout, and disable multiple sessions. These are development settings, not a confirmed staging policy. No separate staging instance is listed, no explicit redirect URLs are configured on that dev instance, and the Vercel Preview key/domain is unknown. No Clerk production key value was read or used.

## F. Authentication and schema readiness

**NOT READY.** `convex/auth.config.ts` expects `CLERK_JWT_ISSUER_DOMAIN` and JWT application ID `convex`. The staging environment has an issuer variable name/value host, but it points to the shared development Clerk instance. The stage has canonical table names but lacks the V2 public function module and a known index. `ADMIN_PIN`, `admins`, and `adminSessions` are present by environment/table name only; usable stage admin credentials, capability assignments, login, and session issuance were not verified. V2 requires both `tournament_management` and `bracket_match` capabilities at the server boundary.

## G. Environment isolation

| Boundary | Evidence | Assessment |
|---|---|---|
| Convex database | `hardy-panther-832` and `formal-peccary-255` are distinct hosts. The previous 2026-10-10 bounded inventory found none of the six production room codes on the staging candidate. | Backend separation is supported by dated evidence; current data inventory was not refreshed. |
| Clerk | Local and staging Convex issuer use the development/test instance; production is a separate instance. | No production identity is evidenced in local dev/stage issuer config; staging and development identity state are shared. |
| Vercel | Project and Preview settings could not be read. `vercel.json` pins only Production builds to the production Convex host; non-production builds rely on platform-scoped environment variables. | Full-stack separation is **NOT VERIFIED**. |

## H. Remaining P0 / P1 / P2

| Risk | Severity | Status | Staging blocked? |
|---|---|---|---|
| P0 | P0 | None identified by this read-only audit | No P0 identified |
| P1-01 — Historical ownership mapping | P1 | Open: current room and legacy bracket summaries refreshed, but 1vs1/Friendly identity and canonical tournament/match ownership remain unresolved or `READ_ONLY_QUERY_UNAVAILABLE` | Yes |
| P1-02 — Staging binding and V2 backend contract | P1 | Open: Vercel identity/scope unavailable; reachable Convex candidate lacks V2 functions and a known index; no verified stage frontend/Clerk binding | Yes |
| P2-01 — Repository-wide lint baseline | P2 | Prior final evidence: 7,327 errors / 46 warnings versus clean-HEAD baseline 7,787 / 50; changed-source comparison reported zero normalized additions. No waiver recorded. | No direct V2 finding; baseline exception remains unresolved |
| P2-02 — Dependency advisories | P2 | Prior audit: 11 development-graph advisories (3 moderate, 8 high), production-only audit zero. The stored report does not preserve package-level paths, so exact high-advisory impact on the Vercel build/test toolchain is NOT VERIFIED. No cleanup or waiver was performed. | Security owner review required before accepting build/test exposure; no runtime advisory was reported |
| P2-03 — Unknown canonical participant mode | P2 | Schema accepts a string; the canonical history label falls back to Team for any non-Individual mode. No unexpected mode appeared in the 11-row dated snapshot. | No known record blocks staging; check before relying on unknown historical modes |
| P2-04 — Clerk Testing Token expiry | P2 | Prior ledger confirms token removed locally and no persistent test identity remains; exact server-side expiry was not retained. | No current staging binding; keep as an existing security evidence gap |

`npm run release:check` is the repository-mandated deployment gate. It runs typecheck/Convex contract, tests, production build, public artifact/visual checks, Hermes isolation, route checks, isolated browser route smoke, diff validation, and release guard. It does **not** run repository-wide lint or `npm audit`; neither reported failure is silently waived by that gate. A release owner must explicitly decide whether to accept the baseline lint/advisory debt or require separate remediation before a future stage rollout.

## I. Exact missing approvals / access

1. Competition owner mapping for the 1vs1 and Friendly Match labels to stable canonical IDs.
2. An existing bounded, privacy-reviewed query/report for canonical tournament metadata and exact match-result aggregates. Current `tournaments.getPublic` and legacy match-list readers exceed this audit’s data-minimization bounds; no new production function or unrestricted query is allowed.
3. Vercel team/project read access for the current `masjaaks-projects` scope, or an owner-provided confirmed project/Preview inventory.
4. Convex owner confirmation of `hardy-panther-832` ownership and type, plus separate approval for any staging schema/function sync.
5. Clerk owner decision to provision a staging-only development instance or explicitly accept shared development identity, and to configure the exact approved staging origins.
6. Product/release owner approval for a later staging deployment. **Staging deployment is not authorized here.**

## J. Staging rollout proposal

After the blockers above are resolved: confirm or create a dedicated staging Vercel project; bind its approved branch to the confirmed staging Convex deployment; update only the non-production Convex schema/functions; bind a test Clerk instance and exact staging origin; provision one stage-only admin with the minimum required capabilities; run `npm run release:check`; then run bounded V2 contract, auth, legacy/canonical history, and isolated route-smoke checks against the exact staging host using synthetic fixtures. Verify fixture cleanup by readback. Do not copy production data or infer Preview isolation from `.env.local`.

## K. Rollback requirements

- Before a future stage deploy, record the previous Vercel staging deployment ID/alias and Convex staging version. Those IDs are currently unknown.
- Keep schema changes additive and old fields/readers available. Do not run a migration or cleanup operation as part of the first V2 stage rollout.
- On failure, restore the previous staging frontend and compatible Convex functions as a matched pair; clean only namespaced stage fixtures and verify their absence.
- Keep production domains, project, Convex deployment, Clerk instance, and data outside the staging rollback path.

## L. Final recommendation

**NO-GO. Stop before staging.** P1-01 remains open: Season 2’s bracket-level champion is verified, but the 1vs1/Friendly identities and canonical tournament/per-match results could not be safely queried. P1-02 remains open because there is no confirmed Vercel staging identity and the reachable Convex candidate does not expose the required V2 function contract. Backend host separation and local test-key use are positive evidence, but do not establish a working or isolated staging application.

Limited read-only production Queries occurred as recorded in document 15. No production mutation, schema migration, credential change, deployment, push, merge, or business-logic change occurred.

## Controlled staging preparation recheck — 2026-10-14

**Decision: NO-GO before deployment.** The current user authorized staging preparation and conditional staging deployment. The prior statement above that no deployment authorization existed is historical and superseded for this run. The following safety gates remain failed:

1. Vercel is authenticated as `masjaak`, and the accessible default inventory lists the protected production project, but team-scoped project access returns 403 for `masjaaks-projects`. No independently verified staging Vercel project, Preview variables, branch mapping, domain, protection, or rollback deployment is available.
2. The exact Convex candidate `hardy-panther-832` responds to function-spec metadata at `https://hardy-panther-832.convex.cloud`, but its 241 functions omit the V2 `tournaments.js` API and `playerHistory.getPlayerHistoryPage`. Candidate ownership, type, schema/index compatibility, data ownership, and recovery state remain unverified.
3. Clerk identifies the linked TEAMSPLITTER development instance, but the CLI token is expired or invalid. No staging-only issuer, publishable key, callback URL, or staging domain is verified.

Historical P1-01 remains a production-readiness blocker and remains open. It does not by itself block an isolated synthetic-data staging run. P1-02 is the present staging blocker. No P0 was identified.

The earlier risk table's staging-blocked assessment for P1-01 is superseded by this scope clarification. Production history will not be copied or migrated to staging. Legacy read paths remain preserved.

`npm run check:env-safety` passed: no real env files are tracked and the local binding is `dev`. The mandatory `npm run release:check` and staging runtime gates were not run because deployment identity was not established. No contract sync, project creation, deployment, fixture write, push, merge, or production operation occurred.

### Exact next actions

- Vercel owner: restore/reconnect read access to team `team_E99dpe08xO9ya2nG299DLdit` / scope `masjaaks-projects`, or provide owner-verified staging project ID, environment, branch and settings. If a new billable Vercel project is needed, obtain separate approval before creating it.
- Convex owner: confirm `hardy-panther-832` ownership, project and deployment type, data ownership, and recovery path. A future additive V2 contract sync requires separate approval after those checks.
- Clerk owner: reauthenticate the CLI and confirm a dedicated staging test instance with exact allowed origin and JWT template. Do not use production keys.
- After all identities and bindings pass, preserve rollback coordinates and run the repository-mandated release gate before staging contract sync and frontend deployment.

## Infrastructure access recovery decision — 2026-10-14

**Decision remains NO-GO.** Vercel team/project/member reads return 403; the Vercel CLI is absent and no Vercel staging project is verified. The profile reports Hobby, but team billing and commercial eligibility are unknown. The protected production project must not serve as the certified separate staging target.

**Proposed Vercel project:** `teamsplitterplp-staging` under `masjaaks-projects`; Vite at repository root, existing build command, `dist/client`, default Preview environment, project-level Preview variables, Vercel Authentication protection, no production alias/domain, and no Git automation at creation. Project creation is held for access, cost and explicit approval. The current remote `staging` branch points to the production commit; V2 branch push requires separate authorization.

**Convex recommendation: B — fresh dedicated Tournament V2 staging deployment after owner confirmation.** `hardy-panther-832` is missing V2 APIs; `exciting-goose-514` is partial and missing 12 tournament exports plus one participation projection. Neither candidate has verified owner, type, active consumers, current row inventory or recovery state. The current V2 project has no `staging` or `dev/staging` reference. `formal-peccary-255` is current development and must not be repurposed.

Four current source crons have no stage-disable flag, including a daily invitation campaign. This is an additional block to syncing until stage-safe cron and external-delivery behavior is guaranteed. Historical P1-01 remains a production-readiness issue and does not independently block synthetic-data staging.

Clerk browser login was reported complete, but `clerk doctor --json` still says the CLI token is expired/invalid and the OAuth process is waiting for callback. The linked app is TEAMSPLITTER and linked development instance is `ins_3E5G2PPQppEvieD9fVYw8PdVbEf`; staging instance, issuer, redirect origins and keys remain unverified. Use a dedicated Clerk Development instance for stage.

Next: restore Vercel team-scope access in the connection UI, complete the Clerk CLI OAuth callback, have the Convex owner verify candidate ownership/data/recovery or approve a fresh stage, resolve cron side effects, and approve the proposed Vercel resource/cost. Rebuild the binding matrix before any deployment or sync.

## Source safety gate update — 2026-10-15

**Decision: SOURCE SAFETY PASS / STAGING NO-GO / PRODUCTION NO-GO.** The application now has a fail-closed runtime binding contract, production-only cron registration with handler-level guards, invitation and external integration enforcement, explicit `APP_ORIGIN` validation, Clerk issuer matching, and a Vercel Preview build binding check. These changes are local source only and do not certify or change a remote target.

| Gate | Result | Evidence / blocker |
|---|---|---|
| Runtime identity and unknown default | SOURCE PASS | Missing/mismatched system-vs-expected Convex URLs resolve to `unknown`; real side effects require explicit verified production config. |
| Four cron registrations and execution handlers | SOURCE PASS | No registrations outside verified production; all four handlers independently no-op outside production or the controlled local test harness. |
| Invitations, retries, push, Hermes, Sheets | SOURCE PASS | Server-side gates at queue/resume/batch, delivery/retry, transport, outbox/claim, and Sheets export boundaries. No real provider was called. |
| APP origin and Clerk issuer | SOURCE PASS | Stage origin requires exact matching HTTPS values and rejects production aliases; hosted issuer must match expected issuer. |
| Vercel Preview binding assertion | SOURCE PASS | Tests require explicit staging marker, paired non-production Convex endpoints, test-mode Clerk key, and matching expected issuer. |
| Vercel project identity/settings | BLOCKED | Team-scoped access still 403; no staging project ID, Preview values, domain, protection, or prior deployment ID verified. |
| Convex staging identity/data lifecycle | BLOCKED | `hardy` lacks V2 APIs; `exciting` is partial; no candidate owner, consumers, row inventory, independent lifecycle, or recovery is verified. |
| Clerk staging identity/callbacks | BLOCKED | CLI reports expired/invalid token; no staging instance, issuer, origin allowlist, or callback is verified. |
| Rollback/snapshot | BLOCKED | No previous staging frontend/backend version or recovery snapshot is known. Capture before any future sync. |
| Production readiness | NO-GO | Historical ownership P1-01 remains open; production environment transition and release gates are not authorized or verified. |

### Exact staging environment contract

Backend variables: `PLP_RUNTIME_ENVIRONMENT=staging`; expected Convex cloud/site URLs matching the deployment's system URLs; `APP_ORIGIN` matching `PLP_EXPECTED_APP_ORIGIN` on the exact HTTPS staging origin; matching `CLERK_JWT_ISSUER_DOMAIN` / `PLP_EXPECTED_CLERK_JWT_ISSUER_DOMAIN`; `PLP_SIDE_EFFECTS_MODE=disabled`; `PLP_CRON_MODE=disabled`. HTTP is permitted only for loopback origins in explicitly verified development.

Vercel Preview variables: `VITE_PLP_RUNTIME_ENVIRONMENT=staging`; paired stage-only `VITE_CONVEX_URL` / `VITE_CONVEX_SITE_URL`; Clerk `pk_test_` publishable key and `VITE_EXPECTED_CLERK_JWT_ISSUER_DOMAIN` whose hostname matches its encoded Clerk host. Do not add production VAPID, Hermes, Sheets, email/SMS, webhook, payment, Clerk, or admin-session credentials. Do not set `PLP_TEST_AUTOMATION` in a deployment.

### Production transition before a future release

Configure the production Convex environment marker, exact expected cloud/site URLs, exact production `APP_ORIGIN` / expected origin, matching production Clerk issuer pair, `PLP_SIDE_EFFECTS_MODE=production`, and `PLP_CRON_MODE=production` before deploying this source to production. Vercel's production build must use the explicit production marker and existing verified Convex URLs. This task changed only the Vercel build command source; it did not set production variables or deploy. Missing settings intentionally disable the new guarded crons and integrations.

No staging sync, Vercel deployment, production action, push, merge, or external provider call occurred. Proceed only after the Vercel owner restores read access, Convex owner verifies/provisions an approved isolated target, and Clerk owner verifies the dedicated test identity and callbacks.
