# PLP Landing V02 QA Report

23 November 2026. Worktree /Users/masjak/Developer/teamsplitterplp-landing-a, branch release/plp-landing-a, HEAD f3ccf8e306858ccf3f5d64abcf9f977c9442d450. Changes remain uncommitted alongside the preserved Release A work.

## Implemented result

The active root page follows the native V02 hierarchy from the compact Navbar and single Hero/Hall through Community, Activity, Member Gallery, Map, Champions, Merchandise, Testimonials and the yellow closing/Footer. The separate legacy event panel was removed with its unused renderer and renderer-specific test. Its route anchor and schedule destination remain available.

The Gallery manual-selection regression was reproduced in the browser, corrected by anchoring the selection to current physical scroll progress, and covered by a regression test. The Activity geometry and closing destinations also have dedicated tests. Map filtering tests now check dynamic SVG circles from the public projection.

## Automated results

| Check | Current result | Evidence |
| --- | --- | --- |
| Focused Landing and root visual contracts | PASS — final acceptance run: 13 files / 80 tests; previous V02 pass: 15 files / 108 tests | Current acceptance run; previous: logs/focused-tests.log |
| Full repository suite | PASS — 411 files / 4,406 tests with --maxWorkers=2 | Final acceptance run, 23 Nov |
| TypeScript and API reference contracts | PASS | Final `npm run typecheck`; previous V02 pass covered 194 frontend references and 16 Landing Asset references |
| Production build and prerender | PASS | Final local build with loopback Convex placeholders; root and SPA shell prerendered |
| Scoped ESLint | PASS — changed frontend files have zero errors and warnings; the earlier broad pass had one existing PublicChrome Fast Refresh warning | Final targeted ESLint run; earlier warning details remain in logs/lint.log |
| Offline route smoke | PASS — 49/49 hydrated | Final `npm run check:route-smoke`; zero runtime errors and unexpected external requests |
| Whitespace | PASS | git diff --check |

Evidence paths in this report are relative to qa/landing-v02 unless an absolute path is shown.

The initial sandbox full suite failed three local proxy/socket tests with listen EPERM. A host run passed. A later full run under concurrent build load produced two Admin/tournament failures. Both files passed their isolated 48-test rerun, and the subsequent complete run passed. The suite after removing the retired renderer passed 4,399 tests. After the final Footer link regression was added, a default-worker run encountered two failures in reset-teams.test.ts and MerchAdminSection.lifecycle.test.tsx. The reset timing assertion measured 259ms against its unchanged 95ms threshold. The prior V02 final run passed 4,400 tests with two workers; the final acceptance run below passes 4,406. Worker concurrency was limited through the command line, with test assertions and timeouts unchanged. No timeout thresholds or assertions were weakened to make those tests pass. The removed renderer's test and old visual-copy assertions were replaced by the native V02 composition contract.

## Browser verification

| Width | Document overflow | Primary Hero / H1 | Normal WebGL | Reduced motion |
| --- | --- | --- | --- | --- |
| 375 | None | 1 / 1 | One ready canvas | Static poster, Activity normal flow |
| 390 | None | 1 / 1 | One ready canvas | Static poster, Activity normal flow |
| 430 | None | 1 / 1 | One ready canvas | Static poster, Activity normal flow |
| 768 | None | 1 / 1 | One ready canvas | Static poster, Activity normal flow |
| 1440 | None | 1 / 1 | One ready canvas | Static poster, Activity normal flow |
| 1920 | None | 1 / 1 | One ready canvas | Static poster, Activity normal flow |

The actual root route was checked at all six widths. Full-page and section-level composition checks also use the isolated typed presentation specimen in preview.tsx so backend-owned sections can be reviewed independently of service availability.

- Hall traversal at scroll positions 0 → 375 → 750 → 375 → 0 retained one canvas with ready state.
- Activity progress 0 → .4 → .8 → .4 → 0 switched input ownership A → B → C → B → A. Entering/background layers were inert. Keyboard focus switched the Activity section to static flow. Browser scenarios rendered exactly 0, 1, 2, 5 and 20 records, with the zero-card stage omitted.
- Gallery manual selection was exercised repeatedly A → B → C → A and remained selected after the scroll stage. Missing-photo layout is explicitly labeled. All-story and failed-image branches have component coverage.
- Touch-enabled 390px browser testing opened the menu, selected a Gallery story, filtered Jawa Barat to the sample 3 members / 1 city / 1 province, changed the product to white, and selected another Champion artwork. Page exceptions were zero.
- Champions, Merchandise and Reviews manual selection changed their artwork/content together in the QA specimen.
- Closing scroll progression reached the yellow invitation at opacity 1. Tab switched the closing to static flow. Reduced motion bypassed the kinetic movement and circle reveal.
- WebGL-disabled mobile testing displayed the static poster, kept the Hero heading and sign-up link usable, produced no document overflow and raised zero page exceptions. Evidence is screenshots/webgl-fallback-390.png.
- The localhost actual route uses intentionally unavailable Convex loopback URLs and emits connection-refused WebSocket console messages. The QA specimen emitted no page exceptions. Offline smoke results establish route hydration independently of live backend behavior.

## Visual comparisons

Desktop side-by-side comparisons are in comparisons.html and screenshots/comparison-*.png. Mobile comparisons are in comparisons-mobile.html and screenshots/comparison-mobile-*.png. Native V02 references and node IDs are recorded in LANDING_DESIGN_SOURCE_MAP.md and the copied references/ files.

| View | Evidence |
| --- | --- |
| Full page, six widths | screenshots/full-375-reduced.png through full-1920-reduced.png |
| Actual root WebGL Hero, six widths | screenshots/actual-hero-375-normal.png through actual-hero-1920-normal.png |
| Actual root page with backend-unavailable states | screenshots/actual-route-1440.png |
| Native/browser sections | screenshots/comparison-community.png, comparison-activity-cards.png, comparison-gallery.png, comparison-map.png, comparison-champions.png, comparison-merchandise.png, comparison-testimonials.png and their comparison-mobile equivalents |
| Activity progression | screenshots/stack-0-1440-normal.png, stack-0.4-1440-normal.png, stack-0.8-1440-normal.png |
| Closing progression | screenshots/closing-0-1440-normal.png, closing-0.65-1440-normal.png, closing-1-1440-normal.png |
| Reduced closing/Footer | screenshots/join-1440.png, join-390.png, plp-public-footer-1440.png, plp-public-footer-390.png |
| Previous implementation | screenshots/before-1440.png and before-390.png |
| Interaction measurements | interactions.json and responsive.json |

The native/current browser compositions were visually inspected. Native typography, palette, card geometry, section order and mobile rearrangement informed the implementation. Browser rasterization and dynamic content produce differences in text wraps and media proportions. Gallery has pending member photography. The Footer retains navigation, social/legal links and a sign-in utility as functional additions to the compact native closing.

## Performance and acceptance limits

The Hall tree occupies about 22 MB on disk, including responsive model variants, posters, Three.js and Draco. The new map base is 133,317 bytes and contains land geometry only. Historical city pins were removed from that asset. Runtime city circles derive from public projection coordinates/counts. The Landing map no longer loads Leaflet or requests map tiles. Other application map routes retain their existing owners.

The build retains a pre-existing main application chunk warning above 500 KB. The final Landing chunk is 74.76 KB minified / 23.88 KB gzip, and the existing main application chunk is 726.61 KB / 222.25 KB gzip. QA fixture identifiers were absent from dist/client/assets. Physical-device loading time, sustained FPS, memory, Safari/Firefox, screen-reader speech, automated accessibility scanning and migrated backend privacy/authentication remain unverified.

Production CMS adapters for Activity and Gallery remain pending. The QA specimen includes authentic historical artwork plus explicitly labeled sample data, and is outside the production route tree. No fake production counts, event availability or member photography were introduced. The production presentation now keeps both sections visible when collections are empty and describes the missing published content without inventing records or photos.

The full frontend is a locally verified candidate. Supabase/R2 contracts, publishing/permissions, real storage delivery and production release still require integration validation. The canonical backend worktree has concurrent owner changes and was inspected read-only. No backend changes, merge, or deployment occurred.

## Owner-directed Gallery revision — 23 November 2026

The Gallery now uses an edge-to-edge stage with a minimum viewport-height composition. `KEGIATAN MEMBER.` and its supporting line sit inside the photo at upper-left; the story selector follows directly below in a translucent glass rail. The selected story title remains in its selector label and the title/description fields remain in the typed story record, but the visual bottom-left caption is removed. Optional `objectPosition` supports per-story crop tuning without requiring a CMS field.

No standalone, authorized member-gallery photograph was available. The QA specimen therefore shows an explicitly labeled dark pending-media state. The existing `ngobrol.webp` asset is a composite promotional poster, so it was not repurposed as documentary Gallery photography. `object-fit: cover`, focal-point plumbing, crossfade timing, and actual-photo contrast still need review against published CMS imagery.

The native V02 Gallery frame is retained in the comparison page for provenance. Its inset stage and selector placement are intentionally superseded by the owner's 23 November direction. Do not treat that old Gallery composition as the acceptance target for this revision.

| Check | Result | Evidence |
| --- | --- | --- |
| Six widths in normal motion | PASS — 375, 390, 430, 768, 1440, 1920; stage spans viewport, heading and selector are inside it, selector follows heading, zero visible story captions, no document overflow | `qa/landing-v02/gallery-visual-qa.mjs`; `screenshots/gallery-390-normal.png`; `screenshots/gallery-1440-normal.png` |
| Six widths in reduced motion | PASS — full-page captures have no document overflow; reduced mode disables Gallery scroll enhancement and story animation | `screenshots/full-375-reduced.png` through `screenshots/full-1920-reduced.png`; `screenshots/full-390-reduced.png`; `screenshots/full-1440-reduced.png` |
| Keyboard | PASS — story controls are keyboard reachable, focus-visible outline is 2px, Enter updates selected story | interactive QA result in the 23 Nov session |
| Touch | PASS — emulated touch pointer selected a story; the mobile rail is horizontally scrollable (356px client / 470px content width) | interactive QA result in the 23 Nov session |
| Crossfade | PASS — normal-motion state showed outgoing and incoming layers at approximately 0.29 / 0.71 opacity with both crossfade animations active | `screenshots/gallery-transition-1440-qa-swatch.png`; synthetic QA colors only, not PLP media |
| Console/runtime | PASS — Gallery specimen: zero page errors and zero console errors | `qa/landing-v02/gallery-visual-qa.mjs` |
| Comparison pages | PASS — desktop loaded all 27 images; mobile loaded all 18 with no broken images or horizontal overflow at 390px | `comparisons.html`; `comparisons-mobile.html` |
| Complete page visual review | PASS for current QA specimen structure at desktop and mobile; all prior sections remain present in the established order | `screenshots/full-1440-reduced.png`; `screenshots/full-390-reduced.png`; `comparisons.html`; `comparisons-mobile.html` |

The earlier Gallery pass had no local root binding. In finalization, the actual root route was started with a dummy loopback Convex URL so it could render without contacting production. Its existing Convex queries correctly showed unavailable/loading states; this did not verify migrated services or live data. No backend configuration was changed.

The keyboard/touch and crossfade screenshots are QA specimens. They verify the interaction and opacity transition, not the look of real photographs. Final Gallery visual acceptance remains blocked on authorized member photos and CMS delivery. Full-page screenshots are captured in reduced-motion mode because sticky scroll-driven scenes are not faithfully represented by one full-height browser screenshot in normal-motion mode; normal motion was checked at the live Gallery stage and through scroll/selection states.

## Landing finalization checks — 23 November 2026

The actual `/` application route was inspected in Playwright at 375, 390, 430, 768, 1440 and 1920 CSS pixels. At each width the document and body matched the viewport, all nine main sections rendered in V02 order, no section overflow was found, one Hall canvas was present in normal motion, and no loaded image failed. The Gallery stage matched viewport width and contained the heading and selector. The local build used `VITE_CONVEX_URL=http://127.0.0.1:3210` and `VITE_CONVEX_SITE_URL=http://127.0.0.1:3211`; its connection-refused WebSocket messages are environment failures, not evidence of backend behavior.

| Check | Result | Evidence |
| --- | --- | --- |
| Mobile menu | PASS — opened at 390px; Mabar, Cerita PLP, Player Passport and Merch links were present | Playwright session, 23 Nov |
| Gallery keyboard | PASS — Tab then Enter selected Cerita B; `aria-pressed` moved to the active item | Playwright session, 23 Nov |
| Reduced motion | PASS — 390px uses the static Hall poster, no canvas, Activity enhancement off and Gallery scroll enhancement off | Playwright DOM inspection, 23 Nov |
| Merchandise Quick View | PASS — existing “Detail Produk” dialog opened | Playwright session, 23 Nov |
| Route navigation | PARTIAL — Mabar reached `/jadwal`; local route stopped at Clerk’s session-loading shell because no Clerk preview binding was supplied | Playwright session, 23 Nov |
| Production artifact | PASS — local build with dummy loopback Convex values; `check:public-artifact` accepted 195 generated HTML/CSS/JS files | finalization build and check, 23 Nov |
| Mock data in browser bundle | PASS — preview story labels and sample activity identifiers were absent from built client files | marker scan of `dist/client`, 23 Nov |
| Full test suite | PASS — 411 files, 4,406 tests, two workers | final run, 23 Nov |
| Typecheck and generated API contract | PASS | `npm run typecheck`, 23 Nov |
| Release/source contract | PASS — 26 focused tests; source contract reads the real V02 composition files | `scripts/release-guard.test.ts`, 23 Nov |
| Scoped lint | PASS — zero errors; one existing React Fast Refresh warning in `PublicChrome.tsx` | targeted ESLint run, 23 Nov |
| Environment and stable routes | PASS — no tracked env files; all 29 stable route files present | `check:env-safety` and `check:routes`, 23 Nov |

The final client build retains a pre-existing main chunk warning (792.26 kB minified / 239.18 kB gzip); the Landing home chunk is 74.76 kB / 23.88 kB gzip. The Hall model set is already Draco-compressed and its responsive posters are WebP. The asset tree is about 22 MB on disk. Real-device load time, sustained FPS and memory remain unverified.

## Vercel preview outcome — 23 November 2026

The GitHub push triggered an isolated preview in the verified `teamsplitterplp` project (`prj_q1DQnttZX1oNNRWi8UQlmuhRAZjZ`, team `team_E99dpe08xO9ya2nG299DLdit`). Deployment `teamsplitterplp-gdewtsjuu-masjaaks-projects.vercel.app` is **ERROR** and did not serve the app. Its build log stops in `vite.config.ts` at the missing `VITE_PLP_RUNTIME_ENVIRONMENT=staging` guard for `release/plp-landing-a`. The guard also validates a matching non-production Convex endpoint and Clerk test-key/issuer. Branch-scoped settings are present for `migration/plp-supabase-r2`, not the release branch. No Vercel environment settings were changed and no protection bypass was used.

The deployed browser checks and automated screenshot baseline refresh are therefore **NOT VERIFIED**. The local actual-root responsive/interaction pass above and the committed native/browser comparisons do not substitute for the failed Vercel preview. The migration/Vercel environment owner must provision an authorized preview binding or run the review from the reconciled integration branch, then rerun `check:public-visual` against that working preview. Production was not deployed.

## Frontend acceptance delta — 23 November 2026

Activity empty, loading, and error states retain the V02 section, use a truthful editorial status card, and keep `/jadwal` and `/profile` available. At mobile widths both links remain visible. Empty Gallery retains its full-bleed charcoal stage and approved heading, displays an honest no-photo status and links to `/about`. No published records, member photography, or CMS rules were added. Broken active images show the existing labeled fallback; broken selector thumbnails use the neutral selector placeholder.

| Check | Result | Evidence |
| --- | --- | --- |
| Empty Activity/Gallery responsive presentation | PASS — 375, 390, 430, 768, 1440, 1920px; no document overflow; Gallery stage spans the viewport; Activity links remain available; empty Gallery has zero images | `screenshots/empty-activity-390.png`, `empty-activity-1440.png`, `empty-gallery-390.png`, `empty-gallery-1440.png` |
| Six-width complete page and section review | PASS — one primary Hero, all V02 sections in order, no legacy event panel, no overflow | `screenshots/full-375-reduced.png` through `full-1920-reduced.png`; `comparisons.html`; `comparisons-mobile.html` |
| Refreshed local comparison pages | PASS — desktop loaded 29/29 images; mobile loaded 20/20 images; neither page overflows; both include the new Activity and Gallery empty states | `comparisons.html`; `comparisons-mobile.html` |
| Gallery keyboard and touch | PASS — Enter changes selection; focus-visible outline is 2px; touch pointer changes selection; mobile selector remains horizontally scrollable | `gallery-visual-qa.mjs`; `screenshots/gallery-active-390.png` |
| Reduced motion and Activity interaction | PASS — Gallery scroll enhancement and animation are off; Activity focus switches to static flow; stack traversal returns through A → B → C → B → A | `interactions.mjs`; `screenshots/stack-0-1440-normal.png` |
| Gallery image failure | PASS — at 390px and 1440px the active image falls back to “Foto tidak dapat dimuat”; all failed thumbnails use placeholders; zero broken images remain after handling | `screenshots/gallery-image-failure-390.png`, `screenshots/gallery-image-failure-1440.png` |
| WebGL fallback | PASS — forced context failure at 390px and 1440px shows the static Hall poster, leaves the primary heading/actions present, and keeps viewport width; no uncaught page errors | `screenshots/webgl-fallback-390.png` |
| Focused Landing tests | PASS — 13 files / 80 tests | `npm test -- --maxWorkers=2 src/features/landing` |
| Full repository suite | PASS — 411 files / 4,406 tests, two workers | `npm test -- --maxWorkers=2` |
| Typecheck, build, and artifact contract | PASS — typecheck clean; production build with loopback-only Convex placeholders; public artifact contract accepted 195 files | `npm run typecheck`, `npm run build`, `npm run check:public-artifact` |
| Route smoke | PASS — 49/49 routes hydrated, zero runtime errors, zero unexpected external requests | `npm run check:route-smoke` |
| Changed-file lint and whitespace | PASS — targeted ESLint and `git diff --check` | frontend finalization run, 23 Nov |

The UI browser pass uses the isolated QA presentation entry and explicit collection states; it does not verify a deployed Vercel preview or a migrated live CMS projection. The staging preview remains **NOT VERIFIED** because the branch-scoped Vercel staging binding is missing. No backend service, data contract, environment setting, production page, merge, or deployment was changed. PR #11 remains open and unmerged.
