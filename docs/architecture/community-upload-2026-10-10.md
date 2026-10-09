# Community showcase investigation — 2026-10-10

This is dated verification evidence, not a new source-of-truth registry.

## Creation and disappearance

Canonical baseline: `d065a3443c3145c85579f1202a5acf546bfbb905`.
The live frontend was independently resolved to
`76aa9b98661414f3132c9f0796b136505a68f710`, Vercel deployment
`dpl_FPLKtQpZV3TYdXijYjuB8arTq6Wk`.
The qualified Convex production selector resolves to `mellow-ermine-742`.

Read-only inventory found exactly one `communitySettings` document:
`md789tchnzss0esc7scvd2hkms89p8rr`. Fresh authenticated admin query and
hard refresh returned the same four showcase IDs. The current new inactive
showcase is `c4c51764-e9fc-46b4-b00a-fce0a5b18161`, created at
1791574121268. Its successful create log and subsequent query notifications
match that creation timestamp. No duplicate singleton was found, and this
record did not disappear during the investigation.

Earlier production history contains a successful create, followed by an
explicit successful `community:deleteChampionShowcaseSlide`, before the
earlier three-row readback. Logs do not contain its target ID or actor;
attribution to the previously missing row is **not proven**. No automatic
array-overwrite or normalization-drop failure was reproduced. Create, read,
update, reorder and delete use the same singleton lookup. Read normalization
retains inactive and image-missing entries; reorder retains unlisted IDs.

No production showcase was created or deleted by this investigation.

## First reproduced failure

On the live frontend, a monitored `focus` event was followed about 42ms later
by removal of the exact new-showcase file input. The replacement input had
the same slide props but a different DOM identity. An earlier monitored
picker attempt lost its marked label before file selection; no upload URL
or storage mutation ran in that attempt.

`useAdminSessionLifecycle` increments its recovery revision when browser
focus returns. `AdminShell` keyed its entire frame by that revision, remounting
all feature children and detaching the file picker input. Deterministic tests
reproduced the loss of selection, drafts and pending uploads before the fix.
This affects existing as well as new showcases when focus causes a remount;
there is no separate broken new-record persistence path in this reproduction.

Git locates introduction of both the focus revision and whole-shell revision
key at `a98bdf386710297945273ab7882cefdede5a1634`. The architecture extraction
retained that behavior. The reproduced failure belongs to the frontend shell,
not Convex persistence. No causal connection to the homepage redesign or
Hermes changes was established.

## Scoped fix and isolated regression

Feature identity now follows the actual admin session token. Recovery revisions
restart the header and notification reads and retry a failed capability boundary
without remounting healthy inputs. Session changes, expiry and revoked access
still remove the old protected editor.

Regression coverage includes existing/new desktop and mobile pickers, focus,
visibility resume, online recovery, pending upload, same-file reselection,
session change/expiry/revocation, capability query recovery, and a real isolated
Convex create → subscription → upload → exact-ID persistence → fresh read →
remounted render flow. Three sequential creations retain distinct IDs. Concurrent
top-level create/update/reorder/toggle/base-settings calls preserve the singleton,
all new IDs and the protected original image in either commit order. The test
database serializes top-level transactions; it does not simulate production OCC
conflicts. The HTTP storage transport is isolated; storage records and registered
Convex mutations run against the test database.

## Authenticated runtime proof before deployment

The corrected candidate used the existing authorized admin session and actual
production Convex. One desktop upload to the already-created inactive new row
used `S3 WINNER.png` (image/png, 2,929,251 bytes). Browser evidence captured:

1. File change on exactly `c4c51764-e9fc-46b4-b00a-fce0a5b18161`.
2. Validation and signed upload URL mutation success.
3. Storage POST to `mellow-ermine-742.convex.cloud`, HTTP 200.
4. Storage ID received; update mutation targeted that same row and succeeded.
5. Authenticated readback: same singleton, four rows, image present on target.
6. Candidate hard refresh: image rendered at 1672×941.
7. Live production page hard refresh: same new image rendered at 1672×941.

All original slide timestamps and image URLs remained unchanged. The protected
Season 3 row `ab302f57-fa6a-46a2-af04-2be017d28ef0` retained its image and rendered
at 1672×941. The new row remains inactive. No member/tournament data or
operational toggles/jobs were changed.

This proves candidate upload against production storage and live-page readback.
It does **not** prove that the production frontend contains the corrected picker;
that requires deployment and post-deployment verification.

## Gates and environment distinctions

- Full unit/integration suite: 355 files, 4,054 tests pass.
- Focused Community/upload suite: 42 tests pass.
- Tournament projection/readiness/mode plus architecture: 74 tests pass.
- Typecheck and Convex reference checks: pass (183 anyApi, 18 Landing references).
- Production-targeted build and 184-file public artifact contract: pass.
- Stable route catalog: 29 files pass.
- Public visual: desktop 0.045%, mobile 0.000%; six responsive widths pass.
- Profile responsive fixture: five widths pass.
- Hermes build/visual isolation: pass.
- Production-key localhost smoke: four auth lifecycle routes fail because Clerk
  explicitly forbids that origin. No authentication setting was weakened.
- Existing staging Clerk development configuration was verified and used only
  for local QA. The built candidate, served with the existing Vercel headers and
  SPA rewrites, passes all 49 unchanged route smoke checks, including auth
  terminal states and service-worker registration. No authentication is mocked.
- A separate read-only smoke of the unchanged live site found an injected
  Cloudflare analytics beacon blocked by its CSP and React hydration errors on
  two room URLs. These findings precede any deployment of this patch.
- Production function metadata lacks `roomTournamentSummary.getForRoom` and
  `tournamentParticipation.listMyActiveTournamentParticipations`. The broader
  candidate needs compatible backend deployment before frontend deployment.

The Community repair itself changes no Convex API, schema or storage contract.
Production status remains pending deployment proof of the corrected frontend.

## Backend and deployed preview checkpoint

Compatible Convex deployment completed on `mellow-ermine-742`. Post-deployment
metadata contains 471 functions: all 468 previous names, function types and argument
validators are unchanged. The three additions are `memberDatabase.markMemberImportFailed`,
`roomTournamentSummary.getForRoom` and
`tournamentParticipation.listMyActiveTournamentParticipations`. The schema extension
is optional roster role snapshots; no indexes or existing records were removed or migrated.
An actual production Clerk member session successfully called the new participation
query (HTTP 200, empty active list). This member does not exercise assigned-team UI.

The deployed preview at commit `3f2912873a45270b2fa3ca08eea419a3d7da966a`,
deployment `dpl_F7XceGmrw8WSGQdrkxhh4et32LKS`, uses the staging Clerk public key
and production Convex for read-only QA. Authenticated Dashboard, Tournament Management,
Team Management and Hermes readback passed. Community showed the same four images,
and the target input remained connected after focus recovery.

Deployed route smoke passed 47 of 49 routes, with React hydration error 418 on
`/room/__route_smoke_invalid__` and `/room/turney17agus`. HTTP inspection proved that
Edge middleware returned prerendered homepage body on those routes, instead of SPA
startup body. Local static smoke does not run Edge middleware. The minimal repair
changes only its two HTML fetch paths to `/_shell.html`, retaining metadata logic,
queries and cache policy. Seven isolated middleware regressions reproduced five
failures before the repair and then passed; the SEO contract also passed. Main remains
unadvanced pending full gates and deployed verification of this additional repair.

The updated preview `dpl_6vDdcZwjbdvZq2pmg4fKbmTVuGGu` at `9bccfab` serves SPA
startup body on both room URLs, preserves room metadata and still prerenders the homepage.
Its first smoke run observed an empty first-navigation document at `/`; all subsequent
routes were clean. A full recheck passed all 49 unchanged routes. Authenticated Community
readback rendered all four images without errors.

A clean release run also caught a visual capture before live statistics and two team
logos loaded (0.518% difference). The existing screenshot showed dashes where the baseline
had populated metrics. The harness now waits explicitly for statistics and canonical
logo images; a regression pins those readiness transitions. No application or golden
image changed. The unchanged visual contract then passed at desktop 0.028% and mobile
0.148%, including all six responsive widths.
