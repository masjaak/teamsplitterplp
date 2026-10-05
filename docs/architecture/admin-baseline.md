# Admin baseline

Audit source: `/Users/masjak/Developer/teamsplitterplp-hermes-release`, branch
`production/plp-canonical`, HEAD `76aa9b98661414f3132c9f0796b136505a68f710`.
The initial worktree was clean, including untracked files. No upstream is configured.
Remote canonical HEAD was `b20faf12d4fa1787d864b6fec868c3bb4222f4ce`; remote default
HEAD was `f32fab00875a6c858cf9233e47cf192a111d303e`. Do not replace local history.

Production provenance was read from Vercel: project `prj_q1DQnttZX1oNNRWi8UQlmuhRAZjZ`,
team `team_E99dpe08xO9ya2nG299DLdit`, deployment
`dpl_FPLKtQpZV3TYdXijYjuB8arTq6Wk`, alias `pakloginpak.web.id`, READY,
Git SHA identical to baseline. This deployment ID is historical evidence, not a release rule.
Production Convex target is `mellow-ermine-742`; production build explicitly uses its
cloud/site URLs. `.env.local` contains only a Vercel OIDC token, not a Convex target.
No production schema or data mutation has been performed by the coordinator.

## Acceptance contract

Architecture checkpoints preserve rendered DOM/classes, URLs, public Convex names,
schema, permissions, defaults, member behavior, and Hermes semantics. Domain movement
and behavior/security corrections have separate diffs and commits. Every checkpoint
uses observe → classify → plan → change → test → compare → commit.

Success requires thin admin route shells, coherent feature owners, executable route,
capability, API, size and import contracts, and unchanged existing green systems.
Tournament behavior work starts after structural gates pass. Cancellation overrides
assignment; individual mode cannot expose party or team identity; assignments project
reactively from tournament participants without profile synchronization writes.

## Baseline checks

| Gate | Initial result |
| --- | --- |
| Entire Vitest suite (default + Convex integration) | PASS: 310 files, 3,525 tests |
| Typecheck | PASS |
| Existing Convex source/generated contract | PASS: 36 critical references, 18 Landing Assets references; 70 anyApi usages remain |
| Stable routes | PASS: 29 routes |
| Profile responsive CSS fixture | PASS: 360/390/430/1280/1440px |
| Production build | PASS after allowing local prerender server |
| Public artifact | PASS: 138 files |
| Public visual | PASS with viewport-image readiness: desktop 0.045%, mobile 0.000%; unchanged PNG baselines; all six widths pass |
| Hermes isolation | Build/artifact passed; original networkidle visual step timed out |
| Browser route smoke | 25 public/admin entry points hydrated; auth callback/app launch routes are blocked locally because the production Clerk key rejects localhost origins |
| Release guard | Initial identity/clean status captured; rerun after audit commit |
| Authenticated admin/member browser flows | Not covered by existing release suite; separate proof required |

Sandbox attempts could not bind the prerender server or launch Chrome. These are
execution-environment failures, not application regressions; repeat with approved
permissions before concluding build or visual status. Public PNG baselines are unchanged.

## Observed current feature status

Community showcase upload is ACTIVE_BROKEN by the user's production report. Local
component and storage persistence coverage is green; that does not establish production
success. Required proof: file → signed storage upload → mutation → persisted settings →
admin readback → refresh → image render. Existing redacted diagnostics remain until
the real failing boundary is proven.

Other sections are reachable; authenticated production health is UNKNOWN until exercised.
The baseline release smoke starts an anonymous Chrome profile and may pass at login gates.
The Profile visual script uses a CSS fixture, not the authenticated profile page.

## Proven issues; keep separate from structural changes

- Dashboard nav uses absent `dashboard` capability, while existing tests intentionally
  hide it for regular admins. Route/backend accept any active admin. Resolve policy explicitly.
- Backend already reexports the frontend capability registry; reuse it.
- AdminShell checks session expiry, not section capabilities. Many backend section
  endpoints use authentication without section authorization.
- Canonical route implementations live in reachable legacy route files.
- Individual tournaments expose party settings from the room; registration guards do likewise.
- Generated tournament roles are discarded; legacy player assignedRole is room scoped.
- Canonical generated-team ownership does not lock member edit/leave mutations.
- Duplicate canonical entrant identities can reach generation; fallback rank scoring
  differs from saved selections; preferred teammate intent is not consumed by generation.
- Party preference currently prevents invited teammates from independently joining.
- Invalid registration can still project an old assigned team; missing roster members
  are synthesized as eligible by readiness.
- Profile does not consume tournament participation. Existing room query picks one
  tournament, so a profile projection must enumerate multiple tournaments.
- Room registration events currently leave tournament status unchanged. Preserve this
  compatibility boundary during structural work; draft public tournaments are hidden.

CommunityForm currently auto-creates an inactive Season 3 record on a superadmin visit
when absent. This existing side effect must not be mistaken for a read-only route.

## Execution findings

Local configuration lacked Clerk browser settings. Browser-public Clerk/Convex configuration was recovered from the deployed canonical artifact into ignored .env.production.local; sensitive Vercel environment placeholders were not used. The production Clerk key is restricted to `pakloginpak.web.id`; local smoke auth routes receive Clerk HTTP 400 on localhost. All other 25 tested public/admin routes hydrated without runtime errors. This prevents local authenticated auth-route proof; it does not establish a source regression. Original visual networkidle timed out despite hydrated DOM and loaded fonts, with many offscreen images pending. The harness now waits for visible images; its regression check is green and pixel comparison passes without replacing baselines. Concurrent heavyweight validation caused timeout-only failures; run heavyweight gates serially with bounded workers on this machine. These execution findings do not change product behavior.

Serialized audit validation: 311 files / 3,526 tests PASS (baseline plus visible-image readiness regression). The initial 310-file baseline remains the comparison point.

## Admin shell checkpoint

`src/components/admin/AdminNav.tsx` was reduced from 1,038 lines to a one-line compatibility facade. Its existing shell, header, sidebar, search, and notification responsibilities now live in five feature modules; the largest is 249 lines. The old public `AdminShell` and `AdminNav` imports still resolve.

| Gate after shell extraction | Result |
| --- | --- |
| Full suite | PASS: 312 files, 3,529 tests |
| Typecheck + Convex contract | PASS: 36 critical references; all 18 Landing Assets references covered |
| Production build | PASS; target Convex remains `mellow-ermine-742` |
| Public artifact | PASS: 138 files |
| Stable routes | PASS: 29 routes |
| Public visual | PASS unchanged baselines: desktop 0.045%, mobile 0.000%, six viewport widths |
| Profile responsive visual | PASS: 360/390/430/1280/1440px; avatar center delta ≤1px, no overflow |
| Route smoke | 32 routes hydrated; four auth callback/app launch cases fail because the production Clerk key rejects localhost origins |
| Community upload | Still ACTIVE_BROKEN pending production upload/save/refresh/readback proof |

## Analytics checkpoint

The former 376-line `/admin/distribution` route owned the Community Analytics UI, while `/admin/analytics` duplicated the same login and shell logic. Both route shells now delegate to `AnalyticsAdminPage`; `CommunityAnalytics` owns the data workflow and rendering. Route modules are 11 and 13 lines, and feature modules are 25 and 343 lines.

Validation after the extraction: **312 files / 3,531 tests PASS**, typecheck and Convex contracts PASS, production build PASS, and public artifact PASS (143 files). All 32 route-smoke successes remain; auth callback/app launch continue to report the documented local Clerk origin restriction.
