# Final Gallery and Reviews release

**PASS — the frontend corrections are deployed and verified. Gallery photography remains a separate missing production-content dependency.**

## Scope and source

- Production: https://www.pakloginpak.web.id/ redirects to https://pakloginpak.web.id/ .
- Focused implementation: `5dfec2b2e16af4cee4af0cfd74327ecfc12a659c`.
- PR: https://github.com/masjaak/teamsplitterplp/pull/23 (merged).
- Current merged canonical candidate: `e859488c1dc35891fb9d93f46e013a90e1dcbe17`. It also contains the concurrent member workstream already merged into the remote production branch. All ten mandatory gates pass independently for this merged commit: 4,662 tests / 452 files, typecheck/contracts, production build, 210-file artifact contract, unchanged desktop/mobile baselines (both 0.000%), build/visual isolation, route structure, 52/52 isolated route smoke, clean diff and canonical release guard. Log: `/private/tmp/plp-final-canonical-union-release.log`.
- Verified Preview: https://teamsplitterplp-1t9w2ppsl-masjaaks-projects.vercel.app / `dpl_6E6UpxG7JREZMXTzg4Rsz8PXY3CM`, built from `5dfec2b`, with Preview-only public staging bindings.
- Prior live/rollback reference: `c1191307eccf6123031e2f966d18a49023402858` / `dpl_6iRKxb9xoxcbQ3gjJ8xQThx5a5wP`.
- Canonical worktree: `/Users/masjak/Developer/teamsplitterplp-hermes-release`; branch `production/plp-canonical`; Vercel project `prj_q1DQnttZX1oNNRWi8UQlmuhRAZjZ`, team `team_E99dpe08xO9ya2nG299DLdit`.

## What changed and why

Reviews advanced automatically until a real pointer click on pagination left focus inside the carousel. The focus pause reason then remained active indefinitely. The production diagnosis recorded four automatic transitions followed by review 6 remaining selected eight seconds after the click. Pointer selection now clears only that transient focus reason and retains focus on the same control. Keyboard focus, explicit stop, hidden/offscreen state and reduced motion retain priority. A stable autoplay timeout reads the latest reviews through a ref, avoiding timer starvation from equivalent array/object rerenders. The existing seven-second interval, 180ms crossfade, typography, card, pagination and author mapping remain unchanged. The accessible stop/resume control appears only on keyboard focus.

Gallery restores the exact linked native document's three-slot navigation shell, typography and responsive thumbnail proportions inside the owner's fullscreen/glass/no-caption override. One published photograph remains in normal flow; zero records do not create artificial pinning. Shared `useStoryScroll`, `photoStoryProgress`, Champions, Hall, Activity and Closing runtime are unchanged by this hotfix.

Runtime files: `src/features/landing/EditorialReviews.tsx`, `LandingPhotoStories.tsx`, and Gallery-scoped rules in `landingEditorial.css`. Regression tests: `EditorialReviewLifecycle.test.tsx`, `LandingEditorial.test.tsx`. Native frame map and the QA fixture/recorders accompany them. No backend, schema, RLS, authentication, storage, API contract or dependency change belongs to the focused implementation commit.

## Native design evidence

Exact source: https://app.pen.dev/s/AvbgUZRrHe-cQowMPpu0r8GvVlZ_7ROJu0D_U9aEEt8 . Opened through the authenticated Pen application; native document `PLP REDESIGN WEB.pen` was inspected through MCP, including real node properties and metadata.

Gallery: `I3eD6A` (1920), `AybcX` (1440), `hScjU` (1024), `DKZGR` (768), `K5YB5` (390). Desktop stage `SE29q`, selector `BDgZK`; mobile stage `FUjTH`, selector `MywPH`. Scroll contract `pMBim`, handoff `Fs7Ap`, review crossfade contract `P5zYw`.

Extracted display type: Bricolage Grotesque 700, 80px desktop / 64px tablet / 46px mobile, line height 1.04, tracking -0.035em. Body: DM Sans, 18px desktop / 17px mobile. Desktop navigation: 320px column, 16px padding, 12px gaps, 104px items and 72px thumbnails; mobile uses three columns and 64px thumbnails.

- [Native/rendered comparison](/Users/masjak/Developer/teamsplitterplp-gallery-review-final/qa/final-gallery-review/compare.html).
- [Native desktop frame](/Users/masjak/Developer/teamsplitterplp-gallery-review-final/qa/final-gallery-review/native/AybcX.png).
- [Native mobile frame](/Users/masjak/Developer/teamsplitterplp-gallery-review-final/qa/final-gallery-review/native/K5YB5.png).
- [Rendered fullscreen desktop QA shell](/Users/masjak/Developer/teamsplitterplp-gallery-review-final/qa/final-gallery-review/final-local-chromium/gallery-no-preference-1440.png).
- [Rendered fullscreen mobile QA shell](/Users/masjak/Developer/teamsplitterplp-gallery-review-final/qa/final-gallery-review/final-local-chromium/gallery-no-preference-390.png).

## Content limitation

The exact linked native Gallery itself marks every photograph as pending. The current anonymous production payload contains 20 reviews and no `photoStories`. No authorized member photographs were found in the native Gallery, approved project Gallery assets or existing public projection. The Ngobrol Santai composite remains in its established Community section and was not repurposed as member activity photography.

Production therefore retains truthful pending slots and natural scroll exit. The complete three-slide sequence is verified only with prominently labeled synthetic QA cards. They are excluded by `.vercelignore` and never enter the production import graph. Photographic parity remains pending three authorized published records through the existing `photoStories: { status: "ready", items: [...] }` interface (`id`, `label`, `description`, `altText`, public `imageUrl`, optional `objectPosition`). No fictional stories or QA photos are published.

## Verification already completed

- PASS: failing-before/passing-after regressions for pointer resumption, equivalent-data timer starvation, the three-slot empty shell and single-photo artificial pin. Additional lifecycle checks cover keyboard/explicit pause, offscreen resume, record removal and timer/observer cleanup. Existing hidden/reduced-motion coverage remains.
- PASS on focused `5dfec2b`: 4,617 tests / 448 files, typecheck and generated-reference contracts, scoped ESLint, production build, artifact contract, 50/50 isolated route smoke. All ten canonical release gates pass; protected visual baselines were not updated (desktop 0.000%, mobile 0.146%).
- PASS: final local Chromium, WebKit and Firefox desktop/mobile recordings. Gallery entry, slides 1–3, final hold, natural release and full reverse; real mobile touch traverses all slides and reverses. No wheel interception.
- PASS: both motion modes at 375, 390, 430, 768, 1280, 1440 and 1920 in all three engines; native heading size, viewport containment and overflow checked.
- PASS: deployed Preview in all three engines, desktop/mobile: four actual automatic transitions without input, pointer pagination and resumption without blur, automatic 20 → 1 loop, explicit stop, reduced-motion manual selection and all seven widths. Typical observed interval: about seven seconds.
- PASS: protected built-frontend desktop/mobile recordings: live Hall canvas, entrance/expansion/hold/portal/reverse, all Activity cards, Champions 1 → 2 → 3 → release/reverse, Closing C0–C5/reverse and Footer.
- PASS: pre-release live baseline, all 20 actual quote/author/avatar URL mappings and keyboard loop; public review feed equals the original snapshot. All 12 read-only deployed public/auth-gate route checks pass.

Local evidence root: `/Users/masjak/Developer/teamsplitterplp-gallery-review-final/qa/final-gallery-review/`. Final matrices: `final-local-chromium/`, `final-local-firefox/`, `serial-final-local-webkit/`, `preview-chromium/`, `preview-webkit/`, `preview-firefox/`; actual touch: `touch/`; protected sections: `regression-local-chromium/`. Each contains JSON assertions and continuous WebM recordings. [Recording metadata](/Users/masjak/qa/final-gallery-review-video-metadata.json) confirms readable VP8 streams and positive durations.

Earlier failures remain recorded. The first full test run had three socket-binding EPERM failures inside the sandbox; all passed outside it. Local production prerender required a permitted loopback server. The first Preview lacked branch-scoped staging bindings and was rejected by the unchanged environment guard; only the ten existing public staging variables were copied to this branch. One concurrent WebKit mobile scroll sample failed; the serial final run passed with scroll-position diagnostics. A separate native tablet type assertion failed at 46px and passed after correction to 64px. No application assertions or release guards were weakened.

Physical handheld hardware and authenticated member/admin workflows were not tested by this Landing correction. Separate member-workstream acceptance is not asserted here.

## Staged production verification

Staged deployment: `dpl_5VBPzSfCxh8A6stnsF4MuLC7CJbZ` / https://teamsplitterplp-ibaxa4ujx-masjaaks-projects.vercel.app . READY, production target, no domain assignment. Vercel source metadata confirms `gitCommitSha` and `githubCommitSha` both `e859488c1dc35891fb9d93f46e013a90e1dcbe17`.

PASS: staged Gallery shell and Reviews interaction assertions in all three browsers, protected-section recordings on desktop/mobile, and all 20 public quote/author/avatar mappings. The first WebKit run also recorded an external Clerk CDN chunk-load error. A serial repeat is clean on mobile, but desktop records access-control errors for the temporary staged origin. Those errors are retained. The canonical-origin WebKit diagnostic subsequently passes with no page errors. Slideshow PASS alone is not presented as a globally clean browser run.

Direct staged route smoke: `/merch`, `/distribution-map` and `/admin` fail because the unchanged production backend rejects the temporary Vercel origin. Browser network diagnostics show CORS preflight failure; an independent read-only OPTIONS comparison returns 403 for the staged origin and 200 with the correct allow-origin for `https://pakloginpak.web.id`. No backend origin allowlist, authentication or infrastructure setting is changed. A separate diagnostic relays only actual hosted staged GET/HEAD app bytes under the canonical browser origin, with service workers blocked for that diagnostic. Backend requests and responses are real and unchanged. It is not claimed as direct public-domain acceptance; post-promotion verification must run with no routing.

PASS: canonical-origin staged route diagnostic 12/12; canonical-origin WebKit motion matrix 4/4 scenarios with no page errors, covering desktop/mobile and all seven widths in normal/reduced motion. Direct staged Chromium and Firefox are runtime-clean. All recorded functional assertions and identity comparisons pass before promotion. The earlier direct staged-origin CORS/CDN failures remain in their original ledgers.

## Final production delivery

Verified 2026-11-28T09:12:05.102048+00:00.

- Live: https://www.pakloginpak.web.id/ → HTTP 308 → https://pakloginpak.web.id/ .
- Production deployment: `dpl_5VBPzSfCxh8A6stnsF4MuLC7CJbZ` / https://teamsplitterplp-ibaxa4ujx-masjaaks-projects.vercel.app .
- Production source SHA: `e859488c1dc35891fb9d93f46e013a90e1dcbe17`; focused implementation SHA: `5dfec2b2e16af4cee4af0cfd74327ecfc12a659c`.
- Same staged build promoted without rebuilding. Actual canonical-domain Vercel inspection confirms the deployment ID. Remote canonical and local canonical both equal `e859488`; both working trees are clean.
- PASS: all ten canonical release gates on the deployed source, with 4,662 tests / 452 files and 52/52 isolated route smoke.
- PASS: direct public-domain Chromium/Firefox normal and reduced motion at seven widths; WebKit normal desktop/mobile continuous recordings and settled normal/reduced seven-width checks. All final selected cases are runtime-clean.
- PASS: each engine records automatic review indices 1 → 2 → 3 → 4 → 5 without input; pointer selection 6 resumes to 7 without blur; automatic 20 → 1 loop and explicit stop work.
- PASS: 20/20 actual quote/author/avatar URL mappings; public feed unchanged; no Gallery records or QA media published.
- PASS: direct deployed public/auth-gate routes 12/12, including `/merch`, `/distribution-map` and `/admin`, with no diagnostic routing.
- PASS: actual-domain warm reload advances automatically and observes 48 same-origin resources served from browser cache; normal service workers remain enabled.
- PASS: actual-domain protected sections on desktop/mobile. Desktop final evidence is `regression-production-recheck-chromium/1440/`; mobile evidence is `regression-production-chromium/390/`. No protected source or shared motion utility was changed by this correction.
- PASS: recent deployment runtime scan returned zero error/fatal records (`/private/tmp/plp-final-production-runtime.jsonl`). This is a bounded runtime-log scan, not authenticated backend E2E.
- Rollback reference remains READY: `dpl_6iRKxb9xoxcbQ3gjJ8xQThx5a5wP` / `c119130`. No rollback or rollback drill was performed.

### Production recordings

| Engine   | Width | Four automatic transitions / manual resume / loop                                                                                                                                       |
| -------- | ----: | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chromium |   390 | [Continuous recording](/Users/masjak/Developer/teamsplitterplp-gallery-review-final/qa/final-gallery-review/production-chromium/390/page@5b95bd9dc54f95c22cd4c44e117244dd.webm)         |
| Chromium |  1440 | [Continuous recording](/Users/masjak/Developer/teamsplitterplp-gallery-review-final/qa/final-gallery-review/production-chromium/1440/page@013dd902b9a25d290b7f88a7aff47a30.webm)        |
| Firefox  |   390 | [Continuous recording](/Users/masjak/Developer/teamsplitterplp-gallery-review-final/qa/final-gallery-review/production-firefox/390/page@763f5caed98e9e432ec8d8086323947e.webm)          |
| Firefox  |  1440 | [Continuous recording](/Users/masjak/Developer/teamsplitterplp-gallery-review-final/qa/final-gallery-review/production-firefox/1440/page@076b7fb4e1562c8d748d5396763572df.webm)         |
| WebKit   |   390 | [Continuous recording](/Users/masjak/Developer/teamsplitterplp-gallery-review-final/qa/final-gallery-review/production-hydrated-webkit/390/page@4fea06cfb145692be81bc3aa91894233.webm)  |
| WebKit   |  1440 | [Continuous recording](/Users/masjak/Developer/teamsplitterplp-gallery-review-final/qa/final-gallery-review/production-hydrated-webkit/1440/page@f0e611df9e1fa0b98f7416fea06bcf11.webm) |

### Gallery interaction evidence (QA-only synthetic images)

- [Gallery 1440px: entry, all three slides, final hold, natural release and full reverse](/Users/masjak/Developer/teamsplitterplp-gallery-review-final/qa/final-gallery-review/final-local-chromium/1440/page@103c6b5873a96f63f92d30a0d9c13f2e.webm).
- [Gallery 390px: entry, all three slides, final hold, natural release and full reverse](/Users/masjak/Developer/teamsplitterplp-gallery-review-final/qa/final-gallery-review/final-local-chromium/390/page@16f79fcedf7318e3e325935d5ae6ec4b.webm).
- [Actual mobile touch forward/release/reverse](/Users/masjak/Developer/teamsplitterplp-gallery-review-final/qa/final-gallery-review/touch/page@9811a17715fbd5128a79400870eceeed.webm).

- [Production Gallery desktop screenshot](/Users/masjak/Developer/teamsplitterplp-gallery-review-final/qa/final-gallery-review/production-chromium/1440/gallery-empty.png).
- [Production Gallery mobile screenshot](/Users/masjak/Developer/teamsplitterplp-gallery-review-final/qa/final-gallery-review/production-chromium/390/gallery-empty.png).
- [Production Reviews desktop screenshot](/Users/masjak/Developer/teamsplitterplp-gallery-review-final/qa/final-gallery-review/production-chromium/1440/reviews-four-auto.png).

### Retained startup findings and scope limits

The first production WebKit check was interrupted by the existing PWA service-worker update reload. A diagnostic records `sw_update_found → sw_skip_waiting_sent → sw_controller_changed → sw_reloaded`, a new document request and cancelled in-flight Clerk/model requests. A direct canonical-origin follow-up settles with no page errors. `public/sw.js` and `src/lib/pwa-update-manager.ts` are byte-identical to the previous live source. They were not modified. The uninterrupted production normal-motion recordings and separate settled reduced-motion checks pass; the original interrupted runs remain available. This is not claimed as a real-handheld PWA update certification.

The first protected desktop sweep missed the final Activity sample; the measured-scroll/image-readiness diagnostic passes all desktop stages. The original mobile sweep passes. A later harness attempt to await every offscreen lazy Activity image timed out; that timeout is retained as a harness limitation, not claimed as an application defect. No Activity source was changed.

Gallery photographic parity is still **NOT VERIFIED / pending content**. The shell and three-slide frontend interaction are complete; production cannot display three genuine photo stories until three authorized records are published through the existing public interface. Physical handheld hardware and authenticated member/admin workflows were not tested in this Landing task.
