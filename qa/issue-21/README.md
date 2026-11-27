# Landing issue 21 verification

Status: the implementation checkpoint is verified. Final deployment identity and live verification are recorded in `/Users/masjak/qa/issue-21-production-release.md` and PR #22.

## Scope and authority

- Baseline: live production `0394a83e4a4ace341426b0f6c8d8bf662fa804e2`, Vercel
  `dpl_4nj1CvQ5HxfkwUz2AvB6LJBFG4dp`. This is the rollback reference.
- Authenticated native Middle V02 inspected through Pen MCP: Gallery `rxYu9`,
  `S7yH8`, `cuD9C`, `TymLC`, `AEO5j`; Champions `SiKbc`; Reviews `pUI0r`,
  mobile `MrDJt` in `l064k`. Native member V01.3 `ibCf3`, `v1bm9`, `j2mXhj`
  verifies Season 1 Push Rank RT, Season 2 Kredit Immortal, Season 3 Kerja Bakti Turtle.
- Latest owner overrides: fullscreen Gallery and Champions, chronological Champions,
  automatic Reviews, no visible standalone pause button. No newer Testimonials
  composition was present. Native exports and same-content comparison: `compare.html`.
- Owner explicitly chose to skip sourcing unavailable Gallery photos. Production
  remains a full-viewport honest empty state with natural exit, without fake records.

## Changes and verified boundaries

`useStoryScroll` shares the Gallery's reversible count-based geometry with Champions.
Each actual story receives a viewport of travel including the final hold. Manual
selection rebases physical progress. Reduced motion and oversized stages remain in
normal flow; wheel/touch/keyboard input is never captured. Adjacent images preload.
All three authentic Champions remain available when CMS provides only one season;
published same-season artwork takes priority. Native artwork panel is preserved.

Reviews keeps native type, spacing, quote geometry and 180ms crossfade; dot selection
no longer creates a permanent pause. Resting pointer does not stop rotation. Focus,
visibility and reduced motion remain respected. The accessible stop/resume button
appears on keyboard focus only. Stable pagination slots preserve keyboard navigation
through all 20 reviews. Deferred data arrival now registers visibility observation.

The owner authorized a minimal public RPC definition correction. Applied migration:
`20261127064200_plp_public_review_avatar_projection.sql`. The exact author ID joins
remain server-side. Public payload has the same 20 authors, texts, order and fields
plus `avatarUrl`; the read-only candidate comparison confirmed exact equivalence
when the added field is removed. Only public HTTPS Clerk references pass. No RLS,
Clerk or R2 configuration was changed. `review-avatar-rollback.sql` retains the
previous RPC definition. Baseline/after security advisory categories and counts are
unchanged; the two anonymous public SECURITY DEFINER RPCs are intentional existing
endpoints, not new grants to private tables.

Media: 19 of 20 author avatar references return HTTP 200 image content. @natalation19
returns HTTP 415, “Source URL did not resolve to a supported image type,” including
with browser Accept headers. Initials remain the intentional genuine-failure fallback.
See `avatar-media.json`; no avatar is associated using display-name guesses.

An owner-approved test-only Date.now mock fixes an unrelated scheduler fixture whose
hard-coded 05:02 tick had fallen behind the real clock. Runtime scheduler is unchanged.

## Verification ledger

- PASS: focused red→green tests for manual autoplay recovery, deferred visibility,
  pointer rest, three seasons, partial CMS, invalid manual selection, reverse holds,
  short-screen escape, stable Champions focus all-review keyboard traversal, and late published Champions artwork without losing the selected season.
- PASS: final clean-environment full serial suite: 4,611 tests / 447 files.
  Earlier production-env-induced admin mock failures and parallel worker timeouts
  are retained in local logs; no admin production source, assertion or timeout was changed.
- PASS: typecheck / Convex-reference contract and scoped ESLint at that checkpoint.
- PASS: production build and built public artifact contract.
- PASS: existing protected visual baselines, desktop 0.000% / mobile 0.146% differences,
  with no baseline updates; all seven viewport layout assertions pass.
- PASS: isolated route smoke 50/50, hydration 50/50, runtime errors 0,
  unexpected external attempts 0. This does not claim authenticated backend E2E.
- Browser normal/reduced matrix: original run `browser/results.json`, 41/42 clean.
  Earlier Firefox 375 cold scroll failures are retained under `browser-r3`–`browser-r5`.
  Focused diagnostic `firefox-diagnostic.json` traverses every hold and reverse state;
  same active-slide assertions passed in `browser-r6` and three consecutive fresh
  Firefox 375px contexts in `browser-r7`. Actual CDP touch visited all three Gallery
  and Champions slides and reversed to the first (`touch-results.json`, movie
  under `browser-touch/`). The delayed first Firefox
  window is not labeled a proven application root cause. Final production evidence
  must independently pass before completion.
- Desktop/mobile movies: `browser/` and `browser-r5/` include entry, each hold,
  release, reverse, three automatic review transitions, manual navigation and resume.
  QA Gallery movies explicitly show synthetic QA-only images; Champions artwork
  and reviews are authentic. These directories are local evidence, excluded from Git.

## Release ledger

Preview: https://teamsplitterplp-f9hxvb4vd-masjaaks-projects.vercel.app (protected),
source `e6a01d1ed9f2b5a20ffb08094cf19840d5716980`, PR #22.
All ten canonical release gates passed on that implementation commit. The final
QA-harness commit is verified again through the canonical pipeline before release.
The first Preview warm-cache checker moved to Reviews before hydration completed;
its captured timeout shows Closing/offscreen, where autoplay correctly pauses.
The corrected checker waits for data/fonts/pinned geometry, then asserts visible
eligible reviews before testing progression. Protected Preview manifest requests
are relayed through the actual authenticated cookie jar: the server returns the
original HTTP 200 manifest bytes; no app response is mocked and protection remains
on. Original Preview failures are preserved under `browser-preview/` and
`browser-preview-r2/`. WebKit's protected-manifest worker requests bypassed routing;
functional Preview verification uses real headless browsers, with service workers
blocked only for protected Preview contexts. Production contexts allow workers and
perform no response routing. As [Playwright documents](https://playwright.dev/docs/api/class-browsercontext#browser-context-route),
routing disables HTTP cache, so the protected Preview check establishes reload
behavior; real cache behavior is verified on the public production origin.
Final Preview results are under `browser-preview-final/`.
Final production URL, commit/deployment identity, rollback reference and real
post-release movies are recorded in the final release report linked above.
Protected Hero/Hall/portal, Community, Activity, Map, Merch, Closing and Footer source
remain untouched. No backend migration, private-profile projection or fake CMS content
is included beyond the separately authorized one-field avatar RPC correction.

Tablet containment regression: actual 768px inspection found the responsive image
keeping its auto height inside a smaller fullscreen panel and extending into copy.
The browser assertion failed before the fix (`browser-artwork-red`) and passes in
all three engines in normal/reduced motion (`browser-artwork-green`). The correction
only bounds picture/image height to the existing panel; desktop/mobile visual
treatment and all application/data logic are unchanged.
