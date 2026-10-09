# Admin baseline

Audit source: `/Users/masjak/Developer/teamsplitterplp-hermes-release`, branch
`production/plp-canonical`, HEAD `76aa9b98661414f3132c9f0796b136505a68f710`.
The initial worktree was clean, including untracked files. No upstream is configured.
Remote canonical HEAD was `b20faf12d4fa1787d864b6fec868c3bb4222f4ce`; remote default
HEAD was `f32fab00875a6c858cf9233e47cf192a111d303e`. Do not replace local history.

Production provenance was read from Vercel: project `prj_q1DQnttZX1oNNRWi8UQlmuhRAZjZ`,
team `team_E99dpe08xO9ya2nG299DLdit`, deployment
`dpl_FPLKtQpZV3TYdXijYjuB8arTq6Wk`, alias `pakloginpak.web.id`, READY,
Git SHA identical to baseline. This deployment ID is historical evidence, not a release rule.
Production Convex target is `mellow-ermine-742`; production build explicitly uses its
cloud/site URLs. `.env.local` contains only a Vercel OIDC token, not a Convex target.
No production schema or data mutation has been performed by the coordinator.

## Acceptance contract

Architecture checkpoints preserve rendered DOM/classes, URLs, public Convex names,
schema, permissions, defaults, member behavior, and Hermes semantics. Domain movement
and behavior/security corrections have separate diffs and commits. Every checkpoint
uses observe → classify → plan → change → test → compare → commit.

Success requires thin admin route shells, coherent feature owners, executable route,
capability, API, size and import contracts, and unchanged existing green systems.
Tournament behavior work starts after structural gates pass. Cancellation overrides
assignment; individual mode cannot expose party or team identity; assignments project
reactively from tournament participants without profile synchronization writes.

## Baseline checks

| Gate | Initial result |
| --- | --- |
| Entire Vitest suite (default + Convex integration) | PASS: 310 files, 3,525 tests |
| Typecheck | PASS |
| Existing Convex source/generated contract | PASS: 36 critical references, 18 Landing Assets references; 70 anyApi usages remain |
| Stable routes | PASS: 29 routes |
| Profile responsive CSS fixture | PASS: 360/390/430/1280/1440px |
| Production build | PASS after allowing local prerender server |
| Public artifact | PASS: 138 files |
| Public visual | PASS with viewport-image readiness: desktop 0.045%, mobile 0.000%; unchanged PNG baselines; all six widths pass |
| Hermes isolation | Build/artifact passed; original networkidle visual step timed out |
| Browser route smoke | 25 public/admin entry points hydrated; auth callback/app launch routes are blocked locally because the production Clerk key rejects localhost origins |
| Release guard | Initial identity/clean status captured; rerun after audit commit |
| Authenticated admin/member browser flows | Not covered by existing release suite; separate proof required |

Sandbox attempts could not bind the prerender server or launch Chrome. These are
execution-environment failures, not application regressions; repeat with approved
permissions before concluding build or visual status. Public PNG baselines are unchanged.

## Observed current feature status

Community showcase upload is ACTIVE_BROKEN by the user's production report. Local
component and storage persistence coverage is green; that does not establish production
success. Required proof: file → signed storage upload → mutation → persisted settings →
admin readback → refresh → image render. Existing redacted diagnostics remain until
the real failing boundary is proven.

Other sections are reachable; authenticated production health is UNKNOWN until exercised.
The baseline release smoke starts an anonymous Chrome profile and may pass at login gates.
The Profile visual script uses a CSS fixture, not the authenticated profile page.

## Proven issues; keep separate from structural changes

- Dashboard nav's missing `dashboard` capability and route/backend mismatch were resolved
  in the route/analytics capability checkpoint below. Regular admins need the explicit grant;
  Superadmin bypass is preserved.
- Backend already reexports the frontend capability registry; reuse it.
- Shared AdminShell direct-route gates now follow canonical nav capabilities. Many backend
  endpoints in other sections still use authentication without section guards.
- Canonical route implementations live in reachable legacy route files.
- Individual tournament party leakage and legacy team-label projection were fixed in the
  2026-10-08 participant-mode checkpoint; earlier route and backend observations are
  retained in the checkpoint history below.
- Generated tournament roles are discarded; legacy player assignedRole is room scoped.
- Canonical generated-team ownership does not lock member edit/leave mutations.
- Duplicate canonical entrant identities can reach generation; fallback rank scoring
  differs from saved selections; preferred teammate intent is not consumed by generation.
- Party preference currently prevents invited teammates from independently joining.
- Invalid registration can still project an old assigned team; missing roster members
  are synthesized as eligible by readiness.
- Profile does not consume tournament participation. Existing room query picks one
  tournament, so a profile projection must enumerate multiple tournaments.
- Room registration events currently leave tournament status unchanged. Preserve this
  compatibility boundary during structural work; draft public tournaments are hidden.

CommunityForm currently auto-creates an inactive Season 3 record on a superadmin visit
when absent. This existing side effect must not be mistaken for a read-only route.

## Execution findings

Local configuration lacked Clerk browser settings. Browser-public Clerk/Convex configuration was recovered from the deployed canonical artifact into ignored .env.production.local; sensitive Vercel environment placeholders were not used. The production Clerk key is restricted to `pakloginpak.web.id`; local smoke auth routes receive Clerk HTTP 400 on localhost. All other 25 tested public/admin routes hydrated without runtime errors. This prevents local authenticated auth-route proof; it does not establish a source regression. Original visual networkidle timed out despite hydrated DOM and loaded fonts, with many offscreen images pending. The harness now waits for visible images; its regression check is green and pixel comparison passes without replacing baselines. Concurrent heavyweight validation caused timeout-only failures; run heavyweight gates serially with bounded workers on this machine. These execution findings do not change product behavior.

Serialized audit validation: 311 files / 3,526 tests PASS (baseline plus visible-image readiness regression). The initial 310-file baseline remains the comparison point.

## Admin shell checkpoint

`src/components/admin/AdminNav.tsx` was reduced from 1,038 lines to a one-line compatibility facade. Its existing shell, header, sidebar, search, and notification responsibilities now live in five feature modules; the largest is 249 lines. The old public `AdminShell` and `AdminNav` imports still resolve.

| Gate after shell extraction | Result |
| --- | --- |
| Full suite | PASS: 312 files, 3,529 tests |
| Typecheck + Convex contract | PASS: 36 critical references; all 18 Landing Assets references covered |
| Production build | PASS; target Convex remains `mellow-ermine-742` |
| Public artifact | PASS: 138 files |
| Stable routes | PASS: 29 routes |
| Public visual | PASS unchanged baselines: desktop 0.045%, mobile 0.000%, six viewport widths |
| Profile responsive visual | PASS: 360/390/430/1280/1440px; avatar center delta ≤1px, no overflow |
| Route smoke | 32 routes hydrated; four auth callback/app launch cases fail because the production Clerk key rejects localhost origins |
| Community upload | Still ACTIVE_BROKEN pending production upload/save/refresh/readback proof |

## Analytics checkpoint

The former 376-line `/admin/distribution` route owned the Community Analytics UI, while `/admin/analytics` duplicated the same login and shell logic. Both route shells now delegate to `AnalyticsAdminPage`; `CommunityAnalytics` owns the data workflow and rendering. Route modules are 11 and 13 lines, and feature modules are 25 and 343 lines.

Validation after the extraction: **312 files / 3,531 tests PASS**, typecheck and Convex contracts PASS, production build PASS, and public artifact PASS (143 files). All 32 route-smoke successes remain; auth callback/app launch continue to report the documented local Clerk origin restriction.

## Analytics source audit — 2026-10-07

Dependency map and query cardinality are recorded in `admin-analytics.md`. The existing
frontend is already within the file-size targets, so this checkpoint made no source or
behavior changes. The admin snapshot queries and mutations enforce `analytics`; public
map projections remain public. Census reads all signed users and profiles plus at most
5,000 imported member rows. Snapshot history queries collect and sort retained history.
The publish handler comment contradicts its live-fingerprint rejection; the existing
lifecycle test confirms stale drafts are rejected.

Validation: full suite **341 files / 3,897 tests PASS** (`--maxWorkers=2`), typecheck and
180 frontend Convex API references PASS, production build PASS. Route smoke hydrated the
covered public/admin routes; four Clerk auth-callback/app-launch cases still fail because
the production key rejects localhost origins. No schema, backend, public/member behavior,
production data, or deployment changed. Production Analytics status remains `UNKNOWN`.

## Community Settings upload-state regression — 2026-10-07

Source audit confirmed the production upload report remains unproven. It also found a
separate stale-reference defect: Champion Showcase metadata Save could resend a retained
desktop/mobile storage ID after a different canonical image URL was reactively read.
Backend replacement deletes the old storage object, so this could restore a dead ID and
remove the newer image. Two new regressions failed before the fix, one per image target;
both now pass. Pending IDs are still included when no canonical image readback has
changed, preserving the existing save-before-readback behavior.

Full suite: **341 files / 3,899 tests PASS** (`--maxWorkers=2`); typecheck/API contracts
and production build PASS (180 frontend references, 18 Landing Assets references).
Route smoke hydrated covered public/admin routes, with the same four Clerk
auth-callback/app-launch localhost-origin failures. No schema, public/member behavior,
production data, or deployment changed. Community upload remains `ACTIVE_BROKEN` until
authenticated production upload → persistence → admin readback → refresh → render passes.

## Route and Analytics capability checkpoint

`ADMIN_NAV_GROUPS` now drives direct-route capability checks through the shared shell, including
legacy aliases and nested tournament/bracket paths. Dashboard's three data queries and the six
admin-only Analytics snapshot operations require the matching backend capability. Public
distribution-map queries remain public. Integration checks cover denial for an active regular
admin without the grants. Validation: **312 files / 3,544 tests PASS**, typecheck and all 180
frontend `anyApi` references resolve, production build PASS for `mellow-ermine-742`, 29 stable
routes present, public artifact PASS (143 files), public visual PASS (desktop 0.045%, mobile
0.000%, six widths), Profile responsive PASS (360/390/430/1280/1440), and Hermes isolation PASS.
Route smoke reports runtime-clean public/admin routes; four auth-callback/app-launch cases remain
blocked by the production Clerk key's localhost-origin restriction. Release guard runs after the
checkpoint commit.

## Community Settings checkpoint

The `/admin/community-settings` and legacy `/admin/community` shells now share
`CommunitySettingsPage`. The route unlock hook is shared with Hermes Ops;
Community form orchestration, normalization/diagnostics, base settings fields,
and each slide editor have focused owners. `CommunityForm.tsx` is the largest
Community module at 665 lines. Upload diagnostics and persistence behavior were
preserved. Validation: 312 files / 3,545 tests PASS, including Community and
architecture checks; typecheck plus all 180 frontend `anyApi` references PASS;
production build PASS for `mellow-ermine-742`; 29 stable routes and the 148-file
public artifact contract PASS. The Community route hydrated without browser
runtime errors. Route smoke still exits on four auth callback/app launch cases
because the production Clerk key rejects localhost origins.

Community image upload remains `ACTIVE_BROKEN`: this extraction does not prove
the production file → storage → mutation → persistence → readback → refresh
flow. The authenticated browser session was unavailable, so no production
upload was attempted or claimed.

## Landing Assets checkpoint

`LandingContentAdminSection.tsx` was reduced from 1,586 to 606 lines by extracting
asset grouping/upload parsing, image fields, static asset editing, upcoming slide
editing/collection, and the asset panel. The largest extracted editor is 342 lines.
The route's shared shell/error boundary now lives in `LandingContentRoutePanel`;
Landing Assets and Review Approval route shells are 25 lines each. Review Approval's
import moved with this shared dependency; its moderation behavior is still owned
by the existing coordinator until its own checkpoint.

Focused baseline: 57 tests PASS. After extraction: 66 focused tests PASS, including
architecture bounds and upload response validation. Typecheck and Convex contracts
PASS: all 180 frontend `anyApi` references and all 18 Landing Assets generated API
references resolve.
Full checkpoint validation: **312 files / 3,548 tests PASS**, production build
PASS for `mellow-ermine-742`, 29 stable routes PASS, public artifact PASS (166
files), and unchanged public visual baselines PASS (desktop 0.045%, mobile
0.000%, six viewport widths). Browser smoke retains the four documented
localhost Clerk origin failures on auth callback/app launch; no new source
failure was reported. Independent AST comparison confirms all moved editors,
helpers and shared route composition match their former implementations;
frontend API references match the previous multiset. The cast/API contract
scan covers every extracted module that belonged to the former coordinator.

## Landing Assets capability checkpoint

Two older endpoints, `listUpcomingEventAdmin` and `createUpcomingEventSlide`,
accepted a general active admin session. Failing integration tests proved a
regular admin with only `review_approval` could read the collection and create a
draft. Both now use the existing `landing_assets` capability guard. The shared
route gate and all 14 private backend endpoints use the same capability.
Regression checks preserve authorized regular-admin and Superadmin draft
creation/readback, actor labels, and exclusion of inactive drafts from public
results. Focused capability, architecture, CRUD and admin/public integration
checks pass 28/28.
Full suite PASS: 313 files / 3,553 tests. Typecheck and Convex contracts PASS;
production build PASS for `mellow-ermine-742`. Frontend asset hashes match the
preceding structural build, preserving its browser route/public visual evidence
for this backend-only correction. Production Convex has not been deployed as
part of this checkpoint.

## Announcements frontend checkpoint

The 738-line route is now a 36-line auth/composition shell. The composer and
audience/history subscriptions remain together in `AnnouncementsPanel` (422
lines), keyed lazy delivery rows in `AnnouncementHistoryItem` (210 lines), and
contracts in `types.ts` (67 lines). This preserves mounted state, separate
test/broadcast idempotency refs, upload storage ID handling, stale request
cancellation and local detail retries. Independent AST/body comparison confirms
unchanged handlers and JSX; the frontend Convex reference multiset is unchanged.

Pre-change baseline: 71 focused tests PASS. After extraction: 81 focused tests
PASS, including the new route-size/domain-boundary gate. Full suite: **313 files
/ 3,554 tests PASS**. Typecheck and all 180 frontend `anyApi` plus 18 Landing
generated API references PASS; production build for `mellow-ermine-742` PASS;
29 stable routes and public artifact contract (166 files) PASS. Browser route
smoke reports clean public/admin hydration, with the same four localhost Clerk
auth callback/app launch failures; it exits 1 and is not a full release pass.
Public visual regression PASS with unchanged baselines: desktop 0.045%, mobile
0.000% and six widths (360/390/430/768/1280/1440). The smoke is anonymous and
cannot prove authenticated composer/upload behavior.

General admin guards on private Announcements read/upload/history/delete
endpoints remain recorded for a separate capability correction. Broadcast and
self-test already enforce `announcements` via canonical internal notification
creation. No production deployment or data mutation occurred.

## Announcements backend structural checkpoint

`convex/push.ts` was reduced from 1,058 to 678 lines. Its 26 registered public
and internal paths, validators and auth remain at the original module. Focused
plain modules own subscription/config rules (76 lines), audience calculation
(89 lines), and public/history/delivery projections (248 lines). Existing pure
helper imports from `push.ts` retain compatibility through reexports. There is
no schema, index, data migration, capability or notification behavior change.

The architecture guard first failed on the old 1,059-line facade, then passed
with all helper modules bounded, free of query/mutation/action registrations
and unable to import their facade. Independent AST comparison verifies all
registration names and validators, 24 unchanged entrypoints, both extracted
query bodies and all moved helper bodies. Focused suite: **16 files / 126 tests
PASS**, including subscription identity, delivery recovery, public room links,
admin/public persistence and notification producer contracts.

Read access paths are preserved: announcement history is bounded to 50 via
`pushAnnouncements.by_sentAt`, notifications use `by_sourceType_sourceReference`,
and canonical deliveries use `by_announcement` with bounded legacy recovery
through `by_notification`. Existing profile/subscription census scans and public
room existence scan remain explicit compatibility debt; no speculative indexes
were added.

Authenticated browser recovery: the existing task space and Community tab could
be listed, but page inspection still timed out at `Target.getTargets`. No
production upload/save was attempted; Community remains `ACTIVE_BROKEN`.

Full backend checkpoint validation: **313 files / 3,555 tests PASS**; root
typecheck, dedicated Convex TypeScript check and frontend API contract PASS;
production build for `mellow-ermine-742` PASS. Its stylesheet, root bundle and
Announcements bundle hashes match the preceding frontend checkpoint, preserving
that unchanged public visual baseline. The public artifact gate was first
invoked before prerendering completed and correctly rejected the incomplete
build; after build completion it passes all 166 files. Stable routes pass 29/29.
Browser smoke was rerun after the backend build: public/admin routes report
clean hydration; the four existing localhost Clerk auth callback/app launch
failures remain and the command exits 1. No new source runtime failure is
reported. Full release readiness and authenticated behavior remain unproven.

## Announcements capability checkpoint

Six red integration cases proved a valid regular admin with only
`review_approval` could read audience/history/image URLs/delivery details,
generate an upload URL and delete announcement history. Each private feature
endpoint now checks `announcements` before data/storage operations. This aligns
with navigation/shared shell and the existing internal notification creation
guards used by broadcast/self-test. Shared operational subscription/debug APIs
and the legacy internal token validator retain their distinct general-admin
policy; they have no current frontend caller and were not blindly repurposed.

Eight new integration cases cover all six unauthorized denials, retained
history, and authorized regular/Superadmin storage URL resolution, persisted
history readback, public image projection and idempotent deletion. The test
emulator omits MIME metadata in `storage.store`; the fixture supplies browser
upload metadata without altering application validation. The test creates no
production data and does not establish a real browser upload. Existing byte
validation/push delivery tests remain authoritative. The architecture check
requires all six endpoints to use the same capability. Focused guard, identity,
notification, delivery and admin/public suite: **8 files / 81 tests PASS**.
Full capability checkpoint suite PASS: **314 files / 3,564 tests**. Independent
review confirms all six canonical frontend callers are covered, existing
broadcast/self-test internal guards remain intact, and no schema, private
payload or unauthorized data side effect was introduced.
The critical browser catalog omitted `/admin/announcements`. A red harness
test proved the omission; the route is now included. Full suite rerun after
this gate addition PASS: **314 files / 3,565 tests**. Typecheck/Convex contract
and production build PASS; public artifact 166 files and stable routes 29/29
PASS. Frontend build hashes remain unchanged from the structural checkpoint,
so its public visual evidence remains applicable.
Post-fix browser smoke explicitly reports `/admin/announcements` rendered,
hydrated and runtime-clean, alongside the other covered public/admin routes.
The same four localhost Clerk auth callback/app launch failures remain; smoke
exits 1. This is anonymous route-boundary evidence, not authenticated broadcast
or upload proof, and no full production release pass is claimed.

## Review Approval structural checkpoint

Pre-change targeted baseline: **8 files / 109 tests PASS**. The 606-line shared
Landing coordinator is now 112 lines. Review Approval owns a 232-line workflow
hook, 249-line presentation panel and 53-line types module. The hook remains
unconditionally mounted in the same parent so view changes preserve overrides,
filters and action state. An enabled boolean mirrors the original two-value
view query/diagnostic condition; no Landing query runs for the review view.
The composition owner may import only the two explicit public review entries;
review internals do not import Landing code. The existing routes, shared shell
and error boundary retain ownership and URLs.

Architecture gate failed before extraction and now passes. Source-reading
moderation acknowledgment/identity tests follow the hook without dropping
assertions, and the Convex contract scan includes all extracted owners. AST
comparison confirms eight moved handler/helper bodies exactly; review markup
changes only in line indentation; frontend API reference multiset is unchanged.
Focused checks PASS **110 tests**; full suite PASS **314 files / 3,566 tests**.

The architecture-only extraction preserves known override/blocked-action/
pending-target mismatches and general-admin guards for separate behavior
checkpoints. The shared notification shell's pending-count caller must be
covered when the review capability is enforced. No schema/API/backend/public
review behavior change or production operation occurred.
Structural Review validation: typecheck and frontend/Convex API contract PASS
(all 180 `anyApi` references and 18 Landing generated references); production
build for `mellow-ermine-742` PASS; public artifact 166 files and stable routes
29/29 PASS. Public visual regression PASS with unchanged baseline images:
desktop 0.045%, mobile 0.000%, six widths 360/390/430/768/1280/1440.
Independent specialist review confirms mounted state, query activation,
acknowledgments, initialization, dispatch behavior and source-harness coverage.
Review/Landing route smoke explicitly reports runtime-clean hydration, as do
the other covered public/admin routes. The same four Clerk localhost-origin
auth callback/app launch cases fail and the smoke exits 1; this remains an
anonymous route-boundary check, not authenticated moderation/release proof.

## Review Approval capability checkpoint

Six red endpoint integration cases proved an unrelated `landing_assets` admin
could read counts/rows, approve, hide, edit roles and block reviewer records.
A seventh red case proved the shared shell subscribed to review counts for an
Analytics-only admin. All six private APIs now require `review_approval`. The
shared shell uses the same existing frontend resolver before subscribing;
public `listApproved` and authenticated member `submit` remain unchanged.
The guard return retains the original admin session for moderation actor labels.

Eight integration cases verify denied access/no mutation and authorized regular
Admin/Superadmin readback, approval → public projection, hiding → public removal,
role persistence, rejection and blocking all reviews for server-derived reviewer
identity. Seven shell cases cover grant, Superadmin, unrelated grant, disabled,
pending, missing and loading access. An architecture gate verifies all six
private APIs match navigation. Focused suite: **9 files / 137 tests PASS**.
No review transition/business rule, schema, API path or production state changes.
Full capability validation: **316 files / 3,582 tests PASS**. Typecheck and
all frontend/Convex contracts PASS. Independent caller review found no omitted
application/script/cron/runtime pending-count consumer. Actor/profile mirror
implementation remains source-preserved; new integration fixtures verify review
persistence/public projection and do not claim profile-mirror coverage.
Production build for `mellow-ermine-742`, public artifact (166 files), stable
routes (29/29), and unchanged public visuals PASS: desktop 0.045%, mobile
0.000%, widths 360/390/430/768/1280/1440. Review Approval and all covered admin
routes hydrate runtime-clean. Browser smoke still exits 1 for the same four
Clerk localhost-origin auth callback/app launch cases. No authenticated
moderation, production upload or deployment proof is inferred from this smoke.

## Review Approval canonical state checkpoint

Five red mounted-workflow/UI regressions proved permanent local status overrides
masked Hide, external rejection/blocking, and later canonical row changes, and
offered Approve on blocked rows. Counts and filters now use the reactive query
directly; the unnecessary override state/helper/type is removed. The installed
Convex client's successful mutation promise waits for its committed query
timestamp (`request_manager.ts`), so no second synchronization mechanism is needed.
Mutation acknowledgment validation, error handling and feedback remain intact.
Blocked Approve now matches the existing backend rejection; other actions and
all backend review transitions are unchanged.

Nine regressions cover query-before-ack timing, Hide/Show, external rejection/
block, subsequent canonical snapshots, invalid acknowledgment and four action
states. The subsequent snapshot fixture checks frontend projection only; it
does not establish a backend unblock-to-pending transition. Authorized integration
tests also verify approval of a blocked reviewer is rejected with unchanged
readback. Focused suite: **6 files / 67 tests PASS**. The former source assertion
requiring `applyReviewStatusOverride` was replaced because it enforced the proven
defect; review-ID and acknowledgment assertions remain. No schema/API/production
changes. Pending-target semantics, unknown payload actions and patch-then-throw
branches remain separate audit findings; no unproven business rule was introduced.
Full validation: **317 files / 3,591 tests PASS**; typecheck and all Convex
contracts PASS; production build (`mellow-ermine-742`), public artifact (166
files) and stable routes (29/29) PASS. Public visuals retain desktop 0.045%,
mobile 0.000% and six passing widths with unchanged baselines. Independent
review found no blockers. All covered admin/public route boundaries hydrate
cleanly; smoke exits 1 for the same four localhost Clerk callback/app-launch
cases. This does not claim authenticated production moderation or a release pass.

## Database Member structural checkpoint

Pre-change targeted baseline: **12 files / 175 tests PASS**. The mounted importer
state test also passes before extraction. Architecture and smoke-catalog gates
fail first for the 2,132-line route and missing Database Member smoke destination.
The route is now a 41-line token/focus/auth/composition shell. Twelve focused
domain modules own importer controls, table, drawers, claims, history, duplicates,
audit, presentation, error containment, file adapters and DTOs. Largest owner:
`DatabaseMemberPanel.tsx`, **392 lines** after wrapping import declarations.

AST comparison proves **55 top-level declarations** identical except export
modifiers, including **36 function bodies**. All **21 API references / 16 unique
functions** remain unchanged. Importer state stays in the persistent panel;
conditional tab mounts, nested boundaries, keyed duplicate selection, drawer
initialization, confirmations, busy scopes, chunk size, final counts, CSV escaping,
classes/DOM and query sources are preserved. No backend/schema/API/permission/
production changes. Three source readers now use explicit canonical owners;
route existence, API, privacy and query-argument assertions remain intact.
Focused suite: **13 files / 178 tests PASS**. The new state regression confirms
parsed file/mapping/preview survive tab switches before and after movement.

Dependency packet corrects table names to memberImports/memberDatabaseAuditLogs.
Public/member directory, distribution, census, Profile/Complete Profile and backup
consumers retain their own entrypoints. Shared import/export/select helpers remain
at their existing library paths. Mixed private capability guards, feed caps, claimed
fallback labels and client duplicate grouping/order remain evidence-backed debt.
The four private endpoints without in-repo callers are retained compatibility
contracts. External runtime callers and authenticated production behavior are
UNKNOWN. Durable state/ownership rules live in `admin-member-database.md`.
Full suite: **318 files / 3,594 tests PASS**; typecheck and contracts PASS
(180 frontend anyApi references, 18 Landing generated references); production
build (`mellow-ermine-742`), public artifact (166 files), stable routes (29/29)
and diff whitespace check PASS. Independent read-only AST/import/state review
found no blockers.

Browser recovery on 2026-10-06 after tool-runtime restart: the existing space 2
and Community Settings tab p3 list successfully. Snapshot fails at Page.getFrameTree;
screenshot fails at Runtime.evaluate. Neither operation uploads or saves anything.
No new space, tab closure, production mutation or deployment was performed.
Community remains ACTIVE_BROKEN; a fresh active Community tab in the same space
was requested from the user while independent code work continues.
The user confirmed login again. The same p3 page still times out at
Page.getFrameTree; browser-level diagnostic Browser.getVersion is rejected as
unsupported by the bridge. This does not establish a credential or product
defect. Browser proof is blocked at the tool/page transport; stop repeating
login/snapshot attempts without a changed capability. No production write occurred.
Database Member public visual regression PASS with unchanged images: desktop
0.045%, mobile 0.000%, widths 360/390/430/768/1280/1440.
Database Member browser route boundary now explicitly renders/hydrates runtime-clean,
as do all other covered public/admin destinations. Smoke exits 1 for the same
four Clerk localhost callback/app-launch cases; authenticated feature/release
proof is not inferred. Source-reader assertions and baseline images were not weakened.

## Database Member permission checkpoint — 2026-10-06

Baseline HEAD: 9d3257dc3154a5cadc3856726539703ef15609b6.
After correcting the required participationStatus in the isolated profile fixture,
27 integration cases produced exactly **13 expected failures / 14 passes**: all
9 memberDatabase and 4 private memberLink generic guards allowed an unrelated active
member_review admin. The 8 existing memberDatabaseAdmin capability gates, invalid
session cases and authorized admin/superadmin import/claim workflows passed.
The architecture parity case also failed before implementation.

Changed those 13 guards to the existing member_database resolver; preserved session
labels via destructuring, all validators/API paths/queries/schema/member identity
checks and business rules. Corrected stale security comments to match observed
server identity and exact-match logic. No production writes or deployment.

Focused baseline/regression: **12 files / 152 tests PASS**. Full suite:
**319 files / 3,622 tests PASS**. Root typecheck and Convex reference contract PASS:
180 frontend anyApi references and 18 Landing generated references.

Upload URL generation in convex-test proves permission only. It does not prove
file bytes, storage persistence or the still-pending authenticated production
Community Settings upload → save → refresh/readback flow.

Production-target build, public artifact (166 files) and stable routes (29) PASS.
Browser smoke: Database Member, Member Verification and every covered public/admin
route boundary PASS except the same four existing localhost Clerk production-domain
errors (/auth-callback and oauth=failed; /app-launch and source=pwa). Smoke exits 1;
this is not a green full release:check or authenticated feature proof.

Public visual regression PASS without baseline updates: desktop 0.045%, mobile
0.000%; layout checks PASS at 360/390/430/768/1280/1440 px. Diff review confirms
only the proven capability fix, regression/architecture tests and focused docs.

## Member Verification frontend checkpoint — 2026-10-06

Baseline HEAD: 37c2f020cb255c918361ff25d09cebf976d160fe. Existing domain suite
plus real invitation-tool mounted state regression: **8 files / 59 tests PASS**
before extraction. New architecture budget fails first on the 1,316-line page.

Split by responsibility: page 241; row lifecycle 269; moderation actions 219;
profile/update cards 379; loading/error/stat presentation 115; rollout diagnostics
111; state model 441; compatible types 147; invitation orchestration 403;
recipient presenter 165; composers 292; campaigns 119; invitation DTOs 108.
The 122-line route and 396-line JoinClaimsPanel are unchanged.

Coordinator owns all writes. Read-only specialist mapped queries/mutations/auth/
tables/member/Hermes consumers and state lifetimes. Manual inspection corrected
extraction boundaries before rerunning the harness. TypeScript parse check is clean;
AST comparison confirms **85 identical function bodies/type expressions** and the
**24 API occurrence multiset unchanged**. Original query order and conditional
mounting persist; no permission/schema/backend/business changes. Three source-reader
tests now read their exact extracted owners; no assertions removed.

After extraction: **9 files / 76 focused tests PASS**. Root typecheck and generated
Convex reference contract PASS (180 frontend anyApi and 18 Landing generated refs).
React skill review: components defined at module scope, direct imports, unconditional
hooks, existing async ordering/session boundaries and DOM/ARIA preserved. Existing
query limits/diagnostics scans and mixed guards remain evidence-backed separate debt.

All **110 original state/query/effect statements** remain AST-identical across
the extracted owners. Full suite: **320 files / 3,624 tests PASS**. Production-target
build PASS, including unchanged public CSS artifact hash; public artifact (166 files)
and stable routes (29) PASS. Pre-existing build warnings remain unchanged.

Public visual regression PASS without baseline updates: desktop 0.045%, mobile
0.000%, widths 360/390/430/768/1280/1440 PASS. Browser route smoke explicitly
passes Member Verification and all covered admin/public boundaries except the
same four pre-existing localhost Clerk domain errors; exits 1. Anonymous boundaries
are not authenticated workflow proof. Diff/owner/API/AST review PASS; no CSS, schema,
backend, production default, permissions or data changes.

## Profile shared backend foundation — 2026-10-06

Baseline HEAD: 6508f5f127d275e599c7322e8baf1b9ee72c4cc7. Read-only specialist
mapped all 21 registrations (9 queries, 12 mutations), 13 exported helpers, 3 DTOs
and 4 enum reexports, runtime consumers and source-reader guards. Pre-change focused
baseline **11 files / 151 tests PASS**. Architecture boundaries failed first for
missing plain owners and for remaining facade imports.

Extracted original model/policy/search/member workflow/action helpers without changing
their bodies. Largest plain owner **275 lines**; others 97/84/85/144. profiles.ts
2,685 → **2,065 lines**; this foundation is a partial decomposition, not completion.
All **87 original declarations including registrations/validators/handlers remain
AST-identical**, ignoring only export modifiers/comments. Helper reexports retain
compatibility. Hermes Onboarding/campaigns/claims change only helper import sources.
Runtime relative-import traversal from all four roots finds **zero cycles**. New
architecture checks cover size, no registration/facade imports and ConvexError.

After extraction: **14 files / 196 targeted tests PASS**; full suite
**320 files / 3,625 tests PASS**. Root typecheck/API contract PASS (180 frontend
anyApi and 18 Landing generated references). Schema/API/permissions, generic status
versus action versus bulk policies, notification/audit ordering and all production
defaults remain unchanged. No deploy, schema migration or production writes.

Convex strict typecheck PASS. Hermes isolation harness PASS: temporary isolated
Hermes fixture is restored; production-target build, public artifact (166 files),
unchanged desktop/mobile visual baselines (0.045%/0.000%) and all six layout widths
PASS. Stable routes (29) PASS. Existing build warnings remain unchanged.

The captured profile API contract now checks all 21 registration names, kinds and
argument validators, the referenced review-status validator and all 41 exports.
Focused contract/architecture gates: **2 files / 21 tests PASS**. Final full suite:
**321 files / 3,628 tests PASS**. Route smoke passes covered Member Verification,
Profile and admin/public boundaries except the same four pre-existing localhost
Clerk domain errors; exit 1. No authenticated workflow claim follows from that gate.
After the user's renewed login, the existing production browser still lists
Community Settings but page inspection times out at Target.getTargets. No upload
or save was attempted; Community upload remains ACTIVE_BROKEN pending real proof.

## Profile facade decomposition — 2026-10-06

Baseline HEAD: 62c3e979f1c78a5c9022599a4ac0ffe8b31766b8. Before movement,
**14 files / 161 behavior/API tests PASS**; the expanded architecture size/owner gate
fails first at the 2,065-line facade. Extracted coherent projection, query, update
review, onboarding, editing and map/export owners. Facade **2,065 → 390 lines**
(original baseline 2,685); largest resulting owner **470 lines**. New owners
470/259/273/305/221/88; expanded action owner 281. All 21 registrations, literal
validators and trust boundaries remain at their original api.profiles paths.

AST comparison against the original 2,685-line source confirms **66 declarations
and all 196 original statements in 21 handlers unchanged** after recombining each
facade guard with its delegate. No runtime cycle across 30 reachable local modules.
No permission/schema/default/business changes. Existing unknown helper/API consumers
are retained. Query caps/index paths/legacy collect behavior and distinct admission
policies remain unchanged and documented in the focused profile contract.

After movement **16 files / 180 focused tests PASS**. Three additional request
compatibility tests pass against both the saved pre-extraction facade and the new
facade: replacement keeps request identity and single notification, unchanged edits
do not write, and unchanged edits retain an already pending proposal. The temporary
baseline facade is restored in finally before any further gate. API/architecture
and added integration checks: **3 files / 24 tests PASS**. Convex strict typecheck
PASS. Initial full suite before those extra cases: **321 files / 3,628 tests PASS**.

Final full suite after the request compatibility cases: **322 files / 3,631 tests
PASS**. The three added tests passed on both implementations without changing
their expectations or the API fixture.

Diff review also observes an existing bulk-operation compatibility hazard: omitted
dryRun satisfies the write guard !args.dryRun, while the response labels it a dry run
via args.dryRun !== false. The current frontend passes explicit false, so its normal
action is consistent. No invocation or policy fix accompanies this structural
checkpoint; omitted-argument safety needs a separate regression and behavior fix.
Root typecheck caught one invalid duplicate type-only import modifier introduced
during extraction cleanup; corrected before commit, with no runtime body change.

Final root typecheck/generated API contract and Convex strict typecheck PASS.
Hermes isolation PASS with restored temporary route: production-target build,
public artifact (166 files), desktop 0.045%/mobile 0.000% visual regression and
360/390/430/768/1280/1440 layouts PASS. Stable routes (29) PASS. This smoke run
passes Profile, Member Verification and every other covered route except the two
auth-callback variants, which retain the known localhost Clerk production-domain
400 errors; exit 1. Both app-launch variants pass in this run (previous baselines
had the same Clerk error there). No visual baseline update, deploy or production
data/schema write. Staged diff check and compatibility/ownership review PASS.

## Legacy bulk verification dry-run safety — 2026-10-06

Baseline HEAD: ac7e0f0ee3954dbcf3a860757f0f7013394e88c5. Complete caller
search finds one production frontend action, which passes explicit dryRun:false
after the existing typed confirmation. New omitted/true/false transition cases
run against the actual public mutation. Omitted dryRun fails before the fix:
profile becomes verified and an audit row is inserted although the result labels
the operation a dry run. Explicit true/false cases already pass.

Separate behavior fix changes only the write predicate to args.dryRun === false.
Argument validators/API exports, eligibility, selection limits/order, permission,
timestamps/audit contents and confirmed UI flow remain unchanged. After the fix,
**7 files / 52 focused tests PASS**, including persisted readback, migration policy,
API/architecture and frontend lifecycle/reactive gates. No production invocation,
data migration, schema change or deploy.

Full suite after the one-line safety fix: **323 files / 3,634 tests PASS**.
Root typecheck/generated API contract, Convex strict typecheck and production-target
build PASS. Public artifact (166 files) and stable routes (29) PASS. Route smoke
passes every covered route except the four previously recorded Clerk localhost
domain errors (auth-callback and app-launch variants); exit 1. No new failure.
Public visual regression PASS without baseline updates: desktop 0.045%, mobile
0.000%, all six layout widths PASS. Diff review confirms one production predicate
change and no structural movement; API contract unchanged. No production actions.

## Invitation backend decomposition — 2026-10-06

Baseline HEAD: f19631cacbc65820f2e3cc132644a27b9db21dff. Read-only specialist
mapped public/admin/internal entrypoints, cron/scheduler and member/Hermes consumers,
coherent ownership and source-reader contracts. Before movement **9 files / 97
behavior tests PASS**. Expanded API fixture checks pass before extraction; the two
architecture boundary checks fail first for missing owners/oversized facade.

Campaigns **1,491 → 308 lines**, five plain owners **184/298/253/432/119** for core,
selection, administration, delivery and separate review notifications. Join claims
**738 → 654 lines** plus a **90-line** review owner. Its nine registrations/member
and admin workflows remain in bounded orchestration, avoiding unnecessary delegates.
Original public/helper exports, literal validators, all admin/member/internal guards,
cron/scheduler paths, ordering, limits and state machines remain unchanged.

AST comparison confirms campaigns **45 declarations + 158 statements across 21
handlers**, claims **33 declarations + 80 statements across nine handlers**, all
unchanged ignoring export placement/comments. Runtime graph across 36 local modules
has zero cycles. Internal context imports are type-only. No permission, schema,
policy, frontend/CSS, production default or data change.

The existing profiles API test is renamed memberVerificationApi.contract.test.ts
and extended to all three connected facades: **51 registered endpoints / 76 exports**,
including internal kinds and referenced shared validators. Original profile fixture
is unchanged; original assertions remain. Architecture checks bound six new owners
and both facades and protect scheduler/cron paths. Profile-helper import assertions
follow the new selection/delivery owners. After movement **12 files / 126 focused
tests PASS**; full suite **323 files / 3,641 tests PASS**. Convex strict typecheck
PASS before type-only import cleanup; final checks follow below.

Final root/generated API and Convex strict typechecks PASS. Hermes isolation PASS:
production-target build, public artifact (166 files), desktop 0.045%/mobile 0.000%
visual regression and all six layout widths. Temporary Hermes route fixture was
restored. Stable routes (29) PASS. Route smoke passes all covered routes except
the four established localhost Clerk production-domain failures (auth-callback
and app-launch variants), exit 1; no new failure. Diff/ownership/API review PASS.
No visual baseline update, production deployment or production data/schema write.

## Member Verification capability parity — 2026-10-06

Baseline HEAD: aee832403d20d824856bab67d8eafcb81d8312f7. Complete current caller
audit finds 36 private endpoints across profiles/campaigns/claims: 27 active callers
owned solely by Member Verification, nine uncalled. Five active profile actions and
the uncalled generic status mutation already require member_review. The other 22
active registrations use generic admin access: five profile, ten campaign and seven
claim endpoints. Shared table/helper use does not prove a different capability owner.

Read-only Git history identifies four former profile callers in db63f6b (July 8):
generic status, impact report and map/detail exports in MemberVerificationAdminTab
embedded under Database Member. Commit 6058c63 that day removes those callers when
verification becomes its own feature; direct actions replace generic status, impact
moves to dashboard rollout data, exports disappear. This proves historical purpose,
not a current export capability grant. Five uncalled campaign APIs originated in
dfb6b91 (July 22); tracked frontend/scripts/docs history has no caller proof.
Eight uncalled generic operations retain UNKNOWN current ownership and their original
access policy. The uncalled status operation retains its proven member_review guard.

New 22-operation integration catalog fails every wrong-capability case before the
fix; real queries disclose data and mutations accept review/delivery/bulk operations.
The architecture caller/guard test also fails. Missing/expired/pending/disabled
session cases and both authorized workflow cases pass before production changes.
After a fixture response-key correction, the final red run has **23 failures**:
22 proven permission gaps and one architecture parity check; other 25 cases pass.

The separate fix changes only those 22 facade guards to requireAdminCapability,
retaining the session actor for labels. Every one of 27 active frontend APIs now
enforces member_review. No handler bodies, validators/export contracts, schema,
eligibility, state machine, member/internal/Hermes boundaries or safety gates change.
**10 files / 135 targeted tests PASS**, including unchanged persisted table/scheduler
snapshots on denial and authorized regular-admin/superadmin campaign/member/claim/
approval/update/bulk workflows. Final release gates follow below.

Full suite **324 files / 3,670 tests PASS**. A subsequent full run hits an unchanged
wall-clock reset-team test (105 ms versus a 95 ms threshold); isolated reset and
architecture tests PASS (25), and the bounded full-suite retry PASS (3,670). No reset
implementation or test was changed. Final focused API/capability/architecture checks
PASS (57), including recursive frontend caller discovery; explicit UTF-8 fixes its
Node overload typing. Final root/generated API and Convex strict typechecks PASS.

Production-target build and public artifact (166 files) PASS. First Hermes isolation
attempt times out taking a browser screenshot after fonts load; inspection finds no
remaining task harness process and confirms restored route. One bounded rerun PASS:
desktop 0.045%, mobile 0.000%, all six layouts and Hermes isolation. No visual baseline
update. Stable routes (29) PASS. Route smoke passes all covered routes except the four
known localhost Clerk production-domain failures; exit 1. Diff review confirms only
22 production guard replacements plus imports. No deployment/data/schema writes.

## Verification approval admission — 2026-10-06

Baseline HEAD: af316757f9a2ff13fcff78c3f30e390407cd0ef4. Three source-proven
controls offered approval without the existing Hermes proof required by the
mutation: complete Pending, complete Needs Review and confirmed join claims.
Confirmation naturally clears proof and enqueues reconciliation. Completeness
classification itself is a compatibility contract and remains unchanged.

Before implementation, ten actual query/mutation admission cases, one existing
claim projection assertion and two mounted review cases fail (13 RED). A further
mounted claim dialog case fails when readiness is revoked while the dialog is
open. Its ready/blocked reactive display case already passes. The separate fix
derives canApprove from completeness and the canonical proof helper, projects a
proof blocker for claims, and consumes admission in controls/dialog. No mutation
guard, classification/count, schema, sync write or bulk/update policy changes.

Focused verification/claim/action/frontend suite: **12 files / 96 tests PASS**.
Full suite: **326 files / 3,684 tests PASS**. Rejected approval retains profile/audit
state; canonical proof admits both review buckets. Query readback alone enables
approval, and revoked claim readback disables an open dialog without a mutation.
This is an additive query response; compatible backend must precede frontend.
Production workflow proof remains pending. Final release gates follow below.

Final root/generated API and Convex strict typechecks PASS. Hermes isolation PASS,
including production-target build, public artifact (166 files), unchanged desktop
0.045%/mobile 0.000% visual comparison and all six responsive widths. Stable routes
(29) PASS. Route smoke passes every covered route except the four previously recorded
Clerk production-key localhost domain failures; exit 1. No new route failure, visual
baseline update, production deployment or production data/schema write. Diff review
confirms this is a separate admission fix after structural/capability checkpoints.

## Player Badges composition — 2026-10-06

Baseline HEAD: 689468f1b23d4cab1f94fccdc3a0c7ed5eb4fa6b. Read-only specialist
mapped both routes, six public/member/admin endpoints, guards/tables/provider,
state lifetimes and history. Existing domain/guard/nav/stable/architecture baseline
passes **6 files / 166 tests**. Four new mounted lifecycle cases pass against the
original implementation after correcting the happy-dom confirmation stub. New
architecture and smoke-catalog tests fail first: oversized alias implementation,
cross-route ownership and both URLs absent from smoke coverage.

Extract one coherent 316-line BadgeManagement feature; both URLs retain their
30-line route metadata/token/focus/login/shell boundaries. TypeScript AST comparison
confirms all six original declarations unchanged across route and feature. No
backend/permission/identity/award policy, DOM/copy/style/state lifetime or API change.
All three commands already enforce the canonical player_badges capability. The
bounded 208-line backend needs no architecture extraction. UNKNOWN public lookup
is retained. Both badge URLs are added to the browser smoke catalog.

After extraction **8 files / 194 targeted tests PASS**. Full suite **327 files /
3,690 tests PASS**. Form tests cover reactive rows without draft reset, independent
successful/failed manual and automatic submissions, retained tier and confirmations.
Whitespace identity and ineffective finalist observations are documented for separate
runtime-proven fixes, not silently altered in movement. Final release gates follow.

Authenticated Community Settings reinspection after the user's login resumes the
same audit space 2/page p3. Tab listing succeeds; snapshot again times out at CDP
Target.getTargets. No upload/save was attempted and ACTIVE_BROKEN is retained.

Final root/generated API typecheck PASS. Hermes isolation PASS: production-target
build, public artifact (166), unchanged desktop 0.045%/mobile 0.000% visuals and
all six responsive widths. Stable routes (29) PASS. Expanded route smoke PASS for
both canonical and alias badge URLs and all other covered routes except the four
known Clerk production-key localhost domain failures; exit 1. Backend/schema and
public visual baselines remain unchanged; no deploy/production writes. Diff and
AST comparison confirm only responsibility movement plus harness coverage.

## Merch frontend decomposition — 2026-10-06

Baseline HEAD: 28a17a8b8074e1129259d2b3cdae719f7973376e. Read-only specialist
mapped all workflows/API/guard/table/public consumers and removed-control history;
coordinator traced actual state lifetimes. Existing domain/public/guard/architecture
baseline **17 files / 513 tests PASS**. Four new route-mounted state cases PASS
against the original implementation after scoped Edit selection and faithful
getAdminById default fixtures; no production fix was needed for those fixture
errors. New architecture check fails first on the 2,426-line route.

Route **2,426 → 41 lines**; twelve coherent workflow/DTO/constant owners, largest
**311**. Owner sizes: composition 106, showcase 250, ordering 212, product list 294,
editor 242, detail 311, media 214, preview 114, variants 308, forms 311, types 58,
constants 25. Editor remains mounted across tabs and null → created identity;
list/showcase/ordering/tab child mount/reset rules remain unchanged. No new hooks,
stores or generic form abstraction. TypeScript AST comparison confirms **29 original
declarations unchanged** ignoring export placement/comments; all **28 references /
27 distinct APIs** unchanged. Extraction dependency graph has no cycles.

No backend/guard/schema/API/default/serializer policy, markup/copy/classes, member/
public/cart or Hermes behavior change. API permission parity and source-proven
ordering audit/clearing/dirty-draft defects remain separate checkpoints. Uncalled
supporting functions are retained. Matrix table names corrected to actual schema
owners and focused architecture contract created.

After extraction **18 files / 518 targeted tests PASS**, including real catalog/
image/variant public readback. Full suite **328 files / 3,695 tests PASS**. Mounted
tests preserve conditional editor draft, failed save/error/whitelist, creation
without remount and reactive/remounted list filter lifetimes. Final gates follow.

Root typecheck catches unsupported `exact` options in the new role queries;
remove them (role string names already match exactly). Bounded repeat typecheck
and generated API contract PASS. No application code adjustment. Final full suite
is rerun after that test typing correction.

Final full rerun PASS (328 files / 3,695 tests). Production-target build, public
artifact (166) and Hermes visual isolation PASS: desktop 0.045%, mobile 0.000%,
all six responsive widths. No visual baseline updates. Stable routes (29) PASS.
Route smoke PASS for Admin Merch and all public Merch destinations and other
covered routes except the four established Clerk production-key localhost domain
failures; exit 1. Final diff/AST/API/state review PASS; no backend/schema/production
writes or deploy. React review confirms stable component identities, original hook
lifetimes and direct domain imports without a new barrel/store.

## Merch backend decomposition — 2026-10-06

Baseline HEAD: 77c92b3e07a039e006ed59a405e33dc83c5e78d8. Existing backend,
public/admin persistence, orders, variants and guard baseline: **7 files / 273 tests
PASS**. Pre-extraction fixtures capture all 43 registrations and 48 exports across
merch, merchOrders and merchVariants. Generic facade contract test retains the
previous 51 registrations / 76 exports and assertions. Added architecture test
fails first on original 1,255-line merch; all API fixtures pass before movement.

merch **1,255 → 375** lines. Plain owners: catalog policy 119, public catalog 261,
admin queries 166, catalog mutations 355, media mutations 154, landing settings
183. merchOrders **752 → 685** with order policy 77; bounded merchVariants 439
unchanged. Explicit creation/update types preserve distinct null/omission contracts.
No registration, validator, auth, schema, business-rule, member/public/Hermes behavior
or production-data change. Public generateOrderNumber compatibility preserved.

TypeScript AST comparison proves all **15 moved declarations**, **193 statements
in 30 delegated handlers**, **24 retained auth statements**, and all **22 original
Orders declarations** unchanged ignoring export placement/comments/formatting.
Runtime import traversal (14 files) has no cycles. Source-reader assertions now
follow actual owners without removal; readiness checks read the existing canonical
helper plus delegation. Focused **9 files / 315 tests PASS**; Convex strict typecheck
PASS before signature readability edits. Full gates follow.

Browser recovery diagnosis in existing space 2/p3: tab enumeration responds,
Target.getTargets responds with a bounded direct diagnostic, but snapshot fails
at Page.getFrameTree after enumeration recovers. Task remains agent-owned. No
upload/save/production write attempted; Community upload remains ACTIVE_BROKEN.
Repeated login is not a demonstrated fix for this inspection boundary.

Full suite PASS: **328 files / 3,706 tests**. Root/generated contract typecheck and
Convex strict typecheck PASS. Production-target build, public artifact (175) and
Hermes isolation PASS: desktop 0.045%, mobile 0.000%, all six responsive widths.
Stable routes (29) PASS. Route smoke passes Admin Merch and public Merch routes;
only the four established Clerk production-key localhost auth-callback/app-launch
failures remain (exit 1). No visual baseline changes, schema changes, production
writes or deployment. AST/body/auth/import-cycle and diff review PASS. Final full
suite repeated after retaining two owner-private declarations as private.

## Merch capability parity — 2026-10-06

Baseline HEAD: 911b0c07266ba5b8b075281382c03d41ef2c7c86. Architecture is committed
before this separate permission correction. Active frontend scan maps 27 operations;
Git history proves three removed Merch settings controls retain the same ownership.
Four other uncalled private APIs remain UNKNOWN and retain generic guards.

New runtime denial suite has **28 expected RED cases** plus architecture parity RED;
existing create/update guards and six authorized/session-state cases already pass.
Only guards change: 20 Merch, six variant and two order registrations now require
merch. Original authorized session is destructured for unchanged actor labels.
Two args.adminToken variant handlers missed by the first replacement are inspected
and corrected before the successful rerun; no business/schema changes.

Focused **10 files / 352 tests PASS**, including all 30 denial/no-side-effect cases,
missing/expired/pending/disabled sessions, granted regular admin/superadmin catalog/
image/variant readback and actor labels, original API fixtures and admin/public sync.
Ordering save is explicitly not declared working from its existing readiness error.
Full gates follow. Browser diagnostic in existing space 2/p3 again lists the correct
Community page but bounded Runtime.evaluate times out; no production upload/save.

Full suite **329 files / 3,743 tests PASS**. Root/generated API contract and Convex
strict typecheck PASS. Bounded read-only production document-shape inspection is
rejected by Convex CLI: selected account has no access to mellow-ermine-742.
No shape result is available. No schema change follows; ordering audit/schema fix
requires an authorized account on the same deployment. User input requested while
independent architecture work continues. Build/visual/route gates follow.

Final production-target build/public artifact (175)/Hermes isolation PASS: desktop
0.045%, mobile 0.000%, all six responsive widths. Stable routes (29) PASS. Route
smoke passes Admin/Public Merch and all other covered routes except the same four
Clerk localhost auth-callback/app-launch errors (exit 1). No baseline update.
User confirms CLI authentication; bounded retry still denies project access. Source
inspection checks installed CLI selector behavior, and explicit --deployment-name
mellow-ermine-742 also returns the same denial. Login token exists, with no Convex
environment override or project config. Access remains unproven; no shape data,
schema change, production writes or deployment. Diff review limits application
changes to 28 guards and preserves original session labels/API/validators/helpers.

## Team Management architecture — 2026-10-07

Baseline HEAD: 9a30e8a68a84c73c4d2083ca33abe7bf138a8b0d. Read-only specialist
maps both route aliases, public settings/toggle wrapper, bounded backend, catalog
consumers and snapshot policy. Existing focused baseline plus three new mounted
state cases: **7 files / 91 tests PASS** against original implementation.
Architecture check fails on route ownership; expanded alias catalog check separately
fails before adding /admin/teams. No backend/business fix accompanies extraction.

Alias route **144 → 30**, canonical route stays **30**; one **117-line** feature
retains exact component body. AST comparison confirms all **five original declarations**
unchanged across routes and feature. Direct imports replace route-to-route import;
metadata/auth/query/loading/busy/markup/copy/classes/API/schema unchanged. Existing
source-reader assertions follow actual feature owner without deletion. Focused
**7 files / 92 tests PASS** after movement; both URL aliases in smoke catalog.
Full gates follow. Team private capability gaps remain a separate checkpoint.

Full suite **330 files / 3,747 tests PASS**. Matrix review catches four Tournament/
Bracket descriptions incorrectly changed by the prior Merch documentation-wide
replacement; restores their actual mixed capability/generic backend classification.
No permission change is inferred from a documentation label. Team backend remains
unchanged. Root/generated/Convex typecheck and release gates follow.

Final root/generated contract and Convex strict typecheck PASS. Production-target
build, public artifact (178), Hermes isolation PASS: desktop 0.045%, mobile 0.000%,
all six responsive widths. Stable routes (29) PASS. Both /admin/team-management and
/admin/teams smoke PASS; only four established Clerk localhost auth-callback/
app-launch failures remain (exit 1). No visual baseline updates. React review
confirms original hook/mount lifetimes and direct imports. Final AST/diff review
PASS. Backend/schema/capabilities/production data unchanged; no deployment.

## Team Management capability parity — 2026-10-07

Baseline HEAD: 6ec62bc2fb26869d4032b5dbaff83cf40e8a0465. Active setTeamDisabled
belongs to the canonical Team Management feature and wrapper. Runtime wrong-capability
RED and architecture parity RED prove the missing section guard; the other six
invalid/granted-session cases pass on baseline. Uncalled syncTeamCatalog remains
operational compatibility with UNKNOWN permission ownership; no deletion/guard change.

One auth line changes to team_management before reads/writes/blank-code handling.
No registration/validator/body/normalization/snapshot/query/schema change. Focused
**8 files / 100 tests PASS**, including no-write rejection, missing/expired/pending/
disabled state, granted admin/superadmin settings/catalog readback and stable identity.
Full gates follow. No production action or deployment.

Full suite **331 files / 3,755 tests PASS**. Root/generated API contract and Convex
strict typecheck PASS. Latest bounded browser reinspection in space 2/p3 lists the
correct authenticated Community URL and agent ownership, but Page.getFrameTree
still times out. No upload/save attempted; ACTIVE_BROKEN retained. Production-target
build/public visual/route gates follow. Source diff is one auth line only.

Production-target build/public artifact (178)/Hermes isolation PASS. Desktop diff
0.463%, mobile 0.000%; six responsive widths PASS. Visual baseline unchanged.
Manual comparison observes desktop stat placeholders versus resolved baseline counts;
hero/layout/styles are unchanged. Existing capture waits for fonts/images but not
reactive stat readback. This is a source-proven capture-readiness gap, retained for
a separate harness checkpoint rather than altering public data/UI or the baseline.
Stable routes (29) PASS. Route smoke is running; final result follows.

Final route smoke: both Team aliases and other covered routes PASS except four
established Clerk localhost auth-callback/app-launch errors (exit 1). Diff and
admission/body review PASS. No public visual baseline change, API/schema change,
production write or deployment. Clean canonical release guard follows commit.

## Legacy bracket frontend architecture — 2026-10-07

Baseline HEAD: 0e77cb671de06bd8f3c11c1ba3b856af85173eea. Six mounted cases establish
same-ID draft preservation, different-ID reset, list/board remount behavior,
parent scheduling/localStorage lifetimes, successful/failed result admission and
round-robin/double-elimination composition. Original focused baseline: **11 files /
112 tests PASS**. New architecture RED: **969 > 700** before production movement.

BracketAdminSection **968 → 573** lines; three coherent owners: match editor **245**,
double-elimination grouping **53**, round-robin grouping/standings **94**. All six
original function declarations are text-identical excluding new export modifiers.
No hook, key, DOM, class, API, schema, permission or business behavior change.
Existing Team architecture assertions move intact to a focused competition harness;
general architecture harness remains bounded. Focused **13 files / 139 tests PASS**.
Full suite **333 files / 3,762 tests PASS**. Root/generated API contract and Convex
strict typecheck PASS. Public boards retain their shared owners. Release gates follow.

Production-target build/public artifact (178)/Hermes isolation PASS: desktop 0.045%,
mobile 0.000%, all six responsive widths. Stable routes (29) PASS. Route smoke retains
only the four established Clerk localhost auth-callback/app-launch failures; covered
Bracket Match and other admin/public routes PASS. No baseline update. React review
confirms unchanged conditional mounts/hook ordering and direct imports. AST/body
comparison and diff checks PASS. No backend/schema/production write or deployment.

## Canonical Bracket Match frontend architecture — 2026-10-07

Baseline HEAD: 137972a121e34ffe3b5773cef596ef138369393b. Original focused baseline:
**4 files / 93 tests PASS** with 12 mounted canonical cases. Two more mounted cases
prove real preview failure/retry and the existing duplicated large round-robin
warning. All **14 mounted cases PASS** before movement; architecture RED proves
**1,035 > 250** route size. No business or permission fix accompanies extraction.

Canonical route **1,034 → 25** lines; selection/legacy composition **185**, builder
orchestration **649**, stateless board projection **200**. All ten original top-level
declarations/nested renderer bodies preserve AST structure, literal values, JSX and
actions after explicit context passing; only context parameter/destructuring/call
plumbing and indentation move. Hooks/state/effects remain in the same mounted owner.
Public board components, validators/schema/backend remain untouched. Existing IA/hotfix
assertions inspect the complete new ownership graph; no assertions removed. Unused
ErrorBlock is retained and its source-marker assertion is not called runtime coverage.
Focused **7 files / 118 tests PASS**. Full **334 files / 3,777 tests PASS**. Further
root/generated/Convex typecheck and release gates follow. No production action.

Root/generated API contract and Convex strict typecheck PASS. Production-target
build/public artifact (183)/Hermes isolation PASS: desktop 0.257%, mobile 0.000%,
all six responsive widths. Visual baseline unchanged; metric capture-readiness debt
remains separately documented. Stable routes (29) PASS. Route smoke passes covered
Bracket Match/admin/public routes with only four established Clerk localhost
auth-callback/app-launch failures (exit 1). Final AST/body and diff review PASS.
No backend/schema/permission/production change or deployment. Clean canonical release
guard follows commit.

## Legacy Bracket backend architecture — 2026-10-07

Baseline HEAD: 72699ab78659657462f3cd06a2aa1466151e80c1. Eight new persisted baseline
cases cover SE/DE propagation/reset, pending/empty BYE, RR completion/reset/standings,
MVP persistence and existing reset retention, schedule input-count/clear, draft builder
creation/assignment/start and legacy-only deletion. Original **8 files / 84 tests PASS**,
including newly captured exact **16 registrations / 16 exports** API/validator fixture.
Architecture RED proves **1,236 > 700** before production movement.

Facade **1,235 → 286** lines; six plain owners: policy **39**, graph **277**, lifecycle
**161**, builder **356**, public queries **61**, match operations **318**. Original state/
BYE/reset reasoning comments follow helpers; import/delegate signatures are formatted
without altering bodies. AST comparison: all **16 helpers**, **16 handlers / 143 body
statements**, **15 original auth statements** unchanged. Runtime import graph **20
modules**, no cycle. Private UNKNOWN Doc retained; operational swap API retained.
No public API, validator, schema, permission, index, randomization, schedule or business
change. Final focused **11 files / 100 tests PASS**. Full **335 files / 3,789 tests PASS**.
Root/generated/Convex typecheck and release gates follow. No production action.

Final root/generated API and Convex strict typecheck PASS. Production-target build,
public artifact (183) and Hermes isolation PASS: desktop 0.045%, mobile 0.000%,
all six responsive widths. Stable routes (29) PASS. Route smoke passes covered
admin/public routes with only the four established Clerk localhost callback/launch
failures (exit 1). Visual baseline unchanged. Final helper/handler/auth AST and
runtime-cycle comparison PASS; diff review PASS. No deployment or production write.

## Selected-room Bracket architecture — 2026-10-07

Baseline HEAD: e21f8a412981f4d16866bf58d992446996d946c2. Five mounted cases capture
combined loading deadline, missing/null states, real roster adapters and persisted
role/team derivation, exact-room active/archived linking and ready readback preserving
child drafts/actor snapshot. Original **3 files / 17 tests PASS**. Architecture RED
proves domain ownership remains in the route before movement.

Route **175 → 26** lines; one `BracketRoomShell` owner **153** lines. Moved body is
text-identical after removing route parameter lookup and passing the explicit prop.
All four query arguments, hooks, memos, timer predicate, shell branches, DOM/classes,
children/order and token/focus login behavior remain unchanged. IA assertions inspect
route plus actual owner; no assertion removed. Focused **5 files / 32 tests PASS**.
Full suite **336 files / 3,795 tests PASS**. Root/generated/Convex and build gates follow.
No API, schema, permission, business, public/member or production change.

Final root/generated API and Convex strict typecheck PASS. Production-target build,
public artifact (183), Hermes isolation and responsive widths PASS: desktop 0.045%,
mobile 0.000%. Stable routes (29) PASS. Route smoke retains only the four established
Clerk localhost callback/launch failures; other covered routes PASS. React review
confirms unchanged hook order, conditional children and direct imports. Exact moved
body and diff review PASS. Visual baseline unchanged; no deployment/production write.

## Bracket capability parity — 2026-10-07

Baseline HEAD: 153b1afdbfa67dcc13eef583a8de2ab7f04c5c1e. Runtime RED: **35 denied
API cases fail / 5 admitted workflows PASS** on the original guards; unrelated
admins can read private attendance/RSVP and invoke legacy/canonical operations.
Mounted RED: **18 access/search cases fail / 23 original cases PASS**. Shared-helper
RED precedes implementation; corrected table fixture arrays retain proper capability
lists rather than Vitest positional expansion. No existing assertion removed.

Twenty-one proven boundaries now enforce seven shared builder/reset OR policies and
14 bracket-only edit/detail policies. Existing single-capability guard delegates to
the same bound-session OR implementation, preserving its return/errors. Empty grants
fail closed. Public/member aggregates/boards/jobs and two UNKNOWN operator functions
retain their guards. Bracket routes gate before subscriptions; granted refresh preserves
selection/child drafts, revocation unmounts, regrant resets. Search requires explicit
Tournament Management/superadmin admission and preserves encoded destinations.

Capability checkpoint focused **8 files / 131 tests PASS**; full then **339 files /
3,879 tests PASS**.
AST comparison: **21 changed guards**, **621 unchanged body statements**, all registered
names/kinds/validators unchanged. No business, schema, snapshot, schedule, production
or deployment change.

Follow-up query-admission audit found Tournament Management list, room-management and
detail query owners mounted before their feature capability resolved. Each now gates
the query-owning child at `tournament_management`; mounted tests prove unresolved and
unrelated access starts no domain subscription, and a grant starts it. Shared room
counts remain on their existing public query because `/jadwal` also consumes them.
Focused **8 files / 110 tests PASS**. The unconstrained full run had seven 5-second
timeouts in six files under parallel load; the six affected files passed alone
(101/101), then the full suite passed with bounded parallelism: **340 files / 3,886
tests PASS** (`--maxWorkers=4`). Root typecheck/API contract and Convex TypeScript PASS.
Production build and 183-file public artifact PASS. Public visuals: direct baseline
desktop 0.045%, mobile 0.000%; the clean Hermes isolation rerun exited 0 (desktop
0.251%, below the 0.500% contract; mobile 0.000%), all six responsive widths PASS.
Stable route files (29) PASS. Route smoke has only the four existing Clerk localhost
origin failures for auth-callback/app-launch; every other covered route passes.
No deployment or production write.

## Import boundary and file-size harness — 2026-10-07

Baseline commit: `ed9396c86194828314e2394ede160ce8d4de0ce7`. Read-only dependency
inventory resolved the handwritten application source graph: **zero unresolved local
imports and zero runtime cycles**. Within the admin graph there are **16 exact
cross-domain edges**, zero feature-to-route, route-to-route or shared-admin-to-domain
edges. The type-only competitive types edge and Legacy Tools Bracket compatibility
reexport are explicit in `admin-import-allowlist.json`; stale allowances fail.

The new TypeScript AST harness resolves relative and `@/` paths, reexports and literal
dynamic imports throughout handwritten `src/`; it recognizes generated route targets
without adding generated modules to the runtime graph. It detects runtime cycles while
ignoring type-only edges, recognizes asset imports, enforces exact import allowances,
and freezes oversized path counts.
Current size ledger: **22 unfinished application files at or above 800 lines**, **17
at or above 1,000 lines**; `convex/schema.ts` is separately reported at 2,171 lines.
The 22 entries retain owner responsibilities and exact source-split line counts.
Fixture and live repository checks: **10 tests PASS**. This harness does not claim those
large modules are complete; the records keep the known decomposition debt visible and
fail growth, new 1,000-line modules and renamed allowances. Full suite after the
optimized feature graph: **341 files / 3,895 tests PASS** with four workers. The live
graph then expanded to handwritten `src/` application modules; the architecture suite
passes **10/10**, including zero unresolved local imports and zero runtime cycles. On
the final harness run, the full suite passed **341 files / 3,896 tests**; Vitest logged
one worker termination warning for `share-quote-bank.test.ts`, which passed isolated
(**15/15**). Root typecheck and Convex API contract PASS. No application code changed.

## Dashboard architecture — 2026-10-07

Baseline HEAD: `6bb1dd0afd6042139cb33c7b8b0f45600a8bb196`. Before extraction,
`src/routes/admin.tsx` was **157 lines** and owned session admission, composition and
tournament query presentation. `AdminDashboardWidgets.tsx` was **582 lines** in
`src/components/admin/` and served both Dashboard and Legacy Room Tools. Baseline
focused tests passed **82/82** after isolating two Convex timeout cases; the tests
verify dashboard capability grants, widget labels/composition, and bounded aggregate
queries.

Dashboard route is now **36 lines**, composing a **123-line** `DashboardPage`. The
shared operational overview is **371 lines** and its chart/stat presentation primitives
are **210 lines**. Existing state lifetimes, query owners/arguments, error boundaries,
labels, DOM order and route destinations are retained; a TypeScript AST-printer comparison
found all **11 moved component/function bodies identical**. No Convex API, schema, guard,
database or business behavior changed. The shared folder placement reflects its two
independent active consumers.

Regression after movement: **89 frontend/architecture tests + 20 focused Convex tests
PASS**; full suite **341 files / 3,897 tests PASS** (`--maxWorkers=2`); root typecheck and
generated Convex API contract PASS; production build PASS. Route smoke hydrated the
covered public/admin routes except the four established localhost Clerk callback and
app-launch failures caused by production Clerk key origin restrictions. No production
write/deployment. Dashboard remains `ACTIVE_PARTIAL`: the nested Hermes query requires
`hermes_ops`, and the shared overview's stats require `dashboard`, while its two route
consumers grant different capabilities. That proven query-admission defect is recorded
in `admin-dashboard.md` for a separate behavior checkpoint.

## Community event editor deletion — 2026-10-07

The Community `UpcomingEventSlideEditor` (357 lines) had no rendered caller.
`cbf144a` moved the event workflow to Landing Assets; `7a2c7dd` later introduced
an orphaned Community copy. Static and dynamic imports, the generated route graph,
Convex generated API, scripts, runtime/build configuration, tests/release tooling,
and CSS/content asset references were checked. The only Community source reference
was an unused import, and the admin size harness still read the file. Landing Assets
has the active editor and its route/test coverage. Removed the orphan, import and size
reader entry; retained compatibility APIs and stored data.

Focused Community, Landing Assets, architecture and Convex tests: **4 files / 55 tests
PASS**. Full suite: **341 files / 3,899 tests PASS**. Frontend Convex contract: **180
references PASS**; Landing Assets contract: **18 references PASS**. Production build
PASS. Route smoke passed the covered public/admin routes, including Community Settings,
Landing Assets and Merch; only the four established `/auth-callback` and `/app-launch`
localhost failures remain because the production Clerk key rejects the localhost
origin. Diff checked; this is a dead-code deletion with no behavior or API change.

## Announcements audit — 2026-10-07

Baseline HEAD: `e5d6d8440caed4231956f3573cc9d4cb5a4951f7`. Announcements has one
canonical `/admin/announcements` route (36 lines), `AnnouncementsPanel` (422), keyed
`AnnouncementHistoryItem` (210), types (67), and the `push.ts` compatibility facade
(678, 26 registrations). Nav, capability registry, shell and private feature APIs use
`announcements`; test/broadcast action entrypoints reach internal mutations that enforce
the same grant. No frontend decomposition is justified by current size or workflow owner.

Focused notification, audience, image, delivery, access, inbox and service-worker checks:
**23 files / 178 tests PASS**. Full route smoke passed every covered public/admin route
except the four existing `/auth-callback` and `/app-launch` Clerk localhost-origin failures;
`/admin/announcements` hydrated cleanly. Production status remains UNKNOWN. A source-proven retry contract defect is recorded:
the duplicate-key path of `_internalCreateAnnouncement` omits `activeDeviceCount`, while
the action returns that field as device counts. Integration tests prove duplicate writes
are avoided but omit this response assertion. Keep its repair separate from architecture
movement. `convex/notifications.ts` is a 1,522-line shared backend for Announcements,
Inbox, profile moderation and invitations; its context and decomposition belong with the
later Inbox/supporting-route audit. `AdminAnnouncementsSection.tsx` has no runtime route
or caller and is retained as UNKNOWN because portal-maintenance ownership is unresolved.

## Landing Assets / Review Approval route separation — 2026-10-07

Baseline HEAD: `7a3f300d997a7cb198c999380786dc76f0cc1a84`. A new architecture
assertion first failed because both routes still imported the combined Landing
route owner. The Landing route now composes `LandingAssetsPage`; Review Approval
composes `ReviewApprovalPage`; both use the 87-line `AdminFeatureRouteShell` for
the existing `AdminShell` and error boundary. Route files remain 34 lines each.
The Landing page is 64 lines, Review page 24, and the largest existing Landing
editor owner is 342 lines.

The change preserves route URLs, route login/focus gates, outer/inner headings,
DOM classes, the error fallback and its diagnostic prefix, Landing initialization
and upload state, Review query/filter/actions, backend API paths, and capability
checks. Review Approval is active for its dedicated route; Landing mounts no
Review hook. `LandingContentAdminSection.tsx` and `LandingContentRoutePanel.tsx`
were removed after confirming their only callers and checking static/dynamic
imports, the generated route graph, package/scripts, runtime/build/release config,
tests, CSS/content and asset references. `git` history confirms the Landing and
Review feature owners had already been extracted. The dead-code manifest records
the caller and history evidence. No schema, Convex code, CSS, public/member or
Hermes behavior changed. No production upload, Convex write, or deployment was
performed.

Focused Landing, Review, route, architecture and Convex contract checks: **13
files / 124 tests PASS**. Full suite: **341 files / 3,900 tests PASS**. Typecheck
and API contract PASS (**180 frontend `anyApi` references**, **18 Landing Assets
generated references**, no Landing `anyApi` callers). Production build PASS.
Stable route catalog: **29/29 files PASS**. Public visual: desktop **0.045%**,
mobile **0.000%**, six viewport widths PASS. Profile responsive checks PASS at
360/390/430/1280/1440px. Hermes-only build and visual isolation PASS. Browser route
smoke hydrated both changed admin routes and the other covered routes; only the
four existing `/auth-callback` and `/app-launch` Clerk localhost-origin failures
remain. This is anonymous route-boundary evidence, not authenticated admin
verification. Production status remains UNKNOWN; production source/Convex targets
were not changed.

## Landing Assets backend projection extraction — 2026-10-07

Baseline HEAD: `8703b2966e3514ed3b01bcc4d875842542a3e330`. The 848-line
`convex/landingAssets.ts` combined public API handlers with image and upcoming-event
projection helpers. Extracted the helper types (36 lines), image/storage projection
(118 lines), and upcoming-event projection (123 lines). The facade is now 602 lines
and still owns all 16 `api.landingAssets.*` registrations, validators, handler
orchestration, and capability checks. New modules contain no Convex registrations and
do not import the facade. Existing helper bodies were moved without changing their
semantics. The extraction changes no schema, index, public API path, storage contract,
authorization rule, or UI behavior.

The new architecture assertion was first run red: the facade exceeded the 700-line
bound and the helper module did not yet exist. After extraction it checks the exact
registration set, facade/module size limits, and import/registration boundaries. The
full suite then identified a stale 849-line debt ledger entry; removing that resolved
baseline record made the architecture contract green. The legacy image metadata
compatibility check now scans all four Landing Assets source modules.

Focused Landing backend/access/architecture checks: **10 files / 80 tests PASS**.
Full suite: **342 files / 3,902 tests PASS**. Typecheck and generated Convex contract
PASS (**180 frontend `anyApi` references**, **18 Landing Assets generated references**,
zero Landing `anyApi` callers). Production build PASS against the configured
`mellow-ermine-742` URL. Route smoke hydrated all covered admin, public, and tournament
routes except the four established localhost Clerk origin errors on `/auth-callback`,
`/auth-callback?oauth=failed`, `/app-launch`, and `/app-launch?source=pwa`. Public visual,
Profile responsive, and Hermes isolation checks from the preceding frontend checkpoint
remain applicable because this change is backend-only. No production Convex write or
deployment was performed.

## Database Member import lifecycle — 2026-10-08

Baseline HEAD: `217afeba9b9993120476e6bd0f032f4f2c26a765` (`refactor(admin-landing):
extract projection helpers`). The read-only section audit confirmed the 41-line route,
392-line persistent panel, focused workflow components, `member_database` nav/registry/
shell gate, and 21 existing private backend endpoints were already within architectural
bounds. Database Member remains production `UNKNOWN`. The source audit found two import
lifecycle defects: asynchronous callbacks dispatched against a captured state, so
terminal success/failure transitions could be rejected; and chunk/finalize mutations did
not enforce the existing `preview → imported | failed` status contract. A chunk failure
also left its history row at `preview` with no recorded error. The schema already
contains `failed` and `errorMessage`, so no schema change or migration was needed.

Regression tests were added first and failed: Convex integration could not find the
failure mutation; mounted UI tests exposed missing error/success transitions after async
work. The fix tracks the current state across async handlers, records a bounded failure
on the import history row, and rejects appends/finalization after an import leaves
`preview`. Failure reconciliation does not downgrade an already imported record. Partial
rows remain persisted for inspection; the application does not delete them on failure.
The Duplicate Resolver's uncalled `listDuplicateMemberGroups` Convex API remains
`UNKNOWN` and is retained because it is public and could have external callers.

Focused Database Member, capability, architecture and state-machine checks: **10
files / 131 tests PASS**. Full suite: **343 files / 3,907 tests PASS**. Typecheck and
Convex contract PASS (**181 frontend `anyApi` references**, **18 Landing Assets
generated references**, zero Landing `anyApi` callers). Production build and prerender
PASS against the configured `mellow-ermine-742` URL. Stable route catalog: **29/29
files PASS**. Browser route smoke hydrated `/admin/database-member` and all other covered
admin/public/tournament routes except the four established Clerk localhost-origin errors
on `/auth-callback`, `/auth-callback?oauth=failed`, `/app-launch`, and
`/app-launch?source=pwa`. Public visual remained desktop **0.045%**, mobile **0.000%**;
Profile responsive checks passed at 360/390/430/1280/1440px; Hermes-only build and
visual isolation PASS. This is anonymous route evidence, not authenticated production
verification. No production Convex write or deployment was performed.

## Player Badges architecture checkpoint — 2026-10-08

Baseline HEAD: `61d555d4ff7e9c73fdfbb03602dd67c8e08bce4c` (`fix(admin-members):
persist import failure lifecycle`). The section was bounded: two 30-line route
files duplicated the same token/focus/login/shell wrapper around one 316-line
feature. Backend writes were already guarded by `player_badges`, while the
security function matrix incorrectly described them as generic `requireAdmin`
mutations. The feature remains `ACTIVE_PARTIAL`; known award nickname and finalist
input/display gaps are separate behavior work. Production status remains `UNKNOWN`.

The route composition now shares a 28-line `PlayerBadgesAdminPage`; each route file
contains only its path/head metadata and component binding. The security matrix now
matches the three backend capability guards. Regression checks enforce the shared
route owner and the written access contract. The first architecture test run failed
on the old duplicated wrappers as expected; after extraction, focused Player Badges,
award, RBAC, identity and architecture tests passed (**6 files / 135 tests**). Full
suite **343 files / 3,907 tests PASS**; typecheck and Convex contract PASS; production
build and stable route catalog (**29/29**) PASS. Route smoke hydrated both badge URLs
and all other covered admin/public/tournament routes, with the four established Clerk
localhost-origin errors at `/auth-callback`, `/auth-callback?oauth=failed`,
`/app-launch`, and `/app-launch?source=pwa`. No frontend API, schema, visual, business
rule, or production behavior was changed. No production Convex write or deployment
was performed.

## Team Management route and capability checkpoint — 2026-10-08

Baseline HEAD: `47d6e9bf36b696291f600b3035d3fb87c02c9056` (`refactor(admin-badges):
share route access owner`). Both Team Management URLs had duplicate 30-line token,
focus, login and shell wrappers around one 117-line feature. The backend toggle
already required `team_management`; the security function matrix still documented
only generic admin authentication. The catalog sync API remains `UNKNOWN` and keeps
its current generic guard; no permission was broadened or removed.

Both URLs now compose one 28-line `TeamManagementAdminPage`, retaining the canonical
shell path and focus/login behavior. The route owner and exact backend capability are
enforced by architecture tests, and the access matrix now agrees with the implementation.
The new architecture assertion first failed on the duplicated route owners as expected.
Focused team lifecycle/catalog/access/navigation/architecture checks: **5 files / 74
tests PASS**. Full suite: **343 files / 3,908 tests PASS**. Typecheck/Convex contract,
production build, and stable route catalog (**29/29**) PASS. Route smoke hydrated the
canonical and alias routes plus the other covered public/admin/tournament routes; the
four established Clerk localhost-origin failures remain at `/auth-callback`,
`/auth-callback?oauth=failed`, `/app-launch`, and `/app-launch?source=pwa`. No backend,
schema, public identity, tournament behavior or visual changes were made. No production
Convex write or deployment was performed.

## Bracket Match route access checkpoint — 2026-10-08

Baseline HEAD: `6fa6080b037a18180424f36161c1e290bffbb692` (`refactor(admin-teams):
share route access owner`). Bracket Match UI and backend domains were already bounded:
the largest active admin panel is 649 lines, the legacy bracket orchestrator is 573,
and `convex/brackets.ts` is a 286-line facade. The canonical and selected-room route
files duplicated their token/focus/login, error-boundary and `bracket_match` capability
wrapper. The shared bracket and tournament APIs retain their existing OR capability
guards; no API or guard change was needed.

Both routes now use the 28-line `BracketMatchRoutePage` for the same access boundary;
the selected-room route still resolves its URL parameter and composes `BracketRoomShell`.
The regression test first failed on the duplicate wrappers, then the focused bracket
lifecycles, access integration and architecture suite passed (**5 files / 90 tests**).
Full suite: **343 files / 3,908 tests PASS**. Typecheck/Convex contract, production
build and stable route catalog (**29/29**) PASS. Route smoke rendered all covered
public/admin/tournament routes; only the four established Clerk localhost-origin
errors remained. No tournament rule, public API, schema, styling or member behavior
changed. No production Convex write or deployment was performed.

## Room tournament participation extraction — 2026-10-08

Baseline HEAD: `6a89e87`. The 2,782-line `src/routes/room.$roomCode.tsx` included the
member registration card and its participation DTOs. The card now lives in
`src/features/tournament-participation/TournamentParticipationCard.tsx` (451 lines),
with its types in a 50-line `types.ts`; the route is 2,292 lines. It still supplies
the same room, URL room code, and reactive bracket match list. No member-visible
behavior or backend policy changed in this structural step.

Pre-change tournament-member baseline: **8 files / 51 tests PASS**. After extraction:
**9 files / 82 tests PASS**, including party-toggle UI, registration ownership and
eligibility, room projection, tournament UI, and architecture-boundary checks.
Typecheck/Convex contracts PASS (181 frontend references and 18 Landing Assets
references); new feature/test ESLint and `git diff --check` PASS. Individual-mode
party gating and the other audited tournament defects remain for a later behavior
checkpoint. No schema, production data, or deployment changed.

## Hermes Ops backend decomposition — 2026-10-08

Baseline HEAD: `4c81fc3`. The 2,077-line `convex/hermesOps.ts` owned API
registration, analytics, dashboard projection, learning, outbound leases,
tournament events, feature toggles, and report persistence. The route already
required `hermes_ops`; internal workflow ownership was tangled in the same file.

The facade is now 696 lines and retains all 24 registered paths, validators,
auth checks, and the existing helper exports. Implementation lives in focused
analytics (467 lines), outbound (360), learning (251), dashboard read model
(197), tournament events (148), feature control (68), reports (48), and common
validation/storage helpers (55). Largest resulting module: 467 lines. A captured
API fixture freezes endpoint names, kinds, argument validators, and facade exports;
architecture checks enforce the module size and no-endpoint boundaries.

Pre-change focused baseline: **10 files / 79 tests PASS**. After extraction:
**11 files / 109 tests PASS**, including API compatibility, Hermes operational,
Admin Bridge, tournament event, onboarding/invite integration, and architecture
contracts. Typecheck and Convex contract PASS (181 frontend references and 18
Landing Assets references). ESLint passes on all new Hermes modules and the
modified contract files when the repository's existing Prettier rule is excluded;
`git diff --check` passes. No schema, route, capability, registered API, data
behavior, public/member behavior, or deployment changed. Full suite, production
build, and browser smoke remain part of the later release gate.

## Tournament participant-mode checkpoint — 2026-10-08

Before this behavior change, the focused baseline was **8 files / 51 tests PASS**.
Regression tests reproduced three leaks: the individual-mode card could expose party
joining when the room toggle was on, the backend accepted that party mutation, and the
member projection could expose a legacy room team label as an individual tournament
assignment.

The card and query now allow party joining only when `participantMode === "team"` and
the room toggle is enabled. The mutation rejects individual or missing-mode tournaments
before writing a player. Individual projections normalize participation to solo and
omit team assignment. Team-mode room-toggle behavior remains separately covered with
canonical team tournament fixtures. No schema, public Convex API, or production data
changed.

Focused verification: **10 files / 84 tests PASS**; typecheck and Convex API contract
PASS (181 frontend references and 18 Landing Assets references). Lint, diff review, and
release guard are recorded with the checkpoint commit. Production deployment was not
changed.

## Admin route catalog checkpoint — 2026-10-08

The route smoke catalog previously omitted several discoverable admin destinations,
including Hermes, Analytics, Community Settings, Admin Management, Backup, Inbox, and
the selected-room Bracket route. The architecture contract now requires every canonical
navigation destination to resolve to a generated route, every generated admin route to
have a smoke entry, and no spaced `" 2"` route file to appear in the generated route
graph. The route smoke catalog includes the missing destinations; the section matrix
now records the actual tournament bracket tables and the remaining generic room/player
guards.

Focused route/navigation architecture tests: **2 files / 65 tests PASS**. The expanded
browser route smoke was exercised. Community, Admin Management, Inbox, and selected-room
Bracket routes rendered and hydrated without page/runtime errors. Routes that load Clerk
could not fetch `clerk.pakloginpak.web.id` because sandbox DNS returned
`ERR_NAME_NOT_RESOLVED`; authenticated route behavior remains unproven here. No
production deployment or data write occurred.

## Tournament Management access checkpoint — 2026-10-08

Mounted regressions first showed `/admin/tournaments/new` subscribing to `roomOptions`
before the section capability resolved; a Convex integration regression showed an
active admin with only `hermes_ops` could read room and player-derived creation options.
Creation and hidden Legacy Tools now gate their query-owning content on
`tournament_management`, and `roomOptions` uses the matching backend guard. The public
Convex path and validator are unchanged. Remaining generic guards on older room/player/
competitive APIs used by Legacy Tools stay documented for their own caller audit.

Focused UI admission: **10 tests PASS**. Tournament integration: **7 tests PASS**.
Competition architecture: **16 tests PASS**. Typecheck and Convex API contract PASS
(181 frontend references and 18 Landing Assets references); `git diff --check` PASS.
Scoped ESLint passes with the repository's existing `prettier/prettier` and
`no-explicit-any` findings disabled; the unmodified scoped lint reports 40 existing
`no-explicit-any` findings across the touched legacy modules and test harness.
No schema, production data, visual, public/member behavior, or deployment changed.

## Dashboard shared-widget capability checkpoint — 2026-10-08

The shared operational overview is mounted both on Dashboard and hidden Tournament
Legacy Tools. Before this fix, any active admin session enabled dashboard statistics
and Hermes `getOps` subscriptions, although those APIs require `dashboard` and
`hermes_ops` respectively. The widget now resolves current access before activating
dashboard subscriptions, and mounts the Hermes card only for `hermes_ops`. Authorized
users retain the same cards and layout; routes without `dashboard` receive no overview.

Mounted access regression and existing widget contracts: **2 files / 3 tests PASS**.
The regression first failed with all three protected subscriptions active for a
`tournament_management`-only admin, then passed for denied, dashboard-only, and
dashboard-plus-Hermes grants. Broader suite and typecheck run with the next checkpoint.

## Tournament API capability parity checkpoint — 2026-10-08

Caller tracing showed that all 15 remaining generic private `api.tournaments.*`
operations belong to Tournament Management. They now require `tournament_management`;
the retained `listTournamentBracketsForRoom` query accepts Tournament Management or
Bracket Match. The existing shared stage operations retain their two-capability guard.
No public Convex path, validator, schema, lifecycle rule, or data write changed. The
security matrix now records the guard for all 33 Tournament API registrations. Generic
guards remain on older room/player/competitive APIs outside that module and used by
Legacy Tools; those require their own caller audit.

The new architecture contract first failed against the pre-change bracket-list guard.
After the fix, focused architecture, match-contract, and tournament integration checks
pass: **3 files / 29 tests**. Integration proves an active `hermes_ops`-only admin is
denied room options, lifecycle changes, and the retained bracket-list query, while a
`bracket_match` admin can call that compatibility query. `npm run typecheck`
passes, including the Convex contract check (181 frontend references and 18 Landing
Assets references). Scoped ESLint passes with the repository's existing
`prettier/prettier` and `no-explicit-any` findings disabled; Prettier passes for the
edited handler and integration-test files. The architecture test keeps its existing
formatting without unrelated reflow. `git diff --check` passes. No production
read/write or deployment occurred.

## Legacy competitive-selection capability checkpoint — 2026-10-08

Source search found all ten `competitive_selection.*` frontend calls inside
`CompetitiveRoomWorkflow`, which is composed only by the `tournament_management`-gated
Legacy Tools page. Their generic session checks now require that capability. The public
API names, validators, team-generation behavior, audit actor, and database writes are
unchanged. Shared `rooms.*` and `players.*` calls are still under separate caller audit
because their routes also include public member pages and other admin sections.

The architecture guard contract first failed against `previewByRoom` before the fix.
Focused architecture and tournament integration checks pass: **2 files / 23 tests**;
integration confirms tournament admins can read the preview and an unrelated
`hermes_ops`-only admin is denied. No production read/write or deployment occurred.

## Tournament room mutation capability checkpoint — 2026-10-08

Caller tracing found all 15 private `rooms.*` mutations are reached through the gated
Tournament Room Management UI or its tournament lifecycle header. They now require
`tournament_management`. Public room list/detail queries used by member routes remain
unchanged. API names, validators, audit actor extraction, room lifecycle behavior, and
storage writes are preserved. Player mutations used by Legacy Tools and Tournament
Participants are the remaining shared capability audit.

The architecture contract first failed on `rooms.createRoom` before the change. Focused
architecture and tournament integration checks pass: **2 files / 23 tests**. Integration
proves an authorized tournament admin can open a room and an unrelated `hermes_ops`-only
admin cannot close it. No production read/write or deployment occurred.

## Tournament player mutation capability checkpoint — 2026-10-08

Caller tracing found 13 active private `players.*` operations used only by the gated
Legacy Tools and Tournament Participant Review workflows. The candidate search, manual
add, roster editing, team assignment, substitutions, and registered-team actions now
require `tournament_management`. The uncalled `players.movePlayerToTeam` API retains its
generic guard as UNKNOWN; no code was deleted. Public member room/player projections and
registration mutations are unchanged.

The architecture contract first failed on the candidate-search query before the change.
Focused architecture and tournament integration checks pass: **2 files / 23 tests**.
Integration confirms a tournament admin can edit a room player and an unrelated
`hermes_ops`-only admin is denied. No production read/write or deployment occurred.

## Admin Management route decomposition checkpoint — 2026-10-08

Before movement, `/admin/admins` owned its access boundary, orchestration,
profile/password forms, invitation lifecycle, and capability editor in one **763-line**
file. The architecture contract failed first on the route-size target. It now keeps the
route boundary in a **25-line** shell and assigns the feature to
`src/features/admin/admin-management/`: the page coordinator (336 lines), profile/security
(171), invitation (159), access management (200), and a 22-line model. JSX and action
handlers moved without changing copy, callbacks, APIs, permissions, or stored data.

The route/access/navigation baseline passed **88/88 tests** before movement. After
movement, architecture, admin access-state, and navigation checks pass **89/89**, typecheck
and Convex API contract pass, scoped lint/format checks pass, and the production build
passes. The architecture contract now enforces the 250-line route target and 500-line
feature-module target for this section. No production read/write or deployment occurred.

## Backup Center route decomposition checkpoint — 2026-10-08

Before movement, `/admin/backup` owned login/shell composition and the export workflow in
a **490-line** route. Its route-size contract failed first. The route is now a **25-line**
login/shell boundary that composes `src/features/admin/backup/BackupCenterPage.tsx`
(466 lines), including the existing local error boundary and CSV/Sheets workflow. Route
URL, auth gate, query/mutation/action references, UI copy, and export behavior are
unchanged. Backup and Sheets source-contract tests now read the feature owner along with
the route shell.

The Backup/Sheets baseline passed **39/39 tests** before movement. After movement, those
tests plus the architecture contract pass **73/73**, typecheck and Convex API contract
pass, and the production build passes with the existing chunk-size and dependency warnings.
The architecture contract enforces the 250-line route and 500-line feature limits for this
section. No production read/write or deployment occurred.

## Admin Inbox route decomposition checkpoint — 2026-10-08

Before movement, `/admin/inbox` owned filter state, reactive first-page loading,
pagination, mark-read/action handling, and list rendering in a **233-line** route. The
workflow now lives in `src/features/admin/inbox/AdminInboxContent.tsx` (209 lines); the
**31-line** route retains login, Admin Shell, and its page error boundary. The member-owned
Inbox and notification API paths are unchanged. Static Admin Inbox contracts now follow
the feature owner rather than pinning feature logic to the route filename.

Admin navigation and Inbox lifecycle/operational tests passed **45/45** before movement.
After movement, those tests and the architecture contract pass **80/80**, typecheck and
Convex API contract pass, and the production build passes with existing chunk-size and
dependency warnings. The architecture contract enforces the 250-line route and 500-line
feature limits. No production read/write or deployment occurred.

## Backup Center Sheets capability checkpoint — 2026-10-08

Caller tracing confirmed the status query and export-history mutation are direct
Backup Center entrypoints. Both previously used generic session authentication, so
an unrelated active admin could read Sheets configuration status or add export history.
Both now require the canonical `backup` capability. The Sheets export action continues
to authorize through the backup export query and the history mutation. A regression test
proves a tournament-only admin is denied by both direct APIs and writes no history; a
Backup Center admin retains safe status readback and correctly labeled history writes.

The source contract failed first, then the focused Sheets route and Convex tests pass:
**2 files / 13 tests**. Production data, schema, and deployment were not touched.

## Admin architecture structural gate — 2026-10-08

The admin architecture contract is stable enough to begin the separately scoped member
tournament-flow phase. The generated route catalog and critical route smoke catalog agree;
navigation capabilities resolve through the shared frontend/backend registry; feature
boundaries, route sizes, the tournament facade, and the frozen file-size debt have
executable checks. Canonical admin route shells top out at 122 lines. The largest current
admin feature module is 671 lines; no admin module reaches the 800-line hard warning.
Remaining modules over 500 lines are bounded, documented orchestration or workflow owners.

The focused admin route, architecture, navigation, capability, and active RBAC integration
suite passes **17 files / 327 tests**. Typecheck/API contract, production build, and the
scoped release guard pass at this checkpoint. Community Settings remains `ACTIVE_BROKEN`
pending production upload/save/refresh proof. The current Vercel deployment lookup and
production Convex read access were unavailable in this session, so current deployment
provenance and production health remain `UNKNOWN`; no production read/write or deploy
occurred. This is a structural checkpoint, not production release approval.

## Legacy player roster decomposition checkpoint — 2026-10-08

`PlayerRosterSection` previously combined filtering, responsive roster rendering, the edit
dialog, and the server-backed substitution dialog in **778 lines**. It is now a **148-line**
coordinator. Desktop/mobile list rendering lives in `PlayerRosterList.tsx` (276 lines);
edit and substitution workflows live in their own dialog components (176 and 181 lines),
with a 10-line dialog field wrapper in the same players domain. Props, event callbacks,
eligibility fallback, validation, status controls, and UI content were moved unchanged.
The architecture harness failed first at the original 779-line owner, then enforces the
500-line limit and import boundary for all resulting modules.

Focused architecture, tournament UI, and substitute/move guard tests pass: **5 files / 86
tests**. Typecheck/build and the full suite remain in the next release validation. No
route, API, permission, schema, public/member behavior, production data, or deployment
changed.

## Full local regression follow-up — 2026-10-08

The follow-on tournament/Profile work and final static-test ownership updates pass **350
files / 3,974 tests** (serial run), typecheck plus the 183-reference Convex API contract,
and production build. Public artifact (183 files), stable routes (29), public desktop/mobile
visuals (0.045% / 0.000%), Profile responsive layout, and Hermes-only build/visual isolation
pass. Route smoke hydrates Profile and all catalogued admin/tournament surfaces; four auth
callback/app-launch cases remain blocked by the production Clerk key rejecting localhost
origins. The clean-worktree release guard is pending. Community Settings upload remains
`ACTIVE_BROKEN`; current Vercel deployment and production Convex document access remain
`UNKNOWN`. No production data or deployment was changed.

## Resume checkpoint — 2026-10-09

At the start of this resume the canonical worktree was `production/plp-canonical` at
`eb3dc8f29a4e9ee8bae2aab379ea6b527a76c677`, clean, with no upstream configured. The
origin remote is retained as history only; the documented GitHub branch HEAD remains
older than the local source of truth. Two bounded commits now close the audit-log
capability gap and enforce tournament registration lifecycle consistency. No deployment,
production write, schema change, or alternate checkout was used.

The lifecycle checkpoint synchronizes tournament and room registration through the
tournament transition API, blocks member solo/party joins when either lifecycle closes,
requires registration closed before team generation, and preserves room/Profile reactive
readback. The secondary-role fallback uses a valid secondary role before Flex when the
primary is not competitive. Member participation helpers were extracted behind the same
six `api.tournamentParticipation.*` registrations. The admin-only search selectors now
live in `AdminSearch.module.css`; broader `.soft-*` styles remain global shared design
rules until an authenticated admin visual contract establishes an intentional boundary.

The architecture size test now enforces the reviewed `targetOverruns` list: each current
warning must be recorded at its target and stay below its frozen `maxLines`. A new path,
warning kind, target change, or growth beyond the recorded limit fails the gate. The
current 22 bounded target overruns remain documented debt, while the seven files at or
above 1,000 lines remain unfinished and prevent a claim of literal architecture DoD.

Read-only specialist audits confirmed Database Member and Hermes route/capability wiring.
Database Member is now classified `ACTIVE_PARTIAL` because its export/duplicate feed
(5,000 rows), import and pending-claim lists (100 each), and claimed-members view
(1,000) silently truncate; import deletion also leaves linked claims/storage policy
unresolved. Member Verification has
silent 2,000-row ceiling indicators and an unbounded compatibility diagnostics read.
Hermes `getOps` can undercount above bounded web-summary caps and performs sequential
invitation checks; multi-agent API intent remains UNKNOWN. These findings and their
ownership boundaries are recorded in the focused architecture notes. CSS inspection
confirmed broad global shared selectors but no proven rendered regression; authenticated
admin visual inspection is still unavailable.

Validation after the lifecycle/security and scoped CSS changes: **352 files / 3,996 tests
PASS** serially; typecheck and all 183 frontend Convex API references PASS; production
build PASS. The 29-route catalog and 184-file public artifact PASS. Public visual
(desktop 0.045%, mobile 0.000%) and Profile responsive checks PASS. The route smoke
hydrated all catalogued public/Profile/admin/tournament routes except the four auth
callback/app-launch cases: the deployed production Clerk key rejects the localhost Origin
with HTTP 400. Hermes isolation passes after the search CSS module move. Community upload
remains `ACTIVE_BROKEN` until production file → storage → mutation → persistence →
readback → refresh proof.
The assigned tournament role is still not stored/projected; do not add a schema field
until authorized read-only document-shape inspection of `mellow-ermine-742` is available.
Current Vercel deployment and production data health remain `UNKNOWN`.

## Player History architecture checkpoint — 2026-10-09

`convex/playerHistory.ts` was decomposed from 1,148 lines to a 76-line public API
facade. Calendar/member operations, paginated query orchestration, projection/cursor
logic, and admin backfill/review handlers now have separate owners; the largest owner
is 488 lines. All eight endpoint names, kinds, validators, and exported compatibility
helpers are frozen by `playerHistory-api-contract.json`. Static guard tests now resolve
facade handler imports before checking the existing member/admin guards. The
`/history` route and active Profile tournament projection remain separate consumers.

The read-only audit found no static frontend caller for admin calendar summary,
backfill, unmatched listing/link/ignore, or the legacy aggregate query. Those APIs were
retained because runtime reachability is not proven absent. Existing full-table reads
in calendar summary, profile listing/backfill, and manual match linking are recorded as
performance debt; the split did not change query behavior or indexes. No code was
deleted as dead. Completed team history without a direct source-profile relation keeps
its existing room-level fallback.

Focused player-history, member/admin guard, API facade, route safety, and architecture
checks pass: **8 files / 160 tests**. Typecheck and the 183-reference Convex API
contract pass. The production Community Settings upload path, production document
shapes, and deployment provenance remain unverified; no production data or deployment
was accessed or changed.

## Room tournament bracket extraction — 2026-10-09

`TournamentMemberBracketSection` and its published bracket DTO moved out of
`src/routes/room.$roomCode.tsx` into the tournament participation feature. The route
still owns `getPublishedBracketForRoom` and the existing loading, published,
unpublished, and legacy bracket selection. This extraction reduced the route from
2,293 to 2,154 lines; the new renderer is 121 lines. It changes ownership only and
does not change the query, fallback order, or rendered markup.

Focused architecture, tournament runtime, participation, summary, and room toggle
checks pass: **5 files / 64 tests**. Typecheck and the 183-reference Convex API
contract pass. The room route remains an oversized unfinished module and is the next
structural target.

## Public room bracket decomposition — 2026-10-09

The public persisted-room bracket and roster presentation moved into
`src/features/room-bracket/`: `PublicRoomBracketSection` owns the public bracket state
and board/list flow, `RoomMatchList` owns match expansion and roster details, and
`RoundRobinEmbeddedPublic` owns standings and round display. Existing hooks, match
expansion state, badge context, matchup rows, and lineup-sheet behavior remain attached
to the same owners through props. The route is now 1,428 lines; the extracted modules
are 312, 356, and 109 lines. Architecture limits all resulting components to 500 lines.

Architecture, route, tournament runtime, roster clamp, participation, summary, and
toggle tests pass: **7 files / 76 tests**. Typecheck and generated Convex API checks
pass. The route still needs registration/share and public participant-list extraction
before it can be reduced to a thin route composition.

## Public room participant list extraction — 2026-10-09

The public `Daftar Player` roster moved into
`src/features/room-participants/PublicParticipantList.tsx` (342 lines). Its opponent
name lookup is a pure helper in `src/lib/room-match-utils.ts`, shared with the member
confirmation/share flow. At this checkpoint the room route was 1,087 lines. The
extraction preserves the current roster rendering and copy-lineup action.

Focused room route, tournament runtime, roster, share, participation, and architecture
checks pass: **9 files / 100 tests**. Typecheck and the 183-reference Convex API
contract pass.

## Room confirmation and share extraction — 2026-10-09

`SubmittedConfirmationCard` now owns the room's submitted-member summary and its
copy/download share-card actions in
`src/features/room-confirmation/SubmittedConfirmationCard.tsx` (357 lines). The route
still passes the same room lock, player list, matches, title, and bracket readiness.
No confirmation state, share text, image-export behavior, or rendered branch changed.
The route was 712 lines at this checkpoint and still had its registration data and UI orchestration to
move into a feature page.

## Room route and registration page extraction — 2026-10-09

`src/routes/room.$roomCode.tsx` is now a 20-line route and metadata shell. It resolves
`roomCode` and passes it to `src/features/room/RoomRegistrationPage.tsx` (685 lines by
the architecture counter), a bounded complex page owner. It preserves the existing
queries, access gates, registration submission, per-device lock, visual composition,
`PlayerBadgesProvider`, and public feature composition. Focused owners now hold the
public participant list, submitted confirmation/share card, persisted bracket, and
published tournament bracket.

Read-only reference checks proved the room page's `regMode` state was never read or
updated, the team catalog settings result was never consumed, `RsvpCard` was imported
but never rendered, and `isMountedRef` was only assigned without a read; those dead
references were removed. The route shell is gated at 250 lines and the complex page at
700. The page remains an explicit 500-line target warning while below the complex-page
ceiling.


## Canonical source and deployment provenance refresh — 2026-10-09

- Working copy: `/Users/masjak/Developer/teamsplitterplp-hermes-release`.
- Branch: `production/plp-canonical`; no upstream is configured. Local HEAD at this
  checkpoint: `6b2042becbf7c6583e056ee9f5b995bbe2e3f08e`.
- GitHub `origin/production/plp-canonical` read through GitHub API:
  `b20faf12d4fa1787d864b6fec868c3bb4222f4ce`. This remote ref does not replace the
  local canonical source of truth.
- The worktree was clean after commit `6b2042b`.
- Linked Vercel project: `teamsplitterplp` (`prj_q1DQnttZX1oNNRWi8UQlmuhRAZjZ`).
  Latest listed production deployment: `dpl_FPLKtQpZV3TYdXijYjuB8arTq6Wk`, Ready,
  created 2026-09-24; canonical domain aliases resolve to this project. Its production
  build configuration points to Convex `mellow-ermine-742`.
- No deployment or production data write was made. The production Convex CLI still
  reports that the selected account lacks access, so real document shapes and the
  Community Settings upload/save/refresh path remain unverified.


## Signed-in Home section decomposition — 2026-10-09

`src/components/HomeTab.tsx` moved from 1,181 to 426 lines. It now composes bounded
owners for community/social sections (168 lines), Champion Showcase and its legacy detail
modal (417), Upcoming Event card (82), shared carousel media (82), and Home DTOs (38).
The existing query owners, carousel shell, section ordering, responsive markup, legacy
fallback, and dialog state remain in the same mounted flows. No query, API, permission,
or business rule changed.

The focused Home, public Landing contract, and architecture set passes: **6 files / 99
tests**. The architecture gate keeps the page below 700 lines and every extracted owner
below 500.

## Public Landing decomposition — 2026-10-09

`src/features/landing/LandingPage.tsx` moved from 1,391 lines to a thin query and
error-boundary shell. The public page now composes bounded owners for landing markup,
hero and common sections, event, reviews, merch showcase, reveal motion, distribution
preview data, and structured metadata. The section order, markup/classes, query ownership,
analytics event, lazy map, product quick view, and public URLs were preserved.

Focused Landing contract, redesign, merch quick-view, and architecture checks pass:
**4 files / 122 tests**. Full suite passes: **352 files / 4,019 tests**. Typecheck and all
183 frontend Convex references pass. Production build, public artifact (184 files), public
visual (desktop 0.045%, mobile 0.000%, six viewports), Profile responsive fixture, and
Hermes isolation pass. Route smoke hydrated all other covered routes; four auth callback /
app-launch entries still fail because the production Clerk key rejects localhost origins.
No visual baseline, schema, production data, or deployment changed.

## Tournament Management format workflow checkpoint — 2026-10-09

At baseline commit `4af9697`, the 671-line Tournament Detail page still owned the
Format tab state and orchestration. The format workflow now lives in
`src/features/admin/tournaments/tabs/TournamentFormatTab.tsx` (499 lines), with count
summary rendering in `TournamentFormatSummary.tsx` (37 lines). The detail coordinator is
159 physical lines (160 by the source-size counter). Preview/save, group assignment,
stage generation/publication, advancement, confirmation copy, and API paths were moved
without changing their behavior. The full suite initially caught three static
assertions pinned to the old source owner; the assertions now inspect the format workflow.

The bounded checkpoint is commit `dcd1cfe` on `production/plp-canonical`; the worktree
was clean after commit. Focused tournament/architecture tests pass (**8 files / 121
tests** before the full suite); all local tests pass (**353 files / 4,034 tests**),
typecheck and the 183-reference Convex API plus 18-reference Landing Assets checks pass,
and the production-targeted build succeeds for `mellow-ermine-742`. The 29-route catalog,
184-file public artifact, public desktop/mobile visual checks (0.045% / 0.000%), six
homepage viewport checks, five Profile responsive checks, and Hermes isolation pass.
Route smoke hydrates all covered non-auth routes; the four auth callback/app-launch
cases receive HTTP 400 because the production Clerk key rejects localhost Origin. The
`ADMIN_FEATURE_FIX` release guard passes on `dcd1cfe`.

The current size audit finds no handwritten source at 800 lines or above; 22 reviewed
target-overrun records remain bounded below their frozen ceilings. The tournament
member/Profile flow has a separate 15-file / 149-test regression pass. Its only proven
feature gap is the generated per-member role: the team generator returns it but the
canonical tournament roster does not persist it. A read-only request for up to three
`tournamentParticipants` documents on `mellow-ermine-742` returned “You don't have access
to the selected project”; the pipeline emitted no document values. Schema work remains
deferred until authorized production-shape inspection. Community Settings image upload
also remains `ACTIVE_BROKEN` pending authenticated production upload/save/refresh proof.
Current production deployment provenance remains `UNKNOWN`; no production data or
deployment was changed.

## Resume verification checkpoint — 2026-10-09

After the tournament member waiting-state correction, the full suite passes
**353 files / 4,036 tests**, typecheck and the production-targeted build pass for
`mellow-ermine-742`, and route smoke hydrates all covered public, member, and admin
routes. Four auth callback/app-launch cases still receive HTTP 400 because the
production Clerk key rejects localhost origins. This correction changes only the
member projection of legacy room team labels; details and focused tests are recorded
in `tournament-flow-baseline.md`. Community Settings upload remains `ACTIVE_BROKEN`
until authenticated production upload/save/refresh proof. Production Vercel deployment
provenance remains `UNKNOWN`; no production data or deployment was changed.
