# Release C — current execution tracker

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


## CURRENT (2026-11-30 ~23:30 WIB) — deployed; read this before the older tables below

Runtime v28 + `dpl_BTaHuFmXd2toyQbM9NG1TDCjoHjF` (4f1b0ac). Squad approval P0 proven by the owner's own
production decisions. All 17 Admin page groups, Member Event Hub/cards, format matrix and acceptance
fixtures are deployed; the workstream and page tables below are historical. Open: authenticated E2E,
workspace dialog design coverage, measured performance under load. Details: top of `HANDOFF_CURRENT.md`.

## Recovered baseline

- Canonical checkout/branch: `teamsplitterplp-hermes-release`, `production/plp-canonical`.
- Initial local and remote canonical HEAD: `130162b3a4a3eaa32cc36e09ada5a7cd5cecae6a`.
- Initial worktree/index: clean; no untracked files or unpushed canonical commits.
- Remote default HEAD: `45319871e0a7046623ac2a795d5cf9174ae51b46`; do not overwrite main.
- Four existing stashes and other worktrees preserved. No reset, checkout or cleanup.
- Vercel inspected live: `dpl_GngTp7HKBT4R59jyDnnPHECasBSP`, Ready, production aliases correct.
- Squad logo fix preserved: `d9dbcfd` + generated runtime map `637c36c`; shared limit
  `convex/logo_rules.ts`, 2,097,152 bytes, PNG/JPEG/WebP. Authenticated member readback NOT RUN.
- Live database inspection: DEV summary reads `plp_runtime.documents`; PROD still reads
  the snapshot. CLI read-only role cannot execute the public RPC, but can inspect its definition.
- Production Admin saved login works (Superadmin). DEV member authentication NOT VERIFIED.
- Codebase Memory index is dated 2026-10-09, with gaps; current source is authoritative.
- Pencil MCP plan quota exhausted. Local V01.1 JSON and native PNG exports are available;
  original design documents are read-only.
- Concurrent session committed/pushed `32559f4` and `a0af323` after takeover, preserving
  runtime storage metadata compatibility (DEV v27, production pending). These changes
  were not authored by the Admin batch and were not reverted.
- Actual native inventory is **194** root frames, including **17 × 6 = 102** main
  page variants; `qa/release-c/design-inventory.json` records every root ID/name/width.
- Production binding placeholders could not be pulled from Vercel Secret variables.
  The public build bindings were instead read from the currently served public asset,
  validated against the production host/runtime/Clerk environment, and kept outside Git.
  No private server secret was extracted. The temporary Vercel environment download
  was removed; no credentials are recorded here.

## Acceptance and evidence

Each batch requires failing behavior tests before production edits, valid/invalid
state transitions where relevant, canonical persistence/readback, and appropriate
browser checks. Fixture evidence is never authenticated E2E. Public and historical
data, active Squad Clash and permissions must remain compatible.

| Workstream | Implementation | Automated QA | Browser QA | DEV | Production | Evidence |
|---|---|---|---|---|---|---|
| Registration mode correction (p5ju44) | owner decision: delete | n/a | verified | n/a | PURGED (owner-authorized) | handoff 2026-11-30 |
| Squad invitation system (main + substitute) | IMPLEMENTED | TESTED (rules 48, integration 19, UI 17) | NOT VERIFIED (authenticated multi-member) | DEPLOYED runtime | DEPLOYED runtime v17 + `dpl_5htu9in7` | `170554a`, `e38e7fe` |
| PIC management / finalize / admin review gate | IMPLEMENTED (finalize, replace, resend, readiness, admin counts) | TESTED | NOT VERIFIED | DEPLOYED | DEPLOYED | same |
| Automatic logo optimization (squad) | IMPLEMENTED | TESTED (guards, UI) | NOT VERIFIED on phone | — | DEPLOYED | `src/lib/compress-image.ts` |
| P0 DB connection management (pooler + point reads) | IMPLEMENTED 1112f3d | TESTED (4927, gates 10/10) | n/a | DEPLOYED + overlap test 2400/2400 | DEPLOYED runtime v25, 0 slot errors after 09:32Z | handoff 2026-11-30 P0 |
| Registration resilience (stale-while-error, draft, ID messages, debounce) | IMPLEMENTED ea27a3f+ | TESTED (focused) | NOT VERIFIED | runtime DEPLOYED | NOT DEPLOYED (next low-traffic window) | handoff 2026-11-30 P0 |
| Actual squad registration E2E | SCRIPT READY (+ Clerk Testing Token, 97b5938) | — | BLOCKED: owner fills DEV CLERK_SECRET_KEY in `.env.e2e.local` | BLOCKED | NOT VERIFIED | `scripts/runtime-squad-invitation-e2e.mjs` |
| Pending frontend batch (profile loader, Pengumuman) | IMPLEMENTED | 10/10 gates at e38e7fe | NOT VERIFIED in browser | — | DEPLOYED `dpl_5htu9in7` | handoff |
| Live statistics P0 | IMPLEMENTED | TESTED (4856 + all ten release gates) | VERIFIED RPC/About/Landing consumer | VERIFIED definition | VERIFIED | `qa/release-c/p0-production/verification.json` |
| Existing squad logo fix | IMPLEMENTED | NOT STARTED (fresh run) | NOT STARTED (member readback) | DEPLOYED (handoff) | DEPLOYED, frontend confirmed | `d9dbcfd`, handoff |
| Admin design pages/dialogs | IN PROGRESS | TESTED (Tim/review and palette) | TESTED (two component fixtures) | NOT STARTED | overview/shell deployed | matrix below |
| Member Event Hub | IMPLEMENTED (`src/features/event-hub`, `/room/$roomCode`) | TESTED (context fixture 17 states + journeys; hub 6; convex `memberEventHub` 10) | TESTED fixtures 1440/390/360/320, overflow 0; authenticated NOT RUN | NOT DEPLOYED (new module `memberEventHub`) | NOT DEPLOYED | `qa/release-c/member-event-hub/` |
| Player Cards | IMPLEMENTED | TESTED (`cards.test.tsx`) | TESTED (hub fixtures) | NOT DEPLOYED | NOT DEPLOYED | `src/features/event-hub/cards` |
| Squad Cards | IMPLEMENTED | TESTED (`cards.test.tsx`) | TESTED (hub fixtures) | NOT DEPLOYED | NOT DEPLOYED | `src/features/event-hub/cards` |
| Match Cards | IMPLEMENTED | TESTED (`cards.test.tsx`) | TESTED (hub fixtures) | NOT DEPLOYED | NOT DEPLOYED | `src/features/event-hub/cards` |
| Event Cards | IMPLEMENTED (room header) | TESTED (`cards.test.tsx`) | TESTED (hub fixtures) | NOT DEPLOYED | NOT DEPLOYED | `src/features/event-hub/cards` |
| Team logo upload | IMPLEMENTED | TESTED (publish + updateTeamDetails) | NOT STARTED | DEPLOYED | DEPLOYED runtime v23 + `dpl_HCtYFa4v` | draft logoStorageId -> catalogIdentity.logoSrc |
| Team Splitter regression | IMPLEMENTED (existing draft) | NOT STARTED (fresh run) | NOT STARTED | DEPLOYED (handoff) | DEPLOYED (handoff) | `a33e9ba`, `team_draft_rules.ts` |
| Bracket integration | IN PROGRESS | NOT STARTED (fresh run) | NOT STARTED | NOT STARTED | existing engine deployed | canonical stage/match records |
| Format compatibility | IMPLEMENTED | all six formats full playthrough (RR->DE added) | NOT STARTED | NOT STARTED | six formats exposed | expand 6 × registration/mode |
| Additional justified presets | NOT STARTED | NOT STARTED | NOT STARTED | NOT STARTED | Squad Clash exists | optional only if justified |
| Notifications (completion, group, schedule, cancellation) | IMPLEMENTED (lifecycle batch) | TESTED (transition table 11 + integration 5) | n/a | NOT DEPLOYED | completion deployed v23; group/schedule/cancel pending runtime window | `convex/room_lifecycle_notices.test.ts` |
| Legacy cleanup / event purge | IMPLEMENTED | TESTED (event_purge 7, roomSelection 4, gates 10/10) | VERIFIED (PROD admin UI) | DEPLOYED | DEPLOYED runtime v19 + `dpl_61inLJpD`; 11 events purged, c4g5jm archived | handoff 2026-11-30 |
| Dummy isolation | IN PROGRESS | NOT STARTED (fresh run) | NOT STARTED | NOT STARTED | C3/C4 deployed | direct-link policy still needs audit |
| Acceptance A | NOT STARTED | NOT STARTED | NOT STARTED | NOT STARTED | NOT STARTED | isolated DEV only |
| Acceptance B | NOT STARTED | NOT STARTED | NOT STARTED | NOT STARTED | NOT STARTED | isolated DEV only |
| Final production release | IN PROGRESS | IN PROGRESS | NOT STARTED | NOT STARTED | NOT STARTED | mandatory release gates |

## Admin design-to-route mapping

Source: `~/Documents/PAKLOGINPAK/plp-admin-dashboard-design-v01/PLP-Admin-Dashboard-V01.1.pen`.
17 main page groups; native variants are 1440, 1024, 768, 390, 360, 320. 1920 is
an additional runtime requirement. Tournament detail frames add workspace states,
not fake routes. All rows require page content implementation, not just shell tokens.

| Page group | Route | Pencil frame (1440) | Required changes | Implementation | Visual verification | Functional verification |
|---|---|---|---|---|---|---|
| Ringkasan | `/admin` | m0NmRR | existing overview; fresh comparison | IMPLEMENTED | NOT STARTED | Admin production read VERIFIED |
| Verifikasi member | `/admin/member-verification` | qo5IH | records/review workflows | NOT STARTED | NOT STARTED | NOT STARTED |
| Database member | `/admin/database-member` | mJSa0 | records/import | NOT STARTED | NOT STARTED | NOT STARTED |
| Player Badges | `/admin/player-badges` | PcFN5 | awards/editor | NOT STARTED | NOT STARTED | NOT STARTED |
| Turnamen/Event | `/admin/tournaments` | WUBX0 | compact event workflow | IN PROGRESS (existing) | NOT STARTED | NOT STARTED |
| Tim | `/admin/team-management`, `/admin/teams` | erBLG | catalog table/mobile records | IMPLEMENTED | TESTED (six measured fixture widths) | TESTED (mounted command/readback tests); authenticated writes NOT RUN |
| Bracket Match | `/admin/bracket-match` | gU0Df | shared tournament/board integration | NOT STARTED | NOT STARTED | NOT STARTED |
| Pengumuman | `/admin/announcements` | Y53W53, YluMy | composer/history/confirmation | IMPLEMENTED (isolated, not integrated) | TESTED seven fixture widths + dialog | TESTED cancellation/retry/self-test separation; live sends NOT RUN |
| Moderasi review | `/admin/review-approval` | HCVc6 | search/status, full text, role/actions | IMPLEMENTED | TESTED (six measured fixture widths) | TESTED (reactive states, search, action parity); authenticated writes NOT RUN |
| Inbox admin | `/admin/inbox` | qIJJa | inbox/detail | NOT STARTED | NOT STARTED | NOT STARTED |
| Community Settings | `/admin/community-settings` | m5ycuS | sectioned editors | NOT STARTED | NOT STARTED | NOT STARTED |
| Landing Assets | `/admin/landing-assets` | F9BJdH | publication editors | NOT STARTED | NOT STARTED | NOT STARTED |
| Merch | `/admin/merch` | QAK4M | catalog/media/variants | NOT STARTED | NOT STARTED | NOT STARTED |
| Hermes Ops | `/admin/hermes` | E55hGD | operational controls | NOT STARTED | NOT STARTED | NOT STARTED |
| Analytics | `/admin/analytics` | DUfiZ | census/publication | NOT STARTED | NOT STARTED | NOT STARTED |
| Backup Center | `/admin/backup` | QHDZN | backup/export/history | NOT STARTED | NOT STARTED | NOT STARTED |
| Kelola admin | `/admin/admins` | p8etf | access/capability editor | NOT STARTED | NOT STARTED | NOT STARTED |
| Tournament workspace | `/admin/tournaments/$tournamentId` | mvgRE, xp5Nd, FEWF6, fIxmk, n5AePV, iI8qv, ZL0oN | overview/participants/draft/format/matches/settings | IN PROGRESS (existing) | NOT STARTED | NOT STARTED |

Dialog coverage: IN PROGRESS. Broadcast review is implemented/tested in the isolated
next batch; it is not integrated or deployed. Remaining inventory includes manual approval, invitation review,
import validation, match result, champion editor, merch media/variants, broadcast,
admin capabilities, Hermes flags, event creation, move/swap, roster publication,
schedule, match detail, bracket publication/slot assignment, finalize/correction.
Proposed rank verification/model frames require product/implementation evaluation;
their presence alone does not authorize invented backend behavior.

## Admin batch evidence

- Checkpoint committed/pushed: `6731af1`. Canonical Preview now READY as
  `dpl_6yPaDTp99DSmGfchRnztdkdJGL1b`, with nine validated public DEV bindings scoped
  only to the canonical Preview branch. No production environment values changed.
- First final release:check passed steps 1–9 and FAILED the last guard: the exact
  `<CommunityEditorial />` marker rejected the already-existing `image` prop. Fix
  has red/green props, multiline, absent and lookalike regression cases. Guard/runner
  tests 31/31 and full suite 4856/4856 PASS; final clean gate pending. This was a harness failure,
  not a change to public UI or a waived guard.
- Test identity is DaddyMissWar. Owner screenshot confirms PRODUCTION `/home` in
  "PLP Release C squad upload", while the controlled acceptance space reaches
  Vercel SSO for the DEV preview. Correct DEV-space login is pending. No DEV member
  journey is claimed authenticated from the production screenshot.

- TDD RED: new Tim heading/column contract failed on old UI; new review search
  failed on old UI; browser and Vitest palette assertions failed on old tokens.
- GREEN: focused Admin tests 28/28; token/architecture/IA guard set 78/78.
- Full suite at the pre-token checkpoint: 4,851/4,851 PASS; stable batch 4,852/4,852 PASS.
- Typecheck + API contracts, local and production-bound builds PASS. Public artifact
  211 files PASS; public visual gate PASS (desktop 0.000%, mobile 0.146%). Final clean
  release gate pending; no frontend/runtime deployment performed by this batch.
- Offline route smoke 52/52, hydrated 52/52, runtime errors 0; this is not backend E2E.
- `qa/release-c/admin-teams/` and `admin-reviews/`: measured six widths (1920,1440,
  1024,768,390,320), zero overflow, exact V01.1 palette assertions. Tim production
  before captures are read-only and named by requested widths (actual CSS widths not
  recorded); after captures use synthetic component
  fixtures. Full-shell matching and authenticated writes remain NOT RUN.
- Review browser: text search excludes unmatched records; Approved (0) renders
  filtered-empty feedback; status dropdown opens, Escape closes. Role/approve/reject/
  block/visibility mutation behavior is covered by mounted tests, not production clicks.
- Intentional deviations: per-row catalog availability actions preserve the existing
  workflow; real logos/counts remain; review default is Semua; avatars/security/reasons/
  visibility controls remain. No fake bulk operation or static sample data is shipped.

## Latest P0 / next batch checkpoint

- P0 SQL applied once after all ten release gates PASS on 25012ac. Post-change public
  RPC equals authoritative SELECT; About visibly renders members 1002, active rooms
  5, seasons 10, cities 297 at inspection. Landing renders the live RPC review data;
  its approved composition has no visible aggregate-stat panel. Exact rollback and
  browser evidence: `qa/release-c/p0-production/`. No frontend/runtime deployment.
- DEV login now works in the acceptance space as daddymisswar. Authenticated profile
  query returns null; UI loader remained. Temporary instrumentation identified
  repeated signedUsers.upsertCurrentUserSeen writes; all diagnostics were removed.
- Isolated worktree `/private/tmp/plp-release-c-auth-seen`, branch
  `codex/release-c-auth-seen`, based on 25012ac: primitive tracking dependencies
  (TDD red -> 6/6, focused auth/runtime 99/99) and Pengumuman page/broadcast dialog
  (TDD red -> 3/3; announcement/architecture 59/59; final polish 53/53).
  Seven measured page/dialog widths have zero overflow. No real notification sent.
- Typecheck and DEV-bound build PASS there. A parallel full run hit two backend
  timeouts and was stopped; both suites then PASS 16/16 in isolation. Full serial
  rerun is IN PROGRESS. This worktree is uncommitted/unintegrated and has no Vercel
  project linkage. Loader resolution in an actual new Preview remains NOT VERIFIED.

## Squad submit P0 — 2026-11-30 (Claude Code)
- Root cause: runtime table-number registry missing `tournamentSquads` ("Unknown table").
- Fixed + guard test; release:check 10/10 at 32493e6; PROD plp-runtime v16, DEV v28.
- Codex auth-seen + Pengumuman batches integrated (255278e, 747513c); frontend not yet deployed.
- Open: authenticated E2E registration, image pipeline, team logos, remaining Admin pages,
  Event Hub/cards, formats, notifications, acceptance runs A/B.
