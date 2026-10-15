# Tournament V2 — Decisions, Invariants and Traceability

**Version date:** 2026-10-10

**Implementation branch:** `codex/tournament-v2` from baseline `45319871e0a7046623ac2a795d5cf9174ae51b46`

## Source-of-truth order

1. Security, data-safety and production-approval constraints.
2. The current approved master plan and its locked decisions.
3. Repository `AGENTS.md`, `docs/architecture/admin-contracts.md`, and release contracts.
4. Verified runtime/data behavior.
5. Current code and tests.
6. The nine V2 specifications, with updates recorded below.
7. Historical assumptions and recommendations.

The original nine V2 documents were untracked user work. They were copied unchanged into the isolated feature worktree before edits; the original copies remain in the canonical checkout.

## Operation-capability matrix

| Operation | Capability boundary |
|---|---|
| Event create/settings, registration, eligibility, roster generation/lock, format configuration, lifecycle/archive | `tournament_management` |
| Tournament list/detail, stage preview/apply/publish/start shared by both workspaces | `tournament_management OR bracket_match` |
| Canonical match result, schedule, result correction and qualifier advancement | `tournament_management OR bracket_match` on these explicit APIs; the bracket capability gains only these match operations, not event/roster/format configuration. Keep the existing Management caller until the V2 UI migration is complete. |
| Legacy bracket create/edit/result/schedule operations | `bracket_match` according to the existing legacy contract |
| Public/member bracket and roster projection | Existing public/member ownership plus field whitelist; no admin capability bypass |

Superadmin continues to follow the existing resolver behavior. Revoked/expired sessions fail at the server boundary.

## LOCKED decisions

| ID | Requirement and approval | Rationale / acceptance invariant | Main owners |
|---|---|---|---|
| D-01 | Two admin sections, one canonical tournament/team/match model — **LOCKED by user, 2026-10-10** | Tournament Management owns event/registration/roster/format/lifecycle; Bracket Match owns match scheduling/results/standings/advancement. Both read the same canonical records. | `src/features/admin/tournaments/`, `src/features/admin/bracket/`, `convex/tournaments.ts`, `convex/tournament_match_handlers.ts` |
| D-02 | One event wizard creates/links room and tournament — **LOCKED by user, 2026-10-10** | Admin configures event identity/type/capacity/dates/format/publication once; repeated create is safe and both IDs read back. | `convex/rooms.ts`, `convex/tournaments.ts`, `TournamentNewPage.tsx` |
| D-03 | New tournament registration is solo; exact quota and manual waitlist — **LOCKED by user, 2026-10-10** | 5v5 target is `teamCapacity × 5`; 1vs1 target is entrants. Waitlist never counts toward quota or enters a bracket. Promotion is explicit, revalidated and audited. | `convex/tournamentParticipation.ts`, `convex/room_registration.ts`, room/tournament registration projections |
| D-04 | Deterministic 5-player role/rank-balanced teams and frozen snapshots — **LOCKED by user, 2026-10-10** | Five distinct players cover EXP/Jungle/Mid/Gold/Roam, preferring primary then supported secondary role. Tier and stars use one scoring function; preview is validated before lock; profile edits do not rewrite a locked roster. Only the 40 real PLP team identities may be used. | `convex/competitiveSelectionModel.ts`, `convex/competitiveTeamGeneration.ts`, `convex/tournament_team_generation_handler.ts`, `src/lib/branded-teams.ts` |
| D-05 | Five formats and mandatory Double Elimination Grand Final Reset — **LOCKED by user, 2026-10-10** | GF1 Upper Champion vs Lower Champion. Upper win ends the tournament. Lower win activates a distinct mandatory reset; no champion/completion until its result, and reset winner is champion. Preserve GF1, BO/result validation, optional preplanned slot and audit/realtime state. | `convex/double_elim_builder.ts`, `convex/tournament_management_preview.ts`, `convex/tournament_match_handlers.ts`, bracket projections |
| D-06 | Canonical schedule ownership and per-match manual override — **LOCKED by user, 2026-10-10** | `tournamentMatches.scheduledAt` is authoritative. Auto-schedule is preview then confirmed apply. Manual edits are server-owned/audited, survive refresh and advancement, and are preserved by later planning unless explicitly replaced. Results never reschedule. | `convex/tournament_match_handlers.ts`, `src/lib/tournament-bridge.ts`, Bracket Match UI |
| D-07 | Stable identity snapshots, clickable roster and privacy whitelist — **LOCKED by user, 2026-10-10** | Canonical roster and logo use stable participant/team IDs and immutable snapshots. Public/member response excludes contact/private fields. Match controls remain independent from the roster trigger. | `convex/tournament_team_helpers.ts`, `convex/tournament_public_projection.ts`, `BracketBoardView.tsx`, canonical admin/member bracket owners |
| D-08 | Lifecycle, capability boundaries and historical preservation — **LOCKED by user, 2026-10-10** | Explicit state transitions, audit, impact previews, archive-first behavior, no silent deletion, and operation-specific `tournament_management` / `bracket_match` grants. Preserve old Season 1/2, 1vs1, Friendly Match and any other published source until verified parity. | `convex/tournament_lifecycle_handlers.ts`, `convex/admin_auth.ts`, legacy facades and history projections |
| D-09 | Workflow-first PLP redesign, responsive and scoped — **LOCKED by user, 2026-10-10** | Replace the old nested page composition for these two experiences only; preserve AdminShell, active PLP tokens, connected bracket and unrelated features. Inspect mobile/tablet/desktop renders. | `src/features/admin/tournaments/`, `src/features/admin/bracket/`, `src/styles.css` (read-only token source) |

## PROPOSED and OPEN decisions

| ID | Status | Decision / constraint | Resolution rule |
|---|---|---|---|
| P-01 | **PROPOSED DEFAULT** | WIB; 20:00 start; one match per slot; BO1 60m, BO3 120m, BO5 180m planning slots; daily window 20:00–00:00; 30m minimum rest. | These are planning defaults from the current master plan, not guaranteed durations and not locked policy. Keep configurable. The older 09-document 20:00–23:00 / 45+15 proposal was superseded in that document. |
| O-01 | **OPEN** | Whether V2 should allow multiple non-archived tournaments per room. | Production has six canonical records on one room and four on another, including duplicate drafts; do not merge/delete or add uniqueness until the event-owner policy is reviewed. |
| O-02 | **OPEN** | Numeric rank-score weights, unknown-rank mapping, fairness thresholds and algorithm version. | Preserve hard constraints and one canonical tier+stars function. Reconcile saved/fallback paths with deterministic tests; do not invent numeric product claims. |
| O-03 | **OPEN** | Rank-star/profile validation edge cases, full eligibility policy, and exact Round Robin points/tie/cross-group seeding rules. | Reuse existing profile/standings contracts unless a reviewed decision changes them. |
| O-04 | **OPEN** | Exact permission for permanent deletion, result correction and restore. | Keep server-side capability checks; archive by default; do not infer superadmin scope. |
| O-05 | **OPEN** | Schedule-source metadata shape, reset-specific BO inheritance, notification policy and reset-slot defaults. | Prefer optional additive match metadata; keep each BO explicit; do not notify or mutate schedules without approved policy. |
| O-06 | **PARTIAL / BLOCKING STAGING RELEASE** | Historical inventory is complete for current room/tournament/player/selection/generation/response/bracket/match/history rows. Latest production deployment SHA and feature-preview staging binding are not verified. | See `14-PRODUCTION-COMPATIBILITY-MANIFEST.md`. Preserve ambiguous individual/Friendly labels. Vercel env API is 403 for this scope and CLI is unavailable; do not deploy a feature preview until the owner verifies its target. |

## Critical requirement traceability

Evidence status is **NOT VERIFIED** until the named tests run and, where relevant, readback/browser evidence exists.

| Requirement | BRD → PRD → FRD | Epic / use case | Current code owner | Required tests / evidence | Status |
|---|---|---|---|---|---|
| R-01 Unified event creation and capacity derivation | BRD § Events → PRD § Create event → FRD § Event creation/update | E1 Event setup / UC-01 Create 32-team event | `tournament_event_handlers.ts`, `tournaments.ts`, `TournamentNewPage.tsx` | Atomic creation, retry idempotency, invalid config, room/tournament link and derived 160-player target readback | PARTIAL — 7 backend integration tests and 2 wizard tests pass; browser/staging readback NOT VERIFIED |
| R-02 Solo registration, exact quota, ordered manual waitlist | BRD § Registration/Capacity → PRD § Registration → FRD § Registration/waitlist | E2 Registration / UC-02 Register; UC-03 Promote waiter | `tournamentParticipation.ts`, `tournament_waitlist_handlers.ts`, `room_registration.ts` | Missing profile, duplicate, full quota, queue order, no auto-promotion, vacancy, audited bypass, capability, privacy | PARTIAL — exact quota/waitlist and promotion tests pass; full 160-player run and browser member journey NOT VERIFIED |
| R-03 Deterministic balanced roster and lock | BRD § Team balance → PRD § Roster generation → FRD § Team generation/roster | E3 Roster / UC-04 Preview, adjust and lock | `competitiveSelectionModel.ts`, `competitiveTeamGeneration.ts`, `tournament_team_generation_handler.ts`, roster projections | Saved/fallback score parity; stars; role coverage; exact unique membership; seeded repeatability; profile-edit immutability; 40-logo limit | PARTIAL — deterministic matching, preview/revalidation, manual swaps, approval and roster lock are implemented; local simulation and Convex integration cover 160 entrants / 32 teams. Backend browser readback remains NOT VERIFIED |
| R-04 Explicit lifecycle and safe recovery | BRD § Lifecycle → PRD § Overview/lifecycle → FRD § Lifecycle/deletion | E4 Lifecycle / UC-05 Transition, complete, archive/restore | `tournament_lifecycle_handlers.ts`, `tournament_management_runtime.ts` | Table-driven allowed/invalid transitions, idempotency, stale revision, no-result-loss, audit and restore blockers | NOT VERIFIED |
| R-05 Five formats and Grand Final Reset | BRD § Format + locked GFR → PRD § Match operations → FRD § Match/advancement + GFR | E5 Bracket engine / UC-06 Resolve DE Grand Final | `double_elim_builder.ts`, `tournament_management_preview.ts`, `tournament_match_handlers.ts` | Both GF1 outcomes; reset activation; no premature completion; BO validation; reset champion; retained GF1; BYE/winner/loser graph | PARTIAL — focused backend tests/typecheck pass; browser/member display and staging remain NOT VERIFIED |
| R-06 Auto/manual scheduling and realtime member/admin readback | BRD § Schedule → PRD § Bracket Match → FRD § Schedule/result | E6 Schedule / UC-07 Preview, apply and override | `tournament_match_handlers.ts`, `tournament_public_projection.ts`, `tournament-bridge.ts`, `TournamentBracketBoard.tsx`, member bracket | Preview purity, timezone, slot/conflict rules, one-match override, audit, refresh, advancement-retains-time, admin/member sync | PARTIAL — local tests cover preview/apply, manual conflict checks, persistence/provenance and display; authenticated admin/member realtime readback remains NOT VERIFIED |
| R-07 Stable team logos and roster dialog | BRD § Identity/roster → PRD § Bracket board → FRD § Privacy/projection | E7 Identity / UC-08 Open roster | `tournament_team_generation_handler.ts`, public/admin projection, `BracketBoardView.tsx`, `TournamentTeamRosterDialog.tsx` | Stable participant ID, rank/stars and five snapshot rows, public whitelist, keyboard/focus/mobile dialog checks | PARTIAL — snapshot/privacy and participant-ID dialog tests pass; 90/90 fixture-rendered visual checks pass; live readback and keyboard/focus browser checks remain NOT VERIFIED |
| R-08 Full Tournament Management and Bracket Match UX | BRD § Scope → PRD § Workspaces → FRD § Client states | E8 Interface / UC-09 Complete admin/member journey | `TournamentListPage.tsx`, `TournamentNewPage.tsx`, `TournamentDetailPage.tsx`, `BracketMatchSection.tsx`, canonical member routes | Browser interactions and screenshots at 360/390/768/1024/1440px; focus, overflow, responsive bracket, loading/error/empty states | PARTIAL — 90/90 fixture-rendered views and 49/49 offline route smoke pass; persistent browser workflows, real auth, backend readback and realtime remain NOT VERIFIED |
| R-09 Historical compatibility and authorization | BRD § Historical/permissions → PRD P0 → FRD § Auth/privacy/recovery | E9 Safety / UC-10 Read historical event / deny unauthorized operation | `convex/admin_auth.ts`, canonical and legacy API facades, public/history projections | Production ID inventory; mixed fixtures; capability matrix; revocation; no private roster fields; no legacy graph mutation | PARTIAL — production inventory, local capability tests and remote V2 function contracts are verified; an invalid admin token is denied on dev. Positive member/admin sessions, revocation and historical browser routes remain NOT VERIFIED; historical mapping is preserved and incomplete |

## Superseded specification statements

- The Grand Final Reset questions in `03-BRD.md`, `04-PRD.md`, `08-IMPLEMENTATION-ROADMAP.md`, and the reset schedule row in `09-BRACKET-SCHEDULING-AND-ROSTER.md` are superseded by D-05.
- The `08-IMPLEMENTATION-ROADMAP.md` statement that implementation was unauthorized is superseded by the current master plan. Production deployment remains unapproved.
- Schedule suggestions in `09-BRACKET-SCHEDULING-AND-ROSTER.md` now follow P-01 while remaining proposed, configurable planning defaults.
