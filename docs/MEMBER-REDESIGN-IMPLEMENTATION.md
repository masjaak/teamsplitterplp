# Member redesign implementation log

Task `PLP-MEMBER-APP-REDESIGN-V01`. Branch `redesign/member-app-v01`, worktree
`/Users/masjak/Developer/teamsplitterplp-member-redesign`, based on local `production/plp-canonical` `96be682`.
Mapping and deviations: `docs/MEMBER-DESIGN-MAPPING.md`.

## Preflight (2026-11-27)
- Hotfixes `85620dc 3ab8435 ba11420 dcdf26b`: all ancestors of `96be682` (verified with `git merge-base --is-ancestor`).
- Local canonical is **19 commits ahead of `origin/production/plp-canonical`, 0 behind**. Remote is stale; not pushed or reset by this workstream.
- Canonical worktree had no uncommitted changes.

## Batch 1 — design extraction / baseline
- Done: tokens, frame inventory, frame→route map, missing-frame inventory (see mapping doc).
- Not done: Pencil MCP connection (none available), fresh screenshots of the current app, authenticated performance baseline.

## Batch 2 — tokens + shell (DESIGN-03 partial, DESIGN-04 partial)
- `src/styles/member-redesign.css`: Pen variables as `--m-*` tokens; header, desktop nav, mobile nav, icon button, focus ring, gutters, reduced motion. Scoped under `body .plp-app-shell` (landing/admin unaffected; asserted by test).
- `MobileShell.tsx`: removed `PLP / ONLINE` marker (no frame), 32px logo, selected indicator bar on the active mobile item. Pending-review tab set unchanged.
- Tests: `src/styles/member-redesign.test.ts` (new, written first, red→green); `MobileShell.responsive.test.ts`, `visual-system.test.ts` updated for the intentional changes. Full suite 4621/4621, `tsc` clean, `npm run build` ok.
- Not verified: rendered screenshots against Pen frames (member routes require a signed-in Clerk session).

## Next
Home (`/home`) from Gux6j/OGo6M, then Passport/Edit, then remaining screens per mapping. Auth/onboarding wait for owner decision on missing frames.

## Owner decisions (2026-11-27, continuation prompt)
- Screens without frames (sign-in/up, callback, app-launch, complete-profile, merch, tournament, bracket, members): **extend V01.3 design system**, documented as extensions.
- Icons: **Phosphor** (`@phosphor-icons/react`) in the member interface only; lucide stays for landing/admin.
- **Akun** button: implemented with Clerk `openUserProfile()` (same API ProfilePage already uses).
- Visual QA without auth: isolated harness `qa/member-redesign/` (own Vite root; aliases `convex/react` and `@clerk/tanstack-react-start` to synthetic fixtures; not in the app build). Final auth/security checks still need real authorized test identities.

## Batch A — shell verification (commit below)
- Harness: `npx vite --config qa/member-redesign/vite.config.ts` → http://localhost:5199/?state=verified|pending|loading&path=/home ; screenshots: `node qa/member-redesign/shoot.mjs`.
- Measured (verified + pending, widths 320/375/390/430/768/1024/1440): no horizontal overflow; header 65px mobile (Pen 64 + 1 rule), 81px desktop (Pen 80 + 1); mobile nav ≤1023, desktop nav ≥1024; pending-review shows only Home/Inbox/Profil; Akun desktop-only, click → `openUserProfile`; 0 console errors.
- Fixed: mobile nav item 61.5px → 56px (legacy `py-1.5` padding).
- Comparisons: `qa/member-redesign/shots/cmp-header-390.png`, `cmp-header-1440.png` (left Pen export, right implementation).
- Kept spec over export: active desktop item has the 2px bottom rule (`BRyiG` stroke); Akun renders as the `ZtxZk` secondary keycap (export shows text only).
- Bundle: shell entry chunk +15,971 B raw / +4,237 B gzip vs canonical `96be682` (Phosphor SSR icons carry all weights).
- Shared keycap button `.plp-m-btn` / `--secondary` (Pen Cbevr/ZtxZk: 48px face, hover accent, 1px press).
- Checks: 4624/4624 tests, typecheck, build, route-smoke 50/50.

## Batch B1 — Home (Pen Gux6j/K3v7N/iPcEU/SEfku/OGo6M)
- `HomeTab.tsx` recomposed: intro → events (wccE4) + champions (ibCf3) → Pengumuman PLP → Aktivitas Kamu (new, `playerHistory.getPlayerHistoryPage {limit:1}`) → Tetap terhubung. All prior queries kept; each section keeps its own retry boundary.
- `latestActivity.ts`: state table loading/empty/error/ready with tests; malformed payload → error, never "empty".
- Carousel: V01.3 timing 7s events / 9s champions (+2s), pager row under content, manual pick or keyboard Tab stops autoplay, hidden tab skips ticks, reduced motion jumps.
- Feedback pattern (`plp-m-feedback`, Pen a6cRM/YXS7Y/kdmxX/z4IFx) used for section errors, install prompt, push banner; push diagnostic pills → one metadata line.
- Shell: removed dead `plp-v2-header/desktop-nav/mobile-nav` CSS that forced a transparent active mobile item; app footer eD5RS at ≥768; badge uses `status/error`.
- Evidence: `qa/member-redesign/shots/cmp-home-{320,390,768,1440}.png` (left Pen V01.3 export, right harness). Widths 320–1440: no horizontal overflow, 0 console errors; states verified/empty/loading/pending captured.
- Checks: 4629 tests (1 flaky `convex/bracketAccess.integration.test.ts` passed on rerun), typecheck, build, route-smoke 50/50.
- Harness fixture images are copied from the design `assets/` folder and git-ignored: `cp …/plp-member-app-design-v01/assets/{charity-match,season-3-champion}-v011.png qa/member-redesign/fixtures/`.

## Batch B2 — Player Passport (Pen s63DSv/S6r1I, folio ITEeH/IJEaT) + edit entry
- `ProfilePage.tsx` view rebuilt: title + Edit Profil, status notices, inverse folio (Clerk avatar opens account modal, name, IGN, status line, rank/role/joined), Profil main fields, Partisipasi turnamen, private-account panel, review entry, Bantuan akun (member link, Lapor admin, Keluar). All mutations/logic unchanged.
- Edit mode: Pen "Kembali ke Passport" + header; ProfileForm restyled through the legacy class bridge (markup unchanged).
- Removed dead `profile-v2` dossier CSS (153 lines).
- Evidence: `qa/member-redesign/shots/cmp-profile-{390,1440}.png`. 320–1440 no overflow, 0 console errors.
- Checks: 4628/4628 tests, typecheck, build, route-smoke 50/50.

## Not done yet (next batches)
- Edit form fieldset layout + validation/failure/unsaved frames (a8UkbX, jixni, b7u1L/kPHzS).
- C: rooms, room detail, map, history, inbox, review/pending, auth-expired frames.
- D: sign-in/up, callback, app-launch, complete-profile, merch, tournament, bracket, members (extensions; use `plp-m-scope`).
- E/F: auth performance measurements, bundle/PWA work, authenticated + security regression (needs two authorized Clerk test identities).

## Batch B-FINAL (2026-11-27) — commit 23876f8
- B3 Profile Edit: Pen lJ4Qn/lSqpv layout; a8UkbX validation; jixni/WvDgz failure; b7u1L/zjcXW unsaved dialog (Batal, Kembali, nav links, beforeunload).
- Browser (harness, synthetic data): `node qa/member-redesign/shoot-edit.mjs 390 1440` → all 8 runs: no overflow, 0 console errors; validation focuses first invalid field; failure keeps values; dialog blocks nav and discards on confirm. Evidence `qa/member-redesign/shots/cmp-edit-{390,1440}.png`, `cmp-edit-validation-390.png`.
- Regression: 4627/4628 tests (only failure: `scripts/runtime/scheduler.test.ts` — pre-existing, stamps chained jobs with the real clock, fails on/after 2026-11-27; untouched by this branch), typecheck clean, build OK, route smoke 50/50, diff --check clean.
- B4 Home review: see MEMBER-DESIGN-MAPPING "Home discoverability".
- Next: Batch C (Rooms/Room detail, Map/History, Inbox/status, frame audit).

## Batches C + D (2026-11-27) — six parallel forks, integrated by coordinator
Commits: c0b2bf7 (scheduler test clock), ed698d0 (harness), 668abf2 (members), e3b0ab4 (tournament/bracket), b4fe3cf (map/history), c5007e3 (rooms), 39d8576 (inbox/status + MEMBER-FRAME-AUDIT.md), 40754fd (auth/onboarding), e6094fc (harness error mode).
- Harness: http://localhost:5199/?path=/__index lists every screen × state; `?state=error`, `?errorFn=mod:fn`, `?fail=1`. Auth screens also on 5198 (`vite.auth.config.ts`).
- Browser (synthetic only): every area captured at 320/390/768/1024/1440, no horizontal overflow, no app console errors outside intentional error states. Pen comparisons: cmp-rooms-*, cmp-map*/cmp-history*, cmp-inbox-error-390, cmp-status-review-390, cmp-edit-*.
- Profile Edit also verified at 320/768/1024 (two columns from 768; validation, failure, unsaved dialog).
- Scheduler test: cause confirmed — `runAfter` stamps jobs with real Date.now() while the test drove runTick with simulated 2026-11-27 times; production passes Date.now() to both. Fixed with vi.setSystemTime in the test only.
- Gate: 4632 tests (1 import-order assertion updated for area sheets, then green), typecheck clean, build OK, route smoke 50/50, diff --check clean, `check:public-visual` desktop/mobile diff 0.000% + homepage layouts 375–1920 pass.
- Not done: admin visual regression (no admin visual script exists), real Clerk rendering, authenticated checks (Batch F), Batch E perf.

## D-FINAL, E, F (2026-11-27)
Commits: 1b1f639 (room/bracket embeds), e44c54b (session ended state), f6ad0be (recovery, carets, title font, dead CSS),
c9242ee + d1988d4 (perf), 73878c7 (perf report), 6f119dc (sweep), ee8efd1 (smoke screenshots), b956037 (prettier on branch files),
c2840ee (merge canonical 56e8768).
- QA-01 sweep (`node qa/member-redesign/sweep.mjs`): 536 screen × state × width checks at 320/375/390/430/768/1024/1440/1920:
  0 horizontal overflow, 0 unexpected console errors, 0 controls under 24px tall. Synthetic fixtures only.
- Landing: `check:public-visual` desktop/mobile 0.000%, homepage layouts 375–1920 pass.
- Admin (fixture, not authenticated): route smoke captured 30 admin routes with the admin-shared files
  (PlpLoadingScreen, RouteErrorBoundary, BracketBoardNode/View, soft-select, styles.css) at ed698d0 vs HEAD →
  0.000% pixel difference on all 30. Clean-checkout builds of 96be682/ed698d0 fail the sandboxed prerender
  outside the main worktree, so the comparison swapped those files in place and restored them.
- QA-02 map: provider is CARTO `light_all`; CARTO now serves an "API KEY REQUIRED" watermark tile (HTTP 200)
  for every request incl. the production referer → public /distribution-map and member /map both affected.
  Resolved: replaced by OpenFreeMap (docs/MAP-PROVIDER.md). Privacy: member map renders city/province aggregates only (test-pinned).
- Gate after merge: 4651/4651 tests, typecheck clean, build OK, route smoke 50/50. Earlier full run had 3 load-timing
  failures in untouched admin/convex tests that pass in isolation (2/2 reruns).
- Lint: repo has ~2.1k pre-existing prettier errors in 284 files; branch-changed files formatted; 21 `no-explicit-any`
  remain in two tournament routes, unchanged from base.
- Not run (needs authorized identities): QA-03 authenticated regression, QA-04 MEMBER-SEC-001/002, MEMBER-QA-001,
  real Clerk render, PWA install/update on device.
