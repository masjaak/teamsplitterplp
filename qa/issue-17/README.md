# Issue 17 — native Pen and production motion correction

Source: https://github.com/masjaak/teamsplitterplp/issues/17. The isolated frontend branch starts at the actual production revision `993276f2f76e7e95e50806e7a5f0be6d4ed47d0c`.

Production advanced during verification to runtime release `27f2fc0` (`dpl_4BEWC6FS1eGr37rXrX8rPKBQ3cJG`); canonical `84e1c29` adds release notes only. Uploaded runtime-file hashes and the deployment record corroborate this source. That already-live baseline is carried forward into this hotfix; the PR diff against it remains frontend/QA only. No backend or migration changes are introduced by the hotfix.

## Authoritative references

Read the actual documents through the authenticated Pen.dev MCP, without changing approved design frames:

- `PLP V06.1.pen`: `sX9TQ`, `G3ysfz`, `zW84n`, `EDlxO`, `jtCCW`, `e8yi6X`, `o1uGc9`, `SnYQg`.
- `PLP-Landing-Middle-Sections-V02.pen`: portal `C263QX`, `pBUbo`, `ypJ0y`, `HSqTJ`, `f83ahb`; Gallery `rxYu9`, `S7yH8`, `cuD9C`, `TymLC`, `AEO5j`; Champions `SiKbc`; reviews `pUI0r`; complete responsive flows `zuN3r`, `SVoRo`, `l064k`, including `lxozK`, `xK47E`, `z71lwW`, `MrDJt`.
- Read and opened the approved `plp-motion-lab-v06.3-G` runtime in a real browser. The owner explicitly selected preservation of its V3 scene, rather than restoring the older six-emblem storyboard model.
- The owner's full-viewport Gallery revision supersedes the old inset Gallery drawings.

Native exports, actual browser captures, and videos remain local under this directory's ignored artifact folders. `compare.html` displays native and browser captures side by side. They are not self-generated acceptance baselines.

## Reproduced root cause

Actual production WebKit, cold cache, normal motion: a WebGL2 context was available, but the 12-second application deadline cancelled the model requests with `fallbackReason=load-timeout`. Hero height changed from 2,790px to 1,109px and Community portal progress changed to 1.0. A separate Chromium recording with a controlled 15-second model delay reproduced the same failure.

The portal also reserved/enabled scroll geometry based on readiness, scroll position, fallback, and viewport height. Readiness could therefore change document geometry. The visual timeline froze while models loaded, and fallback CSS collapsed the reserved Hero range.

The correction removes the blanket deadline rather than extending it, starts model requests alongside renderer-module imports, records network/decode/shader/texture/first-render phases, and keeps real asset/GPU errors observable. Browsers without bandwidth information use the already approved complete mobile V3 model. This saves 5,222,504 transfer bytes compared with selecting the desktop Hall on an unknown connection. The trophy, flag, team identity pool, and interactive renderer remain present. All existing GLBs and the authentic Season 3 artwork are unchanged; see `asset-preservation.json`.

One scroll timeline now reserves the same scene ranges during loading, readiness, fallback, and short-viewport use. Only reduced motion switches to the approved normal-flow static presentation. No competing controller was introduced.

The changed runtime modules have a release query version so an existing stale-while-revalidate service worker cannot mix an old renderer with the new prefetch contract. Service-worker behavior itself is unchanged.

The verified `0c8c6fc` production release was later replaced by the member-launch deployment `ba11420`. The forward candidate preserves those already-live member/SW fixes and restores the Landing correction. Its `motion-17-r2` module and review-font URLs avoid reusing cache entries populated with older files or HTML font responses during that interval. The live font URL was confirmed to return HTML under the overwritten deployment. A real production browser cache was primed with those older versioned modules and HTML font responses; the upgrade regression failed before the forward change. Clerk/CDN startup findings remain separately reported, as explicitly selected by the owner.

A browser regression also reproduced a normal→reduced→normal failure: the abort disposed the canvas, but restoration reused its disposed scene reference and the static poster retained ready-state opacity. Preference changes now clear the disposed owner, expose the approved poster, and initialize a fresh scene on restoration. Abort checkpoints prevent superseded model/logo continuations from publishing stale scene data. The browser matrix includes this lifecycle transition.

## Native middle-section corrections

- Empty Gallery keeps full viewport geometry and the upper-left heading/clear selector, without the short dark watermark panel. It has no artificial scroll trap. The five-story QA specimen checks sequential selection, sticky stage, reverse traversal, no bottom caption, and natural release.
- Published and verified-fallback Champions use one rendering path and the same native artwork stage. Authentic Season 3 artwork remains unchanged. A current-result selector is shown without inventing additional achievements.
- Reviews keep all authentic records, autoplay, pause, and manual navigation. The native catalog face is self-hosted for the quotation; the Hero font is untouched. Quote width, surface padding, author/avatar typography, controls, and responsive wrapping follow the native frame.

Native bounds used by `capture-parity.mjs`:

| Width | Review surface | Quote height | Champions artwork stage |
|---|---|---|---|
| 1440 | 1280 × 532 | 192 | 784 × 601 |
| 768 | 688 × 493 | 153 | 688 × 401.2343 |
| 390 | 342 × 445 | 185 | 342 × 206.4857 |

Browser line boxes retain fractional pixels while Pen rounds them; the measured review differences are under 2px. Artwork-stage differences are under 1px. The same authentic Omoiyari text is used for comparison. Desktop text wraps naturally with balanced lines because the public record does not contain the drawing's hard line breaks.

## Public data boundary

`public-contract.json` records the actual public summary fields: 20 reviews, public counts, and tournaments; there are no Gallery photography/story fields. No private member photographs were enumerated, fabricated, or published. The integration owner must supply an authorized public Gallery projection and its adapter before real member stories can appear. This hotfix does not implement that backend/migration work.

QA-only story illustrations and native quote specimens are served by the separate local QA server and excluded from deployments by the existing `qa/` ignore rule. No production fixture switch was added.

## Verification

- Regression tests failed before implementation for readiness-dependent geometry, loading-frozen progress, inconsistent Champion paths, and unknown-bandwidth model selection.
- Full precommit suite: 4,455 tests across 416 files passed; typecheck/API contracts passed; production build passed; isolated route smoke hydrated 50/50 routes with zero runtime errors or unexpected external attempts.
- Local production-build Hall matrix: 24/24 cases passed across actual Chromium, WebKit, and Firefox, covering cold/warm cache, delayed models plus fast scroll, slow scroll, 600px-high laptop viewport, mobile/touch, reduced motion, and genuine model failure.
- Hall assertions require all three loaded models, rendered geometry, visible trophy lighting, flag presence, changing camera/trophy progress, rotating team emblems, a full Hall hold before Community, stable height, and reverse progress. One canvas alone is not a pass condition.
- Actual recordings and per-case diagnostics are in `matrix/`. The initial stale-preview-server failure is an environment failure: the server held an obsolete shell after rebuilding. It was restarted and the complete matrix rerun.
- Gallery recordings are in `gallery-matrix/`. A WebKit mobile end-of-document remainder of 0.89px was measured; the final release assertion permits at most one CSS pixel and requires the next section to reach the same viewport boundary.
- The incoming live runtime added `getRuntimeClient` to RootApp but omitted the corresponding offline fixture export. A one-line alias in the existing frontend fixture restores the current client interface; its regression failed before the alias was added. No runtime/backend implementation was modified for this compatibility fix.
- The private Preview has a pre-existing anonymous-manifest boundary: authenticated Preview returns 200, anonymous Preview redirects with 302, and public Production returns 200. WebKit can report this as a service-worker manifest load error after reload. The root manifest declaration is unchanged; raw diagnostics retain these protection-only errors separately from Landing/WebGL failures. Public production verification must not apply that Preview-only exception.

Deployed Preview checks, canonical release gates, and actual production checks must pass before final completion. Production rollout preserves the concurrent migration checkout and deploys only this isolated frontend source, as explicitly approved by the owner.
