# Gallery and Reviews motion correction

The owner's latest motion correction supersedes the prior zero/one-photo no-pin contract and the native Reviews opacity-only note. Existing Admin work remains in the separate uncommitted `feat/gallery-end-to-end` worktree.

Gallery always has three presentation positions. Missing media is explicitly labeled and participates in the same selector/scroll controller. Three-slot travel is 1.5 viewports; the last third is the final slide's interval. Reduced motion uses normal flow and manual selection. Numbered published photos replace the matching slot without resetting selection. More-than-three legacy collections retain their existing full-list behavior. Champions keeps the shared controller's default travel.

Production baseline recordings in `/Users/masjak/Developer/plp-gallery-end-to-end/qa/motion-priority/baseline-chromium-reviews/` recorded six distinct authentic reviews per 41-second desktop/mobile capture. Every sampled transform was `none`: the existing timer ran, but the whole-story motion was only a 180 ms opacity transition. The correction retains the seven-second reading interval, stable timer dependencies, pointer resumption and keyboard/explicit/reduced-motion pause policy; complete outgoing and incoming stories slide 48 px over 420 ms. Unique slideshow keyframes avoid changing Champions' existing fade.

TDD coverage includes the three empty slots, short pinned timeline, manual selection, late photography preserving slot selection, visible-interval layer cleanup, and existing autoplay lifecycle cases. The updated older fixtures document the owner's changed requirements and wait for image readiness before asserting selected identity.

Initial real-route Gallery Chromium and Firefox recordings pass desktop/mobile sequence, final hold, release, reverse and manual selection. A WebKit scripted-jump mismatch is retained; the subsequent measured native-wheel recording passes desktop/mobile. These recordings are under the original worktree's `qa/motion-priority/` directory. One local Reviews capture was interrupted by hot reload; another used a conflicting dev-server port and timed out. Neither is acceptance evidence.

Validation checkpoint: 4,665 tests / 453 files pass with the staging env file removed and loopback permitted; typecheck and API contracts pass. Initial build prerender was sandbox-blocked; a concurrent isolated route build lost a generated manifest. Those are retained failures, with sequential permitted retries required before release.

Release and deployed-browser verification remain pending until documented in the production report. Do not treat this checkpoint as release approval.
