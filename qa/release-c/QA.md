# Release C — Admin batch QA (2026-11-30)

This is a partial workstream checkpoint, not final product acceptance.

| Scenario | Environment | Test type | Result | Evidence |
|---|---|---|---|---|
| Git handover | canonical | local/remote inspection | PASS | clean 130162b at takeover, later 32559f4/a0af323 preserved |
| Live-summary migration contract | local | Vitest source contract | PASS 3/3 | scripts/public-landing-summary-live.test.ts |
| Current summary definition | DEV/PROD | read-only SQL | DEV live / PROD snapshot | tracker; no migration applied by this batch |
| Tim actions/readback | local | mounted mocked Convex + Supabase | PASS | TeamManagement lifecycle/Supabase suites |
| Review transitions/search | local | mounted reactive fixtures | PASS | ReviewApproval.reactive.test.tsx |
| Architecture + token contracts | local | Vitest | PASS 78/78 | /private/tmp/plp-admin-architecture.log |
| Focused final Admin tests | local | Vitest | PASS 28/28 | /private/tmp/plp-admin-targeted-final.log |
| Full pre-token suite | local, sockets allowed | Vitest | PASS 4851/4851 | /private/tmp/plp-release-c-tests-final.log |
| Stable batch suite | local, sockets allowed | Vitest | PASS 4852/4852 | /private/tmp/plp-release-c-tests-stable.log |
| Guard props/absence/lookalikes | local | Vitest TDD | PASS 31/31; full suite 4856/4856 | /private/tmp/plp-release-guard-green.log, /private/tmp/plp-release-c-guard-full-tests.log |
| Typecheck + API contracts | local | TypeScript/contract checks | PASS | /private/tmp/plp-release-c-typecheck.log |
| Local + production-bound build | local | Vite/production binding guard | PASS | /private/tmp/plp-release-c-production-build.log |
| Critical routes | local | offline smoke | PASS 52/52 | /private/tmp/plp-release-c-smoke.log |
| Admin responsive content | local | actual component fixtures | PASS measured six widths | admin-teams/metrics.json, admin-reviews/metrics.json |
| Public artifact/visual guard | local | built artifact/screenshots | PASS 211 files; desktop 0.000%, mobile 0.146% | /private/tmp/plp-release-c-artifact.log, /private/tmp/plp-release-c-public-visual.log |
| Admin saved login/catalog | PROD | read-only authenticated browser | PASS | team baseline captures; requested widths only, actual CSS widths not recorded; no toggle |
| Tim/review authenticated writes | DEV/PROD | real E2E | NOT RUN | no production mutation used as test |
| Member login | DEV acceptance browser | authenticated SDK/query | PASS Clerk login; profile absent | username daddymisswar, profile query success/null; loader issue under investigation |
| Acceptance A/B | DEV | authenticated full journeys | NOT RUN | still required |
| Physical native push/PWA | device | physical device | NOT RUN | still required |

## Visual evidence and limits

Source exports inspected: erBLG/pfE21 (Tim), HCVc6/J5VvA (Moderasi Review).
Native JSON inventory: design-inventory.json (194 roots; 17 main groups × six widths).
Original design documents were not modified. Pencil MCP was unavailable because of quota;
existing native exports remain available.

After captures use the real page components with synthetic data, without the full Admin
shell. This isolates page content comparison. Before Tim captures use authenticated
production read-only. Filenames now mark requested widths; actual CSS viewport was
not recorded for those captures. They are not a pixel-diff comparison.
Review before-runtime capture was not collected. No pixel-perfect claim is made.

Both pages: actual widths 1920/1440/1024/768/390/320, horizontal overflow 0. Browser
assertions verify the actual scoped palette. Images reviewed at 390 and 1440. Existing
local fonts are reused. Reject text contrast was corrected after screenshot inspection.

Interaction checks: review search -> filtered-empty feedback; status dropdown -> opens;
Approved (0) -> filtered-empty feedback; Escape -> closes the dropdown. Persistent
mutations/failed acknowledgment/external canonical updates are component tests, not live
browser writes. Catalog toggle controls retain their mounted persistence/readback tests.

Intentional design differences preserve real logos, counts, per-row catalog actions,
review avatars/flags/reasons/visibility actions, and the default Semua status filter.
No draft notification or broadcast was sent. No active or historical event was changed.

## Release gate and Preview follow-up

6731af1 is committed/pushed. Its official release:check passed steps 1–9, then
FAILED because the public source guard required an attribute-free CommunityEditorial
tag. Existing source already supplies its published image prop. Props/multiline
regressions failed first; the fix checks a JSX name boundary and still rejects absent
or lookalike components. No public component or visual threshold changed.

Canonical Preview was failing the staging-binding prebuild guard. Nine validated
public DEV values were installed only for that Preview branch. READY deployment:
dpl_6yPaDTp99DSmGfchRnztdkdJGL1b, source 6731af1. Production env unchanged.
Owner screenshot shows production Home as DaddyMissWar in a separate browser space;
it is not DEV E2E evidence. The acceptance space is handed to the owner for DEV login.

## P0 production result

All ten official release:check steps PASS on clean, pushed 25012ac, including 4856
tests, production build/artifact, public visual/Hermes isolation and offline smoke
52/52. Reviewed SQL `20261130120000` applied once to suvtgnqkjbafvaqcnpes.
Function definition now reads live documents. Anonymous RPC and authoritative SELECT
agree at inspection: members 1002, active rooms 5, seasons 10, cities 297, reviews 20.
Source snapshot marker is absent. `/about` renders the four aggregate values; Landing
renders the current first public review from that RPC. Landing does not display the
aggregate stats prop in its approved composition; no new stats UI was added.

Production browser facts recorded actual CSS widths **1309** and **291** when 1440
and 320 were requested (native browser zoom). These requested widths are NOT counted
as tested production viewports. Both actual widths had zero overflow. Admin after
fixtures separately assert their actual requested viewport widths.

Evidence/rollback: `p0-production/verification.json`, `browser-facts.json`, screenshots,
and `rollback-summary.sql` (exact pre-change deployed function). No frontend/runtime
redeploy for this SQL release. Frontend remains GngTp7..., runtime inspected ACTIVE v15.
