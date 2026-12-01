# Admin portal styling — Release C continuation, 2026-12-01

## Reproduction
Authenticated production Admin navigation drawer uses a Radix portal outside
.plp-admin. Computed interface font is Instrument Sans and --surface is #faf9f5,
while the approved V01.1 mapping requires PLP Member Interface and #fdfcf9.
No data mutation was used to reproduce.

## Correction
Share the existing Admin palette/type declaration with portalled dialog,
alertdialog, menu and listbox roles only while an Admin shell is mounted.
Share heading typography with dialog/alertdialog headings. No global UI
component, API, workflow or Hermes change.

Source authority: PLP-Admin-Dashboard-V01.1.pen and
ADMIN-V01.1-DESIGN-SYSTEM-SYNC.md in the supplied design directory.

## Tests and candidate preview
New portal boundary contract failed before correction and passed afterward.
Focused suite: 7 files / 37 tests PASS.
Release check: steps 1–9 PASS, 525 files / 5145 tests; step 10 correctly rejected
the uncommitted worktree. Final clean gate and deployment still pending.

candidate-metrics.json records actual responsive widths with the candidate CSS
transiently applied to the real read-only Admin drawer: correct font/surface,
no overflow at 1440,1024,768,390,360,320. Candidate 390 screenshot inspected.
Preview styling was removed afterward. This is not deployed production evidence.

## Operational acceptance
Existing saved Admin login works. Overview and tournament list render.
admin-idle-performance.json is a read-only idle sample (not load testing):
5 runtime requests over 36.3 seconds, 105–118 ms durations, no HTTP errors.
Do not compare directly with older samples of different routes/windows.

## Remaining
Full workspace/dialog reference coverage and authenticated multi-member DEV
journeys remain open. Physical mobile/PWA/notification delivery not verified.
Hermes is outside this continuation per owner instruction and remains unchanged.


## Schedule workspace continuation
Native schedule frames XWVfJ / UzlTI / Q2pnba and BTKX2 / FBN2t / aFSfM
specify a focused 440px desktop drawer and full-width phone editor.
ManualMatchSchedule now exposes that editor from each existing match row.
Planner replacement intent remains in the row; timezone and persistence APIs
are unchanged. Published-update consequence is disclosed.
Closed/editing/previewing/reviewed/saving transitions are covered by the new
mounted regression fixture, including rejected requests, conflict blocking,
non-playable/read-only admission and pending-close guards.

Actual component fixture: six exact widths, zero overflow/page errors,
26px display heading, 48px controls, native paper surface, 440px desktop drawer.
Conflict blocks save and rejected save retains the draft. Screenshots inspected
at 390; schedule-metrics.json records measured results.
Reproduce with Vite on port 4185 using vite.config.mjs, then check-schedule.mjs.
These are isolated mocked persistence fixtures, not live tournament edits.

## Authenticated DEV squad acceptance
dev-squad-acceptance.txt: 14/14 authenticated API checks PASS on DEV
rlbyswuwtbhssbicgeao. Includes real PNG upload, invitation/response privacy,
cross-squad conflict, replacement, approval/participant creation and member
readback, role-bearing Inbox detail, and cleanup (zero run-marked documents).
No production event mutation. This is API acceptance, not a browser UI journey
or physical-device push test.

The old harness omitted current profile consent/eligibility/MLBB inputs,
used a rate-limited email verification flow, read full notification bodies from
the list projection, and deleted an admin before its FK children. Regression
coverage precedes these corrections. Synthetic accounts now use test-only
Backend API provisioning and single-use sign-in tickets; cleanup is scoped to
successfully created identities and the unique temporary admin.
No application authorization or validation was relaxed.
