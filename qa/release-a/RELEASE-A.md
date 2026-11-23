# Release A candidate: BLOCKED, not deployed

17 November 2026. Candidate: `/Users/masjak/Developer/teamsplitterplp-landing-a`, branch `release/plp-landing-a`. No Release A commit, push, main integration, backend deployment, production deployment, billing change, or rollback was performed.

## Proven production blocker

The existing production Convex deployment `mellow-ermine-742` rejects public queries. Read-only HTTP queries reproduced `Server Error` for `publicReviews:listApproved`, `community:getCommunitySettings`, and `distributionSnapshots:getActive`. Recent authenticated production logs identify the cause:

> You have exceeded the free plan limits, so your deployments have been disabled.

The rejected public executions report zero database reads and writes. The logs also show rejected operational calls. This is a service availability failure before application query execution, not a Release A component exception. No attempt was made to change billing or bypass the service restriction.

**Smallest next step:** the Convex service owner must restore the existing deployment through the billing/support process. Then rerun public-query checks, real data and privacy acceptance, public visual checks, the complete release check, and predeployment review. Do not substitute fixtures for this gate.

Resume recheck on the same date: `community:getCommunitySettings` still returned `Server Error` (request `f70d61c443b3140f`). No rollout was attempted. Final local captures also verify aligned mobile map values, a visible 3px yellow keyboard focus outline on the dark community section, and static community rendering under reduced motion. These checks do not resolve live-data acceptance.

## Source and deployment recovery

- Read the entire `~/Downloads/KUMPULAN SKILLS/agent_rule.txt`, repository `AGENTS.md`, release instructions, application-shell contract, integration handoff and environment audit.
- Canonical remote: `https://github.com/masjaak/teamsplitterplp.git`.
- Freshly fetched remote main: `45319871e0a7046623ac2a795d5cf9174ae51b46`.
- Canonical production checkout: `teamsplitterplp-hermes-release`, branch `production/plp-canonical`, commit `f3ccf8e306858ccf3f5d64abcf9f977c9442d450`. Its tracked worktree was clean and was not changed.
- The isolated branch was created from fetched main, then fast-forwarded to the canonical production source, preserving the 35 already-existing canonical commits. It contains no integration-branch merge.
- Vercel project `prj_q1DQnttZX1oNNRWi8UQlmuhRAZjZ`, team `team_E99dpe08xO9ya2nG299DLdit`, domain `pakloginpak.web.id` verified through the connected Vercel tools.
- Current deployment: `dpl_7d9v4trAwaw7UzW6ZfzmpKMrc7as`, `teamsplitterplp-jjsw8ddqk-masjaaks-projects.vercel.app`, status READY, CLI source, no Git SHA metadata.
- All 527 comparable source-file content hashes in Vercel's returned listing match the canonical checkout. This is partial provenance: the API returned 528 of 1,497 files, omitting 969; it does not prove every deployed source file or an exact deployed Git SHA.
- Remote main remains 35 commits behind the canonical source. Reconcile that existing production history through a reviewed normal Git workflow before Release A integration. Review Release A's own diff against `f3ccf8e`, not as if those 35 commits were newly implemented Landing work.
- GitHub reports main `protected: false`; the rulesets endpoint returned an account-plan 403. No protection or Git settings were changed.
- Integration worktree remains on `integration/plp-final-ui-release` at `05aad0e`, with its existing commits and untracked QA captures preserved.
- No `.vercel` production linkage was created in the isolated worktree.

## Candidate changes

- Section 02: current V02 dark editorial composition, approved Ngobrol Santai archival artwork, complete image, responsive title, existing `/about` destination. Replaces the previous community introduction once.
- Map: existing aggregate snapshot/query/helper and Leaflet engine, dominant map with information rail, canonical province options and aggregate filtering, dated/outdated disclosure and `/distribution-map` destination. No snapshot numbers copied into runtime source.
- Merchandise: one dominant canonical product image, approved headline, existing product/gallery selection where supported, `/merch` destination. Retains Quick View by reading full product details through the existing `useMerchProductBySlug` owner. No stock, price, colors, or variants invented. The active managed catalog owns imagery; reference black/white shirts do not override it.
- Reviews: selectively reused `EditorialReviews` from `05aad0e`; one warm editorial quote, public-safe query payload, HTTPS photo/initials fallback, synchronized identity/photo/quote and dynamic manual dots. No private profile query, duplicate avatar fields, arrows or autoplay. Removed the now-unreachable previous review renderer after checking callers.
- Champions: selectively reused `LandingChampions` from `05aad0e`, with the existing `selectPublicChampionShowcases` guard. Full contained artwork, synchronized verified metadata/selection, empty omission, image-error state and existing `/history` action. Production-data acceptance remains blocked.
- Scoped tokens only under Release A sections. Fonts are byte-identical to the approved Hero reference assets. Existing Hero, team rail, navigation, services/apps, events, FAQ, join CTA, footer, auth shells, Member, Admin and Tournament source remain in place.
- Preserved only the focused dependency security patch from `677b68b`, without committing or cherry-picking unrelated feature changes.
- Updated source/visual contract selectors and assertions to the approved composition. Kept readiness conditions, tolerances, existing golden images, route hydration checks and production identity guard.

| Files | Responsibility |
| --- | --- |
| `src/features/landing/LandingPageContent.tsx`, `landingTypes.ts` | Existing Landing wiring and optional existing Champions DTO |
| `LandingReleaseA.tsx`, `landingReleaseA.css`, `public/fonts/`, `public/images/landing-a/ngobrol.webp` | Scoped community/map composition, tokens and approved assets |
| `EditorialReviews.tsx`, removed `LandingReviews.tsx` | Manual editorial review renderer replacing the previous loop |
| `LandingChampions.tsx`, `LandingMerchShowcase.tsx` | Guarded achievement presentation and canonical merchandise/Quick View |
| `LandingReleaseA.test.tsx`, `PublicLanding.test.ts`, `redesign-v3.test.ts`, `merchQuickViewContract.test.tsx` | Component transitions and preserved Landing/merch contracts |
| `release-contract.json`, `scripts/release-guard*`, `scripts/check-public-visual.mjs`, `scripts/public-visual-readiness.test.ts` | Approved markers and current DOM selectors with the existing release protections |
| `package.json`, `package-lock.json` | Focused security patch from `677b68b` |
| `HANDOFF_CURRENT.md`, `qa/release-a/` | Blocker, source provenance and actual verification evidence |

## Engineering evidence

Tests precede component implementation. `LandingReleaseA.test.tsx` documents collection and media states: loading/empty, first/selected, selection removed, image failure/replacement, and rejection of draft/incomplete achievements. The initial suite failed on missing Release A modules; Quick View and the changed visual selectors also have recorded red checks before their implementation changes.

| Check | Result |
| --- | --- |
| Typecheck and generated API compatibility | PASS: 194 frontend references and 18 Landing references |
| Complete final host unit/component/integration suite | PASS: 403 files / 4,335 tests |
| Final visual-selector/component targeted run | PASS: 2 files / 10 tests |
| Focused landing/release/merch contracts | PASS: 4 files / 100 tests |
| Production build including prerender and postbuild | PASS on host, including final responsive map grid |
| Built artifact contract | PASS: 188 files |
| Isolated browser route smoke | PASS: 49/49 hydrated, runtime errors 0, unexpected external attempts 0; offline fixture mode, not live acceptance |
| Changed TypeScript/TSX file lint | PASS: zero errors/warnings |
| Fresh remote-main lint baseline | FAIL historical: 7,787 errors / 50 warnings |
| Canonical production-source lint baseline | FAIL historical: 8,073 errors / 46 warnings |
| Candidate repository lint | FAIL historical: 8,052 errors / 46 warnings; 21 formatting diagnostics removed from touched check files, changed files clean |
| Full dependency audit | PASS high/critical gate: 0 high / 0 critical, 11 moderate; starting tree had 4 high / 14 moderate |
| Diff whitespace validation | PASS |
| Real browser community captures at 1440/1024/768/390/360/320 | PASS for the visible community composition and fallback page: no document overflow, one community section, 48px CTA; see `responsive-partial.json` and `screenshots/` |
| Complete real-data responsive/interactive QA | NOT VERIFIED: Convex disabled |
| Official public visual gate | FAIL: `page.waitForFunction` timed out at unchanged live-stat readiness; no baseline refreshed or threshold raised |
| Public data runtime/privacy acceptance | BLOCKED: existing server projection source and tests retained; failed queries cannot establish deployed payload privacy |
| Complete `release:check`, clean canonical release guard | NOT COMPLETE; do not deploy |

Selected test, typecheck, dependency and visual-blocker evidence is retained in `evidence/`; raw command evidence remains under `/private/tmp/plp-release-a-*.log/json`. It is not a claim that historical integration results apply to this candidate.

## Visual review and discrepancies

REFERENCE MATCH against the existing V02 canvas, read through Pencil without modifying the design. Bricolage Grotesque / DM Sans, ink `#171815`, cream `#F5F4F0`, yellow `#FFDE50`, 48px/r14 CTA. ENERGY 2 / RHYTHM 3 / MOTION 1 for Release A's manual controls; existing Hero motion retained.

- Desktop title uses 93px with the supplied runtime font to preserve the approved two-line title inside its 760px column; Pencil specifies 96px. The browser regression initially reproduced an unwanted third line at 96px. Final desktop and 320px captures were visually inspected.
- Mobile title follows the approved three-line composition. Existing surrounding production sections intentionally retain their visual system. Full data-dependent background/crop/flow fidelity is not accepted yet.
- Authentic artwork, existing query counts and public attribution own the content. No fictional social proof or decorative indexes were added.
- Anti-Slop delivery gate: PARTIAL, not shippable. Direction/authenticity and the inspected community layout pass; complete interactive, live-media, privacy and responsive acceptance remain blocked. Emil accessibility guidance informed native controls, manual pagination, focus outlines, 44px selection targets and static/reduced-motion behavior. No new scroll owner, pinning or Portal/Gallery behavior.

## Remaining moderate dependency exposure

TypeScript ESLint/minimatch and Vitest/mocker are development tooling; PostCSS selector parsing is on the CSS build path. These tools are not being exposed as public development servers. Seroval 1.6.9 is in the TanStack dependency graph and must not be described as dev-only. Its upstream advisories concern serialization of a RegExp built from untrusted pattern syntax into HTML, and serialization of a typed array with an attacker-controlled own constructor. No application serialization call or such object construction was found in the changed Landing owner. This is a bounded exposure assessment, not a repository-wide security clearance. Upstream details: [RegExp advisory](https://github.com/lxsmnsyc/seroval/security/advisories/GHSA-9wx9-5pv9-3349), [typed array advisory](https://github.com/lxsmnsyc/seroval/security/advisories/GHSA-f86p-h4j2-7qgj). Compatible remediation remains debt; no forced upgrades or global rule suppression.

## Release boundary and rollback

Release A is confined to the existing public Landing composition. It does not depend on or enable `VITE_PLP_REDESIGN_ENABLED`; no Gallery CMS, Portal, Member, Admin or Tournament redesign switch was introduced. No schema or backend function was changed.

Production is still serving the recorded deployment. The current backend is unavailable, so this cannot be called a currently working end-to-end rollback baseline. No release commit exists. After service recovery and approved history reconciliation, deploy only from the canonical checkout/branch with `RELEASE_SCOPE=PUBLIC_UI_CHANGE`, all mandatory gates green, the actual source SHA recorded, and the then-current production deployment recorded again. For a failed future rollout, use the supported Vercel rollback to the recorded prior frontend deployment and a normal Git revert; never reset or force-push history. A frontend rollback cannot repair this quota incident.

Release B remains a future isolated release: dynamic activity cards, scroll Gallery, Admin Gallery publishing, responsive story selection and public CMS synchronization. No Release B production work began.
