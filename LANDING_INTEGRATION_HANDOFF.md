# PLP Landing Page Integration Handoff

Status: Landing V02 frontend is implemented, locally browser-checked and published. Commit `8066413511bd0d4e1c5e9a9d312decea94d78bed` is on `release/plp-landing-a`; draft PR #11 targets `migration/plp-supabase-r2`. The Vercel branch preview was created but failed its build because staging bindings are absent for the release branch. No production deployment or backend changes were made. Public CMS/storage integration and production release remain pending.

## Final release handoff — 23 November 2026

- GitHub PR: https://github.com/masjaak/teamsplitterplp/pull/11 (draft; current GitHub state is `mergeable=false`, `mergeable_state=dirty`). The target migration branch is 163 commits past the shared `f3ccf8e` base and has changed the public `LandingPage.tsx` owner. Reconcile the presentation onto that owner before merge; do not merge this branch directly or overwrite migration changes.
- Vercel project: `teamsplitterplp`, project `prj_q1DQnttZX1oNNRWi8UQlmuhRAZjZ`, team `team_E99dpe08xO9ya2nG299DLdit`. Auto-preview URL: https://teamsplitterplp-gdewtsjuu-masjaaks-projects.vercel.app — **ERROR**, Vite stopped at the missing `VITE_PLP_RUNTIME_ENVIRONMENT=staging` guard for `release/plp-landing-a`. The guard also requires a matching non-production Convex endpoint and Clerk test-key/issuer. Branch-scoped settings exist for `migration/plp-supabase-r2`; the migration/Vercel environment owner must provision an authorized release preview or review it from the reconciled integration branch. No project environment was changed and no access control was bypassed.
- Production stays blocked on the reviewed integration commit, verified live backend contracts and data, production smoke/E2E, valid production environment, a verified rollback target, and the final release guard. The last known production deployment is `798cf68` per the user-provided preflight; it was not redeployed or promoted.
- Frontend QA and evidence are recorded in `LANDING_QA_REPORT.md`; native source provenance and final section status are in `LANDING_DESIGN_SOURCE_MAP.md`.

## Repository boundary

- Frontend source: `/Users/masjak/Developer/teamsplitterplp-landing-a`, branch `release/plp-landing-a`, published code commit `8066413511bd0d4e1c5e9a9d312decea94d78bed`.
- GitHub `main` was `45319871e0a7046623ac2a795d5cf9174ae51b46` during preflight. The current migration integration branch is `dddbbab1c352d5e29d57bc8cc0e8496fd82da4e8`; the V02 PR is based there, not on stale `main`.
- The separate migration worktree and its Vercel/Supabase/Clerk/R2 settings were not modified.
- The only deployment attempted was the authorized Vercel Preview. It failed before serving because the release branch lacks its staging bindings. No production deployment, CMS write, migration, database operation, Clerk configuration change, or R2 configuration change occurred.

## Hero correction

The earlier composition retained the legacy `LandingHero` and `TeamLogoStrip` before the new Hall experience. The corrected `LandingPageContent.tsx` renders one `HallPortal` at the page start with `LandingHeroIntro` and `PublicNav`; the Navbar Join CTA is disabled so only the Hero Join CTA appears. The Hall stays in the same Portal scene and then reveals `CommunityEditorial`. This correction changes only frontend composition and presentation.

## Frontend projection contract

`src/features/landing/landingEditorialTypes.ts` defines presentation inputs. The data layer should provide only public, published records, already filtered and sorted by the CMS publication order.

| Projection | Required fields | Integration rules |
| --- | --- | --- |
| Activity record | `id`, `label`, `description`, `imageUrl?`, `altText`, `destination?` | Preserve all records and CMS order. Three cards are a visual stack only; render every additional record. `destination` must be one of the supported public app paths. |
| Gallery story | `id`, `label`, `description`, `imageUrl?`, `altText`; optional frontend `objectPosition?` | Preserve every published item and CMS order. Do not invent photography. If the image cannot be loaded, keep the previous selected story and expose the error state. `objectPosition` is an optional presentation hint, not a required CMS field; map a crop value only if the migrated content contract provides one. |
| Collection state | `loading`, `ready` with `items`, `empty`, or `error` | Keep empty, loading, and error distinct. An unavailable query must not be converted into an empty published result without its owner deciding that policy. |

No database table, field name, CMS operation, ordering column, or R2 URL format is asserted by this frontend contract. The migrated service owner must map its verified schema into these presentation types. Draft/private filtering and access control belong to that service boundary; the UI must never be the sole privacy filter.

## Existing data owners to preserve

- Upcoming Event stays on the existing query/projection and remains nested within the Activity section. Preserve `/upcoming-event` behavior and `#upcoming-event` anchor.
- Community Map keeps the existing aggregate public snapshot/query and privacy disclosure; do not pass member addresses or raw location records.
- Champions keep the existing public showcase selection/filter path. Preserve publication status and real team/emblem identity.
- Merchandise keeps the canonical catalog and current Quick View/product detail behavior.
- Reviews keep the existing public-safe review projection and author visibility rules.
- The V06.3-G Hero now replaces the legacy Hero. Public Navigation, final CTA, and Footer retain their behavior. The single Hero Join CTA continues to `/sign-up`; there is no duplicate Navbar Join CTA.

## Asset storage mapping

- Activity and Gallery `imageUrl` values must resolve to public, cacheable assets from the migrated storage owner. Confirm object ownership, publication visibility, dimensions, MIME type, cache headers, and deletion behavior before wiring.
- Existing map, champion, merchandise, review, and event assets must continue to resolve under their current data owners until individually verified against the migrated storage contract.
- Hall runtime currently references same-origin `/assets/plp-hall/` vendor modules, Draco decoder files, responsive static WebP posters, and three GLBs. The copied tree is about 20 MB. Decide whether these files are shipped as public static assets or moved to the approved CDN/R2 asset path, then verify CORS, range/cache behavior if applicable, content type, and failure fallback. No R2 URL was fabricated here.
- Gallery member photography was unavailable. The development fixtures are visibly labeled placeholders and are not included in production.

## Authentication, privacy, and live-data checks

- No authentication or authorization logic was changed. Verify the existing sign-up flow and protected destinations after migration using the signed-out and signed-in states.
- No live CMS data, Supabase/R2 permissions, Clerk/Supabase session behavior, publication filtering, public-data privacy, or asset ACL was verified in this workstream.
- The local browser used an intentionally unavailable loopback Convex endpoint. Offline route smoke used its isolated fixture mode and does not establish backend parity.
- The local browser kept some backend-backed sections in loading while the loopback Convex endpoint was unavailable. Presentation components have explicit loading/error branches, but this preview did not establish the failure shape or timeout behavior of every live query. Verify those policies with migrated services.

## Required integration sequence

1. The migration owner publishes the verified public CMS, map, champion, review, event, merchandise, and storage contracts with authorization and publication semantics.
2. Reconcile this frontend from the 35-commit-divergent Release A branch onto the approved migrated integration baseline through a reviewed forward-port. Do not merge the branches blindly or overwrite either worktree.
3. Add a frontend-only adapter in the current `LandingPage.tsx` data owner for Activity and Gallery. Map CMS field names into the existing typed projections without duplicating state or business rules.
4. Verify 0/1/2/3/4+ Activity counts, CMS ordering, draft/unpublished exclusion, empty/error/loading states, Gallery image decode/failure, and R2 asset delivery with real migrated data.
5. Run route smoke, focused/full tests, typecheck, lint, production build, visual comparison, accessibility checks, and the migrated backend’s security/privacy suite against the reconciled candidate.
6. Get explicit release-owner approval before any canonical integration, push, production database change, or deployment. Record the deployment source SHA and rollback plan then.

## Current verification boundary

Previous V02 verification recorded 4,395 passing tests and the Gallery interaction evidence under `qa/landing-correction/screenshots/`; those counts are historical and are superseded by the current Gallery revision verification below. Native `.pen` parity, physical-device behavior, assistive technology, live backend behavior, and production readiness remain unverified.

The migration worktree was observed at multiple states during this task (initially dirty at `76b7a5a721c4aa939052ac8a325407df0fa384d4`, then clean at `73c1412e82b464965b4a568eae812a66468d64c6`). The final read-only check saw HEAD `b27648d99ea1c81af92815a49e6a3245e024730f` and a modified `HANDOFF_CURRENT.md`. The Landing worktree did not write to it.

Historical recovery blocker was resolved through authenticated headless Pen CLI 0.3.17. Native source inspection and implementation proceeded in the isolated Landing worktree. The current source map records the recovered frame identifiers and superseded designs.

## Current V02 candidate — 23 November 2026

Native source recovery succeeded through authenticated Pen CLI 0.3.17. The current source/approval map is LANDING_DESIGN_SOURCE_MAP.md. Frontend V02 sections are implemented on release/plp-landing-a and verified locally through the actual public root plus an isolated QA projection. LANDING_FULL_DESIGN_AUDIT.md and LANDING_QA_REPORT.md contain current results and comparisons. Earlier blocked-authentication paragraphs describe the previous attempt.

The approved V02 flow removes the standalone Upcoming Event Landing renderer. /upcoming-event still reaches its retained Activity anchor, and /jadwal remains the schedule destination. The unused Landing asset/event subscriptions were removed from this branch's PublicLanding data owner. Member Home and other routes retain their own existing query owners.

The active backend worktree was observed on production/plp-canonical at 798cf68997518f217205b3c7026885a722a36a68 with concurrent modified and untracked backend/frontend files. No writes were made there. Integration must preserve that worktree's migrated data/auth owners. Forward-port the scoped presentation changes and map them to the current verified service contract. Do not replace the migrated LandingPage data owner with this branch's older Convex-bound implementation.

Activity and Gallery still accept the existing LandingEditorialCollection props. Production wiring must provide only published public records in CMS order and maintain loading/error/empty distinctions. Dynamic CMS ownership and R2 URLs remain the migration owner's responsibility. Public data and actual image ratios must be checked after the adapter is wired.

The Landing national map now uses native land geometry and public city circle projections. It keeps province filtering, snapshot dates and privacy labels while avoiding tile requests. QA coordinates/counts exist only in the isolated specimen. Production circles use the public data projection and preserve private-member stripping in the existing adapter.

The yellow closing keeps sign-up and sign-in destinations. The compact Landing header follows the later G direction, and the Footer retains legal/social/navigation destinations. About retains its existing shared PublicNav behavior. Physical-device, cross-browser, assistive-technology, live-data/privacy and migrated-auth gates remain open.

Next integration action is a reviewed forward-port of these frontend presentation changes into an isolated worktree based on the then-current canonical migrated source. Complete the public Activity/Gallery adapter there, run real-data visual/privacy tests and all release gates, then obtain owner approval with the exact source SHA and rollback target recorded.

## Member Gallery owner revision — 23 November 2026

The latest owner direction supersedes the older V02 inset Gallery composition: the active UI is full-bleed, viewport-height, and image-led; the heading and glass story selector are overlaid at upper-left; the visible bottom-left story title/description block is removed. The `PhotoStory` title and description remain in the type; `objectPosition?` is an optional frontend crop hint and does not imply a CMS field.

The Gallery-focused run passed 19/19 tests; the full suite passed 4,402/4,402; typecheck, scoped lint, production build, and isolated 49/49 route smoke passed. Browser QA verified six responsive widths, keyboard selection, touch selection, reduced motion, and crossfade layer timing. Full results and screenshots are in `LANDING_QA_REPORT.md` and `qa/landing-v02/logs/gallery-final-verification.md`.

No authorized Gallery photograph was available. The QA preview displays a labeled pending-media state; the promotional `ngobrol.webp` composite was not presented as member documentary photography. Final crop/contrast checks and public Gallery CMS/storage integration remain pending. The direct local app root rendered the missing `VITE_CONVEX_URL` error in this pass; QA fixture results do not establish live-data behavior. The backend worktree and configuration were not modified.
