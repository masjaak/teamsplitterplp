# Tournament V2 Staging Acceptance Report

**Date:** 2026-10-14 (Asia/Jakarta)
**Result:** **NO-GO — NOT DEPLOYED / NOT ACCEPTED**
**Scope:** User-authorized staging preparation and conditional staging deployment. Safety gates stopped work before any deployment or staging mutation.

## Source and worktree

- Repository: `/Users/masjak/Developer/teamsplitterplp-tournament-v2`
- Branch / HEAD: `codex/tournament-v2` / `3d982e8a44fbc82ea9f04d51a18b935c19185821`
- Existing audit edits, QA evidence, screenshots, and `test-results/` were preserved. No application or backend source was changed by this execution.
- Canonical production checkout remained on `production/plp-canonical` at `45319871e0a7046623ac2a795d5cf9174ae51b46`; it had a pre-existing untracked `docs/tournament-v2/` directory. This execution did not modify that checkout.

## A. Infrastructure and binding matrix

| Service / binding | Expected target | Actual verified target | Deployment type / variable scope | Isolation |
|---|---|---|---|---|
| Vercel | Dedicated non-production project, distinct from the protected production project | Connected user `masjaak`; default team ID `team_E99dpe08xO9ya2nG299DLdit`; accessible inventory had 13 projects and included production `teamsplitterplp` (`prj_q1DQnttZX1oNNRWi8UQlmuhRAZjZ`). No separate staging project was visible. Team-scoped `GET /v10/projects` returned 403 for `masjaaks-projects`. | Project settings, Preview scope, Git mapping, domains, protection, environment variables and billing configuration unavailable. CLI and `.vercel` link absent. | **NOT VERIFIED — STOP** |
| Convex | Dedicated staging deployment, distinct from `formal-peccary-255` dev and production | Candidate `hardy-panther-832` at `https://hardy-panther-832.convex.cloud`; function spec returned 241 functions. No V2 `tournaments.js` API or `playerHistory.getPlayerHistoryPage`. | Candidate project owner, deployment type, schema/indexes, env values, data lifecycle and rollback version unknown. | **PARTIAL — FAIL V2 contract readiness** |
| Clerk / JWT issuer | Staging-only test instance and matching `convex` JWT template | Linked app `TEAMSPLITTER` development instance `ins_3E5G2PPQppEvieD9fVYw8PdVbEf`; Clerk CLI authentication token expired or invalid. No staging-specific instance or frontend binding verified. | Staging issuer/key scope, JWT template binding, session policy and allowed origins unknown. | **NOT VERIFIED — STOP** |
| Frontend Convex URL / WebSocket | Staging Convex host only | No Vercel Preview values or staging artifact. | No build-time Vite injection or runtime traffic to inspect. | **NOT VERIFIED** |
| Clerk publishable key / redirect URLs / domain | Test key and exact staging origin | No staging Vercel variables, domain, callback URL or Clerk allowlist available. | No values read or changed. | **NOT VERIFIED** |
| Admin sessions / capabilities | Existing custom admin username/password sessions with stage-only records and required capabilities | No staging login, session, capability assignment or bootstrap verification. | No admin secret or data read. | **NOT VERIFIED** |
| External integrations | Disabled, mocked or provider test modes | No staging runtime existed; no webhook, email, SMS, WhatsApp, payment or automation action was invoked. | No runtime configuration inspected. | **NOT VERIFIED** |

## B. Deployment

- **Deployment status:** Blocked before deployment.
- **Staging URL / Vercel deployment ID:** None.
- **Convex contract sync:** Not performed. The candidate contract is currently incompatible with V2 requirements.
- **Source commit:** `3d982e8a44fbc82ea9f04d51a18b935c19185821`.
- No Git push, merge, production promotion, project creation, environment change, or production deployment occurred.

## C. Functional QA

All staging functional cases are **NOT RUN** because no verified staging frontend/backend pair exists: admin authentication, member authentication, event creation, registration and eligibility, duplicate/quota/waiting-list handling, capacity changes, 160-player / 32-team generation, all bracket formats, both Grand Final Reset outcomes, scheduling, realtime synchronization, team identity/privacy, authorization boundaries, and historical compatibility on a stage runtime.

The live read-only Convex function metadata confirms the candidate is not V2-ready. No database rows were inspected, no staging fixture was created, and no operation is represented as a persistence PASS.

## D. Visual QA

- Desktop, tablet and mobile staging renders: **NOT RUN**.
- Screens inspected on the actual staging URL: none; no staging URL exists.
- Staging screenshots: none.
- Prior local 90/90 visual evidence remains local acceptance evidence only and does not establish staging visual acceptance.
- No UI changes were made.

## E. Safety, cleanup and rollback

- **Production isolation:** No production Convex data or application endpoint was queried or changed. The Vercel account inventory included metadata for the protected production project; no project settings or deployment operation was accessed. Full production isolation cannot be proven while Vercel project scope is denied.
- **External services:** No deployment runtime or outbound application request was exercised; no real member messages, invitations, notifications, email/SMS, webhooks, or payments were sent.
- **Fixtures:** None created; no cleanup was required.
- **Credentials:** No credential values were emitted or copied. `npm run check:env-safety` **PASS**: no real env files are tracked and the local Convex binding is `dev`. A full content-level secret scanner was not run.
- **Rollback:** NOT VERIFIED. No prior staging Vercel deployment ID or confirmed Convex stage version was available, so a compatible rollback pair cannot be established.

## F. Historical compatibility

Season 2 legacy Double Elimination bracket and champion `Kredit Immortal` remain verified by the prior bounded production audit. Season 1 ownership, 1vs1 mapping, Friendly Match mapping and canonical per-match ownership remain partial or unknown; see documents 14 and 15. Legacy readers remain preserved, and prior local compatibility evidence covers 155 tests across 10 files.

Historical P1-01 remains a production-readiness and migration blocker. It does not by itself block isolated synthetic-data staging. No production history was copied or migrated.

## G. Release decision

- **Staging acceptance:** **NO-GO / NOT ACCEPTED**.
- **Production readiness:** **NO-GO**; historical ownership P1-01 remains open, and production deployment/migration is prohibited.
- **P0:** None identified in this read-only preparation.
- **P1 staging blocker:** P1-02 — Vercel team-scope 403 and no verified staging project; Convex candidate lacks the V2 API and its ownership/data lifecycle are unverified; Clerk CLI authentication is expired and no staging identity is verified.
- **P2:** Existing lint baseline and development dependency advisories remain as recorded in the audit. The mandatory release gate was not run because deployment identity failed first.

**Exact next action:** The Vercel owner must restore read access for `team_E99dpe08xO9ya2nG299DLdit` / `masjaaks-projects` or provide owner-verified staging project details. The Convex owner must verify `hardy-panther-832` ownership, deployment type, data separation and recovery state. The Clerk owner must reauthenticate and confirm a dedicated staging test instance and approved origin. If a new billable Vercel project is needed, obtain approval before creation. Rebuild the binding matrix and rollback plan before any contract sync or deployment.

No production deployment, production mutation, data migration, Git push or merge is authorized by this report.

## Infrastructure access recovery supplement — 2026-10-14

The result remains **NO-GO / NOT DEPLOYED**. These were read-only identity and metadata checks; no project, deployment, schema, environment variable, user or fixture was created.

### Vercel

The connected user is `masjaak`; default team ID is `team_E99dpe08xO9ya2nG299DLdit`, and profile billing reports Hobby. `list_teams` returned zero; exact team/project/member calls returned 403 for `masjaaks-projects`. The Vercel CLI and local `.vercel` link are absent. The accessible inventory lists 13 projects, including production `teamsplitterplp`, but no staging-named project. No Preview settings or environment values were read.

`teamsplitterplp-staging` is a proposal only. Proposed settings: existing team ownership after access is restored; Vite/root build using existing `vercel.json`; output `dist/client`; default Preview only; project-level Preview variables; Vercel Authentication protection; no production alias/domain; Git automation initially disabled. Because the production build command hardcodes the production Convex host when `VERCEL_ENV=production`, only Preview deployments are acceptable. `origin/staging` currently points to the production commit and the V2 feature branch has no upstream.

Current user metadata reports Hobby, but team billing and commercial eligibility are unknown. Vercel publishes Hobby at $0/month for personal/non-commercial use and Pro at $20/month with $20 usage credit; additional paid seats and overage usage may add cost. No project or plan change was approved. [Vercel pricing](https://vercel.com/pricing), [Hobby plan](https://vercel.com/docs/plans/hobby), [Pro plan](https://vercel.com/docs/plans/pro-plan).

### Convex candidate comparison

| Candidate | Live metadata | Contract / identity result |
|---|---|---|
| `hardy-panther-832` | 241 functions; table-name-only inventory of 58 tables, including the canonical four plus rooms, profiles, admins, merch and notification tables | No V2 `tournaments.js` or `playerHistory.getPlayerHistoryPage`; previous probe found `tournaments.by_updatedAt` missing. Owner, project/type, current rows, consumers and rollback unknown. |
| `exciting-goose-514` | 467 functions; URL `https://exciting-goose-514.convex.cloud` | Old source comment calls it staging dev. Missing 12 current `tournaments.ts` exports and `tournamentParticipation.listMyActiveTournamentParticipations`; owner, type, consumers, data and rollback unknown. |
| `formal-peccary-255` | 491 functions; `reza-pahlevi:teamsplitterplp:dev/tournament-v2` | Current V2 development deployment; do not repurpose. |

No `staging` or `dev/staging` reference exists in the verified V2 project. The `hardy` table query returned names only; no records or row counts were read. Prior 2026-10-10 evidence found no copies of six known production room codes but does not prove current emptiness or ownership. Recommendation: create a fresh dedicated V2 staging deployment after owner/project identity and data lifecycle are confirmed.

Four source crons are enabled without a stage flag, including a daily invitation campaign. `APP_ORIGIN` falls back to the production domain; push/Hermes/Sheets integrations are environment-controlled. No stage environment values or remote cron configuration were inspected. Side-effect gating is required before contract sync.

### Clerk

The linked app is TEAMSPLITTER and the linked development instance is `ins_3E5G2PPQppEvieD9fVYw8PdVbEf`. The user reported the Clerk browser is signed in, but `clerk doctor --json` still reports an expired/invalid token and `clerk auth login --yes` is waiting for its OAuth callback. No staging issuer, allowed origin, callback URL, publishable key or test-user readiness was verified. A dedicated Clerk Development instance is recommended; production settings and users were untouched.

### Updated binding matrix and decision

| Binding | Expected | Verified actual | Status |
|---|---|---|---|
| Vercel project | `teamsplitterplp-staging` in `masjaaks-projects` | Proposal only; exact scope 403 | BLOCKED |
| Convex | Fresh dedicated V2 stage | `hardy` stale; `exciting` partial; `staging` ref absent | BLOCKED |
| Clerk / JWT issuer | Dedicated test instance and `convex` template | Existing linked dev instance only; CLI auth invalid | BLOCKED |
| Frontend Preview variables | Stage-only Convex URL/site URL and test Clerk keys, project-scoped | Not readable/set | NOT VERIFIED |
| Backend variables | Test Clerk issuer, stage `APP_ORIGIN`; no production integrations | Not readable/set | NOT VERIFIED |
| Deployment protection | Vercel Authentication for Preview; no prod domain/alias | Settings inaccessible | NOT VERIFIED |
| Rollback | Known prior Preview ID and compatible Convex snapshot/version | None known | NOT VERIFIED |

**Staging GO/NO-GO: NO-GO.** The Vercel reconnect has not been verified, Clerk CLI auth remains invalid, no Convex staging candidate is safe to reuse, and scheduled side effects are ungated. No staging deployment, contract sync, test user, production mutation, push or merge occurred.

## Source-only safety hardening report — 2026-10-15

This report records local guard implementation and tests. It is **not staging acceptance**: there is no verified staging URL, deployment ID, source deployment, backend sync, browser run, or infrastructure binding.

Local safety-hardening source commit: `1aa86f2` (`Harden staging runtime safety boundaries`), branch `codex/tournament-v2`.

### A. Infrastructure and environment binding matrix

| Service | Expected staging binding | Actual verified binding | Result |
|---|---|---|---|
| Vercel | Dedicated staging project, Preview environment, no production alias | Team-scoped access remains 403; no stage project or Preview configuration verified | BLOCKED |
| Convex | Fresh dedicated V2 staging deployment, separate from dev and production | `hardy-panther-832` incomplete; `exciting-goose-514` partial; no safe stage target identified | BLOCKED |
| Clerk / JWT | Dedicated or owner-approved non-production test instance, matching `convex` template/issuer | Linked development instance only; CLI auth invalid; stage issuer and callback origins unverified | BLOCKED |
| APP origin | Exact HTTPS staging origin, matching expected origin, no production alias | No stage domain or callback allowlist verified | NOT VERIFIED |
| External integrations | Disabled or explicit provider test sinks; no production credentials | Remote values were not read or changed | NOT VERIFIED |
| Rollback | Previous stage frontend/backend IDs and recovery path | No stage deployment exists | NOT VERIFIED |

### B. Source safety implementation

- All four crons are registered only for verified production and explicit production cron mode. Each handler independently guards execution: match reminders, expired-notification purge, registration auto-close, and daily noon invitation campaign.
- Community invitation queue, generation, resume, processing and stale retries are blocked in staging/unknown. Web Push, member-wide notifications, Google Sheets export, and Hermes outbox/claim operations are gated at server boundaries, including direct handler invocation.
- The source audit found no direct email/SMS, payment, or webhook transport under `convex/`. No external send was made. The source contract requires staging to omit VAPID, Sheets, Hermes and other provider secrets; remote values were not inspected.
- `APP_ORIGIN` has no production fallback; hosted staging requires an exact matching HTTPS origin, rejects known production aliases, and continues to accept only normalized internal announcement routes. Verified development allows HTTP only on loopback. Clerk hosted issuer configuration fails clearly when missing or mismatched.
- Vercel Preview builds require the explicit staging marker, paired non-production Convex URLs, Clerk test publishable key and matching expected issuer. The Production build remains bound to the existing production Convex URLs and explicit production marker for a future release.

### C. Local QA evidence

- New focused safety tests: **27 passed** across runtime contract, cron registration/handlers, invitation retries, push dispatch scheduling/transport, Hermes leasing, Sheets export, APP origin, Vercel Preview binding, and production compatibility.
- Full suite: **4,286 tests passed across 397 files** with `npm test -- --maxWorkers=1`. Two high-volume fixtures needed test-specific 15-second limits after exceeding the 5-second default; assertions were unchanged.
- `npm run typecheck` and `tsc --noEmit -p convex/tsconfig.json`: **PASS**. `npm run build`: **PASS WITH WARNINGS** (one existing >500 kB client chunk and unused imports reported by third-party SSR modules).
- `npm run check:env-safety`, `npm run check:routes`, and `git diff --check`: **PASS**. `npm run check:route-smoke`: **49/49** routes hydrated, no runtime errors, no unexpected external browser requests, and no known production endpoint or Clerk key in its isolated build.
- New-file ESLint and changed-source non-format rules: **PASS**. The Prettier-enforced changed-file lint reports formatting diagnostics in touched legacy modules; this known debt was not mass-formatted or silently suppressed. A bounded credential-pattern scan of changed source/docs returned no matching files; values were not printed.
- Staging functional E2E, authenticated admin/member flows, 32-team generation, bracket formats, Grand Final Reset, real-time scheduling and staging visual QA: **NOT RUN** because no stage URL/backend/auth binding is verified.

### D. Safety, cleanup and rollback

No production service, production data, production credentials, Vercel deployment, Convex deployment, Clerk production settings, or external provider was touched. Convex-test data was in-memory; no staging fixture or temporary staging access was created. There is no staging deployment to roll back. For future stage work, record the previous Preview ID, Convex contract/version and independent recovery path before schema sync; do not assume frontend rollback can reverse a backend schema change.

### E. Historical compatibility and release decision

Season 2 legacy Double Elimination bracket and champion `Kredit Immortal` remain historically verified from prior bounded evidence. Season 1 ownership, 1vs1/Friendly mapping and canonical per-match details remain partial; legacy readers remain preserved and no production history was copied.

**SOURCE SAFETY: PASS LOCALLY.**

**INFRASTRUCTURE VERIFIED: NO.**

**STAGING DEPLOYED: NO.**

**STAGING ACCEPTANCE: NO-GO.**
**PRODUCTION READINESS: NO-GO.**

Exact next step: restore Vercel team-scope read access, have the Convex owner verify/provision an isolated dedicated stage and its data/recovery lifecycle, and verify a test-only Clerk issuer/origin. Then rebuild the binding matrix and obtain separate staging sync/deployment approval. Production configuration and release remain prohibited by this task.
