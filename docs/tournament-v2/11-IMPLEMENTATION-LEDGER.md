# Tournament V2 — Implementation Ledger

**Updated:** 2026-10-13 (Asia/Jakarta)
**Feature worktree:** `/Users/masjak/Developer/teamsplitterplp-tournament-v2`

**Branch/integrated source:** `codex/tournament-v2` at `ae27a05599e99c81978322f72067d12d1fa17b28` (follow-up source based on the reported `0be51c7242171ac6eede2e38f7c39b4729271abd` checkpoint)

## Current phase

**Tournament V2 and its isolated backend E2E harness are locally committed. Authenticated dev E2E passed for the scenarios recorded below; the final unread-preview helper extraction passed full local gates and dev contract sync. Clerk password-UI sign-in and exact Testing Token expiry remain unverified. Staging is deferred and production is prohibited.**

## Development environment recovery and final verification — 2026-10-12

- The recoverable backup at `/Users/masjak/Developer/teamsplitterplp-tournament-v2-safety-backup-20261011T170017` preserves the initial 78 tracked and 198 untracked changes plus every later worktree delta. Incremental manifests and the aggregate backup union pass SHA-256 readback; `.env.local`, browser profiles and temporary build output are excluded. The pre-sync generated Convex references are separately preserved.
- Clerk CLI 3.4.1 was reauthenticated through the official browser flow. `TEAMSPLITTER` dev instance `ins_3E5G2PPQppEvieD9fVYw8PdVbEf` is linked; no production instance is linked. Its `convex` JWT template, email/password sign-in/up and email-code verification are present. Dev keys and the verified issuer are in ignored `.env.local` mode 0600; values are not recorded here.
- The V2 Convex contract was synced to the dedicated `reza-pahlevi:teamsplitterplp:dev/tournament-v2` deployment (`formal-peccary-255.convex.cloud`, type `dev`). The remote Clerk issuer is set. `function-spec` verified all 14 required V2 public operations and their argument/return metadata. An invalid admin token was rejected before `tournaments.createEvent` could write.
- Route smoke uses actual V2 routes/UI with local fixture providers and a two-stage Seatbelt policy. The actual command passes 49/49 critical routes, hydration and runtime checks, with zero unexpected browser egress. This is fixture-backed route verification only.
- No staging or production deployment occurred; no production access was used during this recovery. The offline route smoke is fixture-backed. No backend browser E2E, test identity, test admin, or persistent member/admin/realtime workflow has been verified. Six implementation/harness commits were created before this documentation checkpoint; no push or merge occurred.

## Local Git checkpoint — 2026-10-12

AGENTS §6 requires tests, typecheck, build, route smoke, compatible Convex verification when the contract changes, and diff/secret review. It does not make backend browser E2E, staging readiness, or production approval a precondition for a local feature commit. All §6 gates passed on the integrated source tree before these commits. Cross-group dependencies mean intermediate commits were not individually tested; the integrated source state below is the verified state.

| Group | Local commit |
|---|---|
| Tournament V2 specifications and evidence | `783147db57f2787412e2f0cf7a87836ffdc741fd` |
| Tournament domain/backend | `262b6c3017bd15f36e124b6e80ba7fcbb77982d1` |
| Bracket engine and scheduling | `b7c3cd94fee166a5f278f6b3b72aa48ed372cef8` |
| Tournament/Bracket UI and member flows | `d5d36ca41acffca185471274ac90d3912060ec56` |
| Offline route-smoke and fixture harness | `c81b48e7ece8a97fbff26698bb7a5dbc90caa9b4` |
| Development backend E2E isolation runner | `ef3380d9483ab5640db5e344048eb25dbdce484d` |

- The integrated source state at `ef3380d9483ab5640db5e344048eb25dbdce484d` passed the mandatory test/type/build/route-smoke gates; the final engineering-memory commit records this checkpoint. No push, merge, staging deployment, or production deployment occurred.
- Generated visual PNGs and the full machine-readable lint JSON remain local QA output and were excluded from the commits. Their contents are preserved in the recovery snapshots.
- The harness dependency installation added `@clerk/testing` and `@playwright/test`; npm reported 11 dependency audit findings (3 moderate, 8 high). No audit fixes or unrelated dependency cleanup were applied.

## Hardening and visual QA update — 2026-10-11

- Rendered the actual V2 page/components in the isolated local Vite fixture harness. `qa/tournament-v2/evidence/visual-qa/` contains 90 screenshots for all 18 requested states at 360, 390, 768, 1024 and 1440px. `visual-qa-metrics.json` records zero external requests, overflow, clipped bracket actions, native selects, broken images, and page errors. Manual critique and refinements are recorded in `visual-review.md`.
- Fixed the Event wizard's unassociated labels; gated 5v5 generation on server readiness; gated “Tandai Ready” on participant, roster, and first-stage readiness; made bracket controls wrap on mobile; replaced participant/group native selects with PLP SoftSelect; and separated pure list/readiness/lifecycle selectors from React component modules.
- Added focused regression tests for wizard labels, readiness-gated generation, lifecycle prerequisites, and group-select rendering. At that checkpoint: 385 files / 4,196 tests PASS; typecheck PASS; build PASS; stable route map PASS. The root browser route smoke had not yet been isolated.
- These browser captures use fixture-only backend responses and prove rendering only. Real admin/member persistence and realtime remain unverified because an isolated browser-backed Convex/Clerk environment is unavailable. The production-backed route smoke was deliberately not run; the later isolated local run is recorded below.

## Safe smoke recovery — historical checkpoint (2026-10-11; superseded by the 2026-10-12 recovery update)

- Protected the original uncommitted work before edits with a local SHA-256 backup at `/Users/masjak/Developer/teamsplitterplp-tournament-v2-safety-backup-20261011T170017`; all 78 tracked modifications and 198 untracked files matched the backup manifest. The pre-build ignored `dist/` was separately backed up and verified.
- Replaced the direct browser smoke entry with a fail-closed macOS Seatbelt runner. It grants only per-run preview/DevTools loopback ports and Chrome’s required local IPC paths, strips app/auth/proxy overrides, rejects external smoke URLs, and has no unisolated fallback. The route itself blocks external HTTP with CDP Fetch; a controlled WS probe fails under the inherited Seatbelt. Reserved-address TCP/UDP probes returned `EPERM`.
- The default runner uses only a verified executable under the Playwright browser cache. It refuses system Chrome, which launched a Google Updater through `launchd` during an earlier diagnostic attempt. The browser process and all children remain under Seatbelt.
- The actual post-build route smoke ran all 49 critical route entries and failed on `Missing Convex environment variable`; the auth callback remained nonterminal and `/room` did not complete its alias redirect. It also reported external preconnect hints for Google Fonts, Clerk and the production Convex host; Seatbelt denied external egress and no production/staging endpoint was contacted.
- The full suite passed **385 files / 4,203 tests**; typecheck, build, stable route map (29/29), env safety, hardening-file ESLint, secret scan and `git diff --check` passed. The repository-wide lint baseline remains failed.
- Convex schema/API changes were classified, but deployment verification is **BLOCKED**. A disposable anonymous local Convex target was created; its function push stopped because `CLERK_JWT_ISSUER_DOMAIN` is missing. Clerk’s linked dev instance exists, but its CLI token is expired and no dev keys or issuer are configured in this worktree. The temporary `.test` issuer was not deployed.
- No feature commits, staging deployment, production deployment or production data writes were made. The route-smoke and Convex contract gates block commits.

## Completed

- Read both case-variant copies of `agent_rule.txt` completely; both are 1,159 bytes / 34 lines and identical. Read global and repository `AGENTS.md`; repository contains only the root `AGENTS.md`.
- Verified origin `https://github.com/masjaak/teamsplitterplp.git`, expected canonical branch and baseline SHA. The only original-checkout item is the untracked user-owned `docs/tournament-v2/` directory.
- Read all nine V2 specs and focused architecture/release/staging contracts. Performed read-only specialist discovery for domain, bracket and UI owners; no agents edited code.
- Created isolated worktree/branch `codex/tournament-v2` from the verified baseline and copied all nine untracked V2 documents. Original documents remain untouched in the canonical checkout. New feature worktree has no `.vercel` production link.
- Updated the V2 specifications to lock Grand Final Reset, keep historical finals unchanged, and use current-master-plan scheduling defaults as proposals. Added this decision/traceability ledger and QA/open-issue records.
- Completed an explicit read-only production inventory against `mellow-ermine-742`; all six rooms, eleven canonical tournaments, one legacy bracket, associated registration/generation aggregates, and empty direct history tables are mapped in `14-PRODUCTION-COMPATIBILITY-MANIFEST.md`. No member-level values were returned and no production writes occurred.
- Verified the separate staging Convex deployment `hardy-panther-832` is reachable and none of the six production room codes are present there. This verifies backend data isolation only.
- Implemented the first Grand Final Reset backend slice: new Double Elimination stage plans include a conditional reset node; winner/loser graph feeds it; Upper Champion victory marks it not required; Lower Champion victory activates it; stage/tournament completion waits for the reset; reset winner becomes champion; conditional reset can be pre-scheduled; final BO validation and audit status are preserved.
- Added focused tests for the graph/preset/preview contract, both Grand Final outcomes, no premature completion, preactivation rejection, BO3 score validation, preplanned schedule persistence, stage apply, and unchanged legacy builder behavior. Focused tests passed: **6 files / 138 tests**. `npm run typecheck` passed; exact command/results are in `12-QA-EVIDENCE.md`.
- Added canonical bracket-only capability access for match scheduling/results/corrections and qualifier advancement while retaining the explicit `tournament_management OR bracket_match` guard. Bracket operators can perform those match operations but still cannot change tournament format. `bracketAccess.integration.test.ts` passes 46 tests.
- Added the member/admin board adapter state for reset nodes: conditional reset is not misread as BYE; reset label and pending/active/not-required status are derived from the canonical match record. Focused UI helper tests pass (18 tests across two files); rendered visual behavior remains unverified.
- Added atomic `tournaments.createEvent`: one mutation creates and links a registration room, canonical tournament and planned stages; derives 5v5 player quota as teams × 5; uses solo-only V2 registration; validates format/capacity/dates/BO; and protects retries with an idempotency key/fingerprint.
- Replaced the room-first creation page with a four-step event wizard for event identity/type/format, capacity, timezone-aware registration/event dates, BO settings, room code and registration opening. It previews the derived quota and sends one create-event request.
- Added V2 exact main-quota registration, tournament-scoped manual waitlist, ordered queue, no-auto-promotion, selected-member promotion, current eligibility/rank-star revalidation, vacancy checks, reason-required queue bypass, audit record and `tournament_management` authorization. V2 member registration/cancellation increments the tournament revision. Party registration remains blocked for V2 events.
- Aligned saved-selection and fallback team rank scores to the same tier-plus-stars formula. Generated canonical teams now persist stable-ID roster snapshots containing display/nickname, primary/secondary role, rank/stars and assigned role/fallback; public/admin/member projections use the approved snapshot whitelist.
- Added a responsive team roster dialog and canonical participant-ID activation from admin/member bracket rows and admin Round Robin labels. Focused UI tests cover duplicate-name IDs and snapshot rank/role display.
- Added read-only team preview, revision/fingerprint-validated approval, deterministic manual swaps with server role matching, and separate exact-quota roster lock for 5v5 and 1vs1. Lock checks each roster's five unique supported roles, snapshot IDs, whole-event player uniqueness and PLP catalog identity. It is idempotent, blocks regeneration/member cancellation/promotion, and gates bracket readiness. Unlocked V2 teams remain hidden from public/member projections.
- Added admin waiting-list controls, separate main/waitlist candidate projections, and narrow bracket-only read access: registration/waitlist candidates and management audit activity are withheld from bracket-only operators.
- Added canonical stage schedule preview/apply with graph ordering, configurable timezone/day window/durations/interval/parallel/rest/weekdays/round preference, conditional reset, explicit replacement IDs and preserved manual/unknown schedule ownership. Apply revalidates the exact preview and writes only times/provenance, with audit and retry idempotency.
- Added manual schedule revision checks and a read-only conflict preview. Known participant/rest, graph dependency and capacity conflicts block saving; the UI requires preview before one-match persistence. Canonical schedules now flow through public/admin projection and the bracket bridge into admin/member displays.
- Replaced V2 automatic primary-role pooling with deterministic minimum-cost primary/secondary matching followed by rank/star power balancing and high-rank distribution. Persist algorithm version `plp-role-power-v2.1`. Domain simulation covers 160 players / 32 role-complete teams / 32 Immortals distributed one per team, input-order repeatability and supported fallback. Convex integration also covers 160 main players / 32 teams through preview, approval and lock with five waitlist entrants excluded.
- Canonical Double Elimination rendering now uses Upper/Lower/GF1/Reset sections, shared full-graph loser/winner feeder labels and cross-section destination links. Real scheduled times and manual markers survive the canonical bridge. Unresolved future opponents remain upcoming, rather than being misclassified as BYE.
- Split waiting-list/individual-lock views and the manual schedule editor into dedicated components to keep the main workspace modules bounded. Removed the unreachable duplicated V2 branch after the explicit party-registration rejection.
- Added result revision checks for V2 match updates/corrections. A stale write is rejected without changing downstream participants; a newer realtime result resets the editor draft and discards a pending confirmation. Grand Final 1 corrections use revision/fingerprint-bound preview and explicit confirmation while preserving the original result and reset schedule.
- Split the Bracket Match stage builder out of the page module. `TournamentBracketPanel.tsx` is now below the 500-line architecture limit; the architecture contract tracks the component boundary rather than carrying a stale overrun exception. The hotfix source fixture now scans the new builder owner.
- Historical gates at 2026-10-12 (superseded by the authenticated E2E checkpoint below): `npm test -- --maxWorkers=1` **PASS** (388 files / 4,236 tests); `npm run typecheck` **PASS** (193 generated Convex refs + 18 Landing Assets refs); `npm run build` **PASS WITH WARNINGS** under loopback-only egress; `npm run check:routes` **PASS** (29); `npm run check:env-safety` **PASS**; `npm run check:route-smoke` **PASS** (49/49, `ROUTE_SMOKE_ISOLATED`); Convex dev contract sync/function-spec **PASS**; `git diff --check` and secret scan **PASS**. The E2E isolation guard tests pass 12/12; `npm run check:backend-e2e -- --preflight` is **BLOCKED** on the missing token, identities, admin bootstrap authorization and browser spec, before any network request. Full lint **FAIL** at baseline debt (7,336 errors / 46 warnings vs 7,787 / 50); current change-scoped lint comparison reports zero added diagnostics.

## Remaining gates / limitations

- The authenticated dev browser E2E passed for the scenarios in `12-QA-EVIDENCE.md`. Its full browser run preceded the `listAdminUnreadPreview` helper extraction; the final extraction preserved the query contract and passed focused tests, the full local suite, typecheck, dev sync, and a remote invalid-token check. Password UI authentication remains NOT VERIFIED.
- Offline route smoke remains `ROUTE_SMOKE_ISOLATED` using local providers; it is separate from backend E2E and does not prove persistence.
- Test identities, the temporary Superadmin/operator, Convex fixtures, and local test configuration were cleaned. The short-lived Clerk Testing Token was removed locally; its exact expiry was not retained.
- Repository-wide lint remains **FAIL** at the last measured baseline: 7,336 errors / 46 warnings versus clean `HEAD` 7,787 / 50. The current change-scoped lint run reports 0 errors and 0 added-line/untracked-source diagnostics; no baseline waiver was applied.
- The latest dependency audit reports 11 advisories (3 moderate, 8 high); production-only audit reports 0. The newly added direct `undici` dependency has no advisory. No upgrades or unrelated lint/dependency cleanup were applied.
- Staging is **DEFERRED BY USER**. Production deployment, writes, and data access remain **PROHIBITED**.
- Historical 1vs1 and Friendly Match owner mappings remain unresolved; all legacy read paths remain preserved.

## Next safe actions

1. Review the three local source/test commits and this evidence checkpoint; do not push or deploy.
2. If password-UI authentication coverage is needed, provision fresh disposable Clerk development identities and temporary admin credentials, rerun that focused flow, and clean them up using the same verified dev-only process.
3. Resolve historical 1vs1 and Friendly Match ownership with the competition owner before migration; do not remove the legacy read paths.
4. Reopen staging review only through separate authorization and staging-specific contract verification.

## Relevant source-level findings

- New V2 event creation is atomic; older create APIs remain for legacy/admin compatibility.
- V2 registration is solo-only, exact-quota and tournament-scoped with manual audited waitlist promotion. The dev browser E2E verified one real member flow and a 160-player/32-team backend-fixture scale scenario; it did not create 160 Clerk users.
- Canonical V2 generation previews, revalidates, approves and locks with immutable snapshots, global primary/secondary matching and manual role-aware swaps. The 160-player/32-team dev E2E passed with unique assignments, recorded rank distribution, and seven secondary-role fallbacks. Staging remains unverified.
- Saved-selection and fallback generation use the same tier-plus-stars score. Numeric fairness weights remain OPEN.
- Grand Final Reset is enabled for newly planned canonical Double Elimination stages; backend integration tests cover activation and completion. Admin/member visual state and staging verification remain outstanding.
- Canonical match operations accept the narrow `tournament_management OR bracket_match` capability set. Auto/manual schedule provenance, preview/apply, conflict/revision rejection, persistence, and admin/member display were exercised against dev. Broader full-format graph simulations remain open.
- Round Robin completion uses standings-based champion resolution and fails closed when the configured stage has no unique winner; focused champion tests cover the behavior. Cross-group tie-break/seed policy remains open.

## Authenticated development E2E and cleanup — 2026-10-13

- Verified Clerk app/instance and local test-key environment for development only. Clerk `whoami` showed the expected TEAMSPLITTER development instance; two `clerk_test` members were created, used through a real `email_code` Clerk session, then deleted and independently read back as `resource_not_found`. Password UI sign-in was not exercised.
- The PLP admin path remained the existing custom username/password session model. A temporary audited internal bootstrap created a Superadmin and a bracket-only operator with fixed server roles; the bootstrap module and flag were removed, and both admin records/access/sessions were verified absent. `adminAccess.clerkUserId` remains metadata and does not bind Clerk identities to admin sessions.
- `npm run check:backend-e2e` passed against `reza-pahlevi:teamsplitterplp:dev/tournament-v2`. It verified persistent registration/profile eligibility, exact quota and manual waitlist promotion, capacity modification, 160-player/32-team deterministic balancing and roster lock, RR/SE/DE advancement and both Grand Final Reset outcomes, automatic/manual schedule persistence, realtime admin/member views, member privacy, and server-side capability denials. The full coverage and measured rank/fallback distribution are recorded in `12-QA-EVIDENCE.md`.
- The private fixture ledger recorded five namespaced events, bounded test data, `cleanupVerified=true`, and no cleanup error. Independent readback confirmed all created event/player/profile/admin fixture records absent. The local `.env.e2e.local` was cleared and remains mode 0600. The Clerk Testing Token was removed locally; it is documented as short-lived, but the exact expiry time was not retained.
- After the full browser pass, `notifications.listAdminUnreadPreview` implementation was extracted into `notificationAdminOps.ts` to keep the public `notifications.ts` facade under the repository's 700-line architecture limit. Its public signature remained unchanged. Focused architecture/admin notification tests passed 87/87, the full local suite passed 4,252 tests, typecheck/build/49-route smoke passed, and the exact dev deployment synchronized and rejected an invalid admin token as `ADMIN_SESSION_INVALID`. The browser E2E was not repeated after this internal helper extraction because test actors and fixtures had been cleaned up.
- Current repository-wide lint remains **FAIL** at the last measured baseline (7,336 errors / 46 warnings versus clean `HEAD` 7,787 / 50); the current 33-file changed-source run has 0 errors, 0 added-line diagnostics, and 0 diagnostics in untracked source. The dependency audit reports 11 existing advisories (3 moderate, 8 high); production-only audit reports 0, and the newly added direct `undici` dependency has no advisory. No unrelated cleanup or automatic dependency upgrades were applied.
- **Release boundary:** no staging or production deployment/write/data access occurred. Historical 1vs1 and Friendly Match ownership mappings remain incomplete; legacy read paths remain preserved. Staging review is still deferred and not authorized.

## Local verification commits — 2026-10-13

| Change | Commit |
|---|---|
| V2 room and tournament projections | `4b125f2a7b41dfcacf12826606e96603a1c05592` |
| Bounded admin unread notification preview | `151e97b65f557fd0c06bbc86c7c40d8f216880ed` |
| Isolated development backend E2E and fixtures | `ae27a05599e99c81978322f72067d12d1fa17b28` |

The integrated source tree at `ae27a05599e99c81978322f72067d12d1fa17b28` is the tested state: 4,252 tests, typecheck, build, stable-route and environment gates, `ROUTE_SMOKE_ISOLATED`, exact-dev Convex sync, and source/diff scans passed. The full browser E2E was run before the final internal unread-preview helper extraction; that extraction was verified by focused tests, the full local suite, typecheck, dev sync, and the live invalid-token contract probe. The evidence/documentation commit follows as a docs-only checkpoint. No push, merge, staging deploy, or production deploy occurred.

## Final local acceptance and reviewable commits — 2026-10-14

The acceptance review began at `c5dc77b96c064a501daa03c1102cdad862e96c66` on `codex/tournament-v2`. The authenticated backend/browser E2E was repeated after the archived-state admin projection and erased TypeScript row-type adjustment; it passed against the exact development deployment (one full test, 4.7 minutes). The local visual fixture metadata was corrected separately and its 90-screen matrix was rerun. Bootstrap code and credentials were removed after the second successful E2E.

| Change | Local commit |
|---|---|
| Archived lifecycle state exposed in the admin detail projection, with regression coverage | `eec93229b78ddc81515e495adadf613a9618ef5e` |
| Initial V2 team-generation preview enabled at exact closed quota, with lifecycle regression coverage | `c2f0722830f39ce47ff634a2f4caf3ac4f3063fa` |
| Responsive admin header, tournament overview, and mobile Round Robin standings | `05394dab4e05ed7b3f32a4f6100459303742066a` |
| Authenticated backend E2E coverage, bounded recovery, and visual fixture contract | `32e7da7a2026601cddbaeb110c35d2451b08e81b` |

At the integrated feature commit, `npm test -- --maxWorkers=1` passed 4,259 tests, typecheck/Convex API contract passed, build passed, stable route check passed 29/29, offline route smoke passed 49/49, and the full authenticated development E2E passed. The final 90-screen visual matrix passed after four exact local navigation-timeout retries; its consolidated evidence is in `qa/tournament-v2/evidence/critique/final-local-acceptance-20261014.md` and the associated screenshot folder. The local full-lint gate remains FAIL on repository baseline debt; changed-source comparison shows zero normalized additions and zero added-line diagnostics.

The verified dev-only Superadmin/operator, Clerk test identities, sessions, and seven bounded E2E events / 306 player fixtures were removed and read back absent. A final reconciliation scanned all 87 exact room codes from 41 private ledgers, recovered and removed one older empty namespaced room/tournament, and then verified zero matching rooms, tournaments, players, or profiles across the dev tables. All 41 private ledgers and 61 old backend E2E / 3 route-smoke temp directories were removed after readback. The temporary bootstrap function and enable flag are removed locally and from the exact dev deployment; four sanitized bootstrap audit rows remain. `.env.e2e.local` was removed. The `PLP_V2_E2E_FIXTURE_TARGET` dev fixture guard remains for future bounded, capability-protected development tests. Clerk's Testing Token was removed locally; the API inventory exposes creation but no revoke route, and its exact server-side expiry was not retained, so token expiry is NOT VERIFIED.

Historical Season 1/Season 2/1vs1/Friendly Match ownership evidence remains partial; legacy read paths remain intact. Staging remains NO-GO until those mappings and staging Vercel/Convex environment bindings are verified under separate authorization. No push, merge, staging deploy, production access, or production deployment occurred.

## Final pre-staging audit — 2026-10-14

This read-only review started from `3d982e8a44fbc82ea9f04d51a18b935c19185821` on `codex/tournament-v2`, matching the requested HEAD. No application/business logic, schema, credentials, or service bindings were changed. Existing untracked QA screenshots, JSON evidence, and `test-results/` were preserved.

- **P1-01 remains open.** The dated 2026-10-10 production manifest maps the known records and ownership families, but 1vs1/Friendly event labels remain unresolved and current production rows were not refreshed. Season 1 has no bracket/result/history owner in that snapshot. See `15-HISTORICAL-OWNERSHIP-AUDIT.md`.
- **P1-02 remains open.** Vercel project enumeration returned 403 for scope `masjaaks-projects`; the Vercel CLI and `.vercel` link are absent. The documented Convex staging candidate `hardy-panther-832` is reachable and has canonical table names, but its function spec lacks the V2 `tournaments.js` API and the `playerHistory.getPlayerHistoryPage` endpoint. Its exact schema indexes are not ready/verified. See `16-STAGING-BINDING-AUDIT.md`.
- The Clerk app metadata shows one development and one production instance. Local `.env.local` uses the development/test identity; the staging Convex issuer matches that development issuer. No Vercel Preview Clerk binding or staging origin was verified.
- **PASS:** 155 targeted local compatibility tests across 10 files. They cover history route safety, canonical/legacy projection, legacy bracket source selection, API facade stability, and participant-mode behavior. No full suite or E2E was repeated.
- No production data query, staging deployment, schema sync, migration, Vercel/Clerk/Convex mutation, push, or merge occurred. Staging deployment remains unauthorized. Final recommendation: **NO-GO**; see `17-PRE-STAGING-GO-NOGO.md`.

## Authorized production read-only historical audit — 2026-10-14

This section supersedes the prior audit boundary only for the limited reads listed here. No application code, schema, credentials, or environment bindings changed.

- Verified Convex context: team `reza-pahlevi`, project `teamsplitterplp`; current local binding remained `formal-peccary-255` / `dev`. `function-spec --prod` resolved the project's default production deployment to `mellow-ermine-742.convex.cloud` (473 functions). Production Queries were confirmed in the function spec before any record lookup.
- **PASS:** One existing bounded public-safe room summary returned six current room IDs/titles/statuses; four exact-room legacy bracket lookups were run, with one repeated Season 1 null lookup to confirm CLI empty-result behavior. Season 2’s legacy Double Elimination bracket and champion `Kredit Immortal` were verified.
- **READ_ONLY_QUERY_UNAVAILABLE:** Per-match scores/statuses were not queried because existing bracket match readers use unbounded `.collect()`. Canonical public/admin tournament readers either return participant/profile fields or require admin capability and broad records. The 1vs1/Friendly canonical mappings therefore remain open.
- No production mutation, action, schema migration, deployment, credential change, push, or merge occurred. Staging remains unauthorized and NO-GO. Sanitized evidence/query audit: `15-HISTORICAL-OWNERSHIP-AUDIT.md`.

## Controlled staging identity verification — 2026-10-14

The current user authorized staging preparation and conditional staging deployment. The earlier statement above that staging was unauthorized describes the preceding audit and is superseded for this run. Deployment did not pass the required safety gates.

- Vercel identity read authenticated as `masjaak`. The default inventory returned 13 projects and included the protected `teamsplitterplp` project (`prj_q1DQnttZX1oNNRWi8UQlmuhRAZjZ`). No separate staging project was visible. The team-scoped `GET /v10/projects` request returned 403 for `masjaaks-projects`; no Vercel deployment was attempted. The Vercel CLI and local `.vercel` link are absent.
- Read-only Convex `function-spec --deployment hardy-panther-832` resolved to `https://hardy-panther-832.convex.cloud` and returned 241 functions. It does not expose the V2 `tournaments.js` API or `playerHistory.getPlayerHistoryPage`. Ownership, deployment type, exact schema/indexes, and independent data lifecycle remain unverified.
- Clerk doctor identified the linked `TEAMSPLITTER` development instance, but the Clerk API token is expired or invalid. No staging-specific Clerk identity or frontend binding was verified.
- `npm run check:env-safety` passed: no real environment files are tracked and the local Convex binding is `dev`. This does not establish staging bindings or a content-level secret scan.
- No contract sync, deployment, browser E2E, visual QA, staging fixture creation, production mutation, push, or merge occurred.

Historical ownership P1-01 remains a production-readiness issue. It does not by itself block an isolated staging run using synthetic data. The current staging NO-GO is due to P1-02 environment identity and contract readiness.

## Infrastructure unblock review — 2026-10-14

No infrastructure was created or changed. No source, schema, or deployment was modified; the 4,259+ development suite was not rerun.

- Vercel identity is `masjaak`, default team `team_E99dpe08xO9ya2nG299DLdit`; account profile reports Hobby. Team membership and role remain unverified: team, project-list and member reads return 403 for `masjaaks-projects`. The default inventory contains 13 projects and no visible staging-named project. Vercel CLI and `.vercel` link are absent.
- Local V2 dev remains `reza-pahlevi:teamsplitterplp:dev/tournament-v2` → `formal-peccary-255.convex.cloud` (491 functions). The current project has no `staging` or `dev/staging` reference.
- `hardy-panther-832` has 241 functions and lacks V2 tournament/history APIs. `exciting-goose-514` has 467 functions but is missing 12 local tournament exports and one participation projection. Ownership, type, consumers, current rows and rollback remain unverified for both.
- The current Convex source registers four always-on crons, including a daily community-invitation campaign. No stage-disable flag exists.
- Clerk CLI OAuth was started, but the login process awaits its callback and `clerk doctor` still reports an expired/invalid token. No staging Clerk instance or frontend binding was verified.

Recommendation: use a fresh dedicated V2 staging deployment after owner/project access is established. Do not reuse either historical Convex candidate yet.

## Source-level staging safety hardening — 2026-10-15

This change starts from branch `codex/tournament-v2`, HEAD `3d982e8a44fbc82ea9f04d51a18b935c19185821`. Existing source edits, audit documents, and untracked QA evidence were preserved. This was a local source change only; no deployment, schema sync, service mutation, production connection, push, or merge occurred.

Verified source and documentation commit: `1aa86f2` (`Harden staging runtime safety boundaries`).

- Added an explicit server runtime identity contract: verified `production`, `staging`, `development`, or `unknown`. It requires the declared environment and exact expected/system Convex cloud and site URLs. Missing or mismatched bindings resolve to `unknown`; real provider operations require verified production, explicit production mode, a clean production origin, and matching Clerk issuer.
- The four cron registrations remain production-compatible but register only with verified production bindings and `PLP_CRON_MODE=production`. Their handlers independently guard execution. Staging and unknown deployments register none; stale scheduled invocations no-op.
- Community invitation queue, noon generation, resume, and batch/retry handlers now enforce the runtime gate before writes or scheduling. Web Push dispatch and retries, member-wide announcements, Google Sheets export, and Hermes worker/outbox operations also guard server-side. The Convex source audit found no direct email/SMS, payment, or webhook provider transport; no external adapter was invoked.
- `APP_ORIGIN` no longer falls back to production. Hosted staging/production require matching explicit HTTPS origins; verified development may use HTTP only on loopback. Announcement URL normalization rejects production aliases outside production and retains internal-route/open-redirect checks. Clerk auth config requires an issuer; staging/production issuer values must match their expected issuer.
- Added Vercel build assertions for Preview and Production bindings. Preview requires the `staging` marker, paired non-production Convex endpoints, a Clerk `pk_test_` publishable key, and a matching expected issuer. The existing Production build command now states the `production` marker with its existing production Convex URLs. These checks do not authorize backend actions.
- A test-only synthetic development identity enables in-memory invitation fixtures while real providers stay disabled. No staging environment values or secrets were created.

The exact staging variable contract, rollback prerequisites, and infrastructure blockers are recorded in `16-STAGING-BINDING-AUDIT.md`, `17-PRE-STAGING-GO-NOGO.md`, and `18-STAGING-ACCEPTANCE-REPORT.md`. Historical ownership P1-01 remains open for production rollout; staging remains NO-GO until Vercel, Convex, and Clerk identities are independently verified.
