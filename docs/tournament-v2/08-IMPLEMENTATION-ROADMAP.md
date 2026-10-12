# Tournament V2 — Implementation Roadmap

## Evidence labels

- **CONFIRMED USER REQUIREMENT** — fixed V2 guardrail.
- **EXISTING CODE EVIDENCE** — current architecture and testing contract.
- **RECOMMENDATION** — proposed delivery sequence.
- **OPEN DECISION** — must be resolved before the dependent phase.

## Delivery principles

- **CONFIRMED USER REQUIREMENT:** The current master plan authorizes implementation and isolated staging work. Production migration and deployment are not authorized; they remain gated by the required verification and explicit approval.
- Keep canonical tournament/entrant/match ownership and historical compatibility ahead of visual migration.
- Preserve current route shells, API names, validators and capability boundaries while introducing V2 owners.
- Additive schema and feature rollout first; retire legacy writes only after canonical paths and historical read adapters pass.
- Use focused tests first, then relevant typecheck/build/route smoke/release gates for the changed scope. Do not run a repository-wide suite for documentation-only work.

## Phases

| Phase | Scope and commit boundary | Dependencies | Risk |
|---|---|---|---|
| 0. Product and data freeze | Review all nine V2 documents; apply locked decisions from the current master plan; perform authorized read-only record inventory for named and all published events; publish scrubbed compatibility manifest. No production writes. | Staging/production read access and record privacy policy. | **High** — mistaken source classification could damage historical results later. |
| 1. Domain/API contracts | Approve canonical ownership, event-to-room cardinality, lifecycle axes, profile eligibility, API compatibility and audit contract. Add contract fixtures/tests before application changes. | Phase 0, API/permission inventory. | **High** — contract decisions drive schema and route boundaries. |
| 2. Additive backend foundation | Implement one create-event orchestration, shared event settings/capacity, solo authenticated registration, exact quota, main/waitlist state, manual promotion and audit. Keep old facades/readers. | Phase 1; schema inspection; focused Convex tests. | **High** — auth, quota and race safety. |
| 3. Snapshot and team-generation engine | Reconcile rank score paths; define score version/tests; use rank tier+stars, role coverage and deterministic seed; preview/review/manual exception/confirm lock; preserve 40 catalog identities. | Phase 2; reviewed scoring rule; rank/role test vectors. | **High** — competitive fairness and result integrity. |
| 4. Canonical format/stage and bracket contract | Wire five formats, group qualification/tie policy, stage previews, graph preservation, scheduling/result/advancement, mandatory conditional Grand Final Reset and safe recovery to the same match records. Keep legacy bracket adapter. | Phase 1; tie-break policy; Phase 3 roster record. Grand Final Reset behavior is locked. | **High** — graph migration and played-result protection. |
| 5. Tournament Management experience | Build the event list, create-event wizard, overview/readiness, participant/waitlist, team review, format and lifecycle workspaces using PLP tokens and existing AdminShell. | Phases 2–4 contracts; approved UI blueprint. | **Medium-high** — broad workflow and responsive states. |
| 6. Member and public compatibility | Add authenticated solo V2 signup/profile handoff; preserve old room registration readers for historical cohorts; confirm member/public tournament/history projections remain private and consistent. | Phase 2; verified event publication path; compatibility manifest. | **High** — profile identity and cross-cohort behavior. |
| 7. Bracket Match experience | Redesign event/stage selection, schedule/results controls and Round Robin workflow around the existing tournament-style board. Keep old bracket board/read adapter for historical records. | Phase 4; permission model; canonical match readback. | **Medium-high** — responsive board and state coordination. |
| 8. Staging acceptance and migration rehearsal | Test mixed legacy/canonical fixtures, full end-to-end admin/member flows, rollback and readback. Capture visual QA at desktop/tablet/mobile. No production migration until separate approval. | Phases 0–7; working staging environment. | **High** — end-to-end compatibility. |
| 9. Approved rollout and retirement review | Release new-event V2 only after release gates; monitor parity; retire selected old write routes/API internals only with reachability and historical proof. Preserve necessary facades/read adapters. | Written implementation acceptance and explicit release authorization. | **High** — production data and release boundary. |

## Suggested commit boundaries

1. `docs(tournament-v2): freeze product and compatibility contract` — only after review and record inventory.
2. `test(tournament-v2): lock lifecycle, permissions, quota, and compatibility` — contract fixtures and failure cases before behavior.
3. `feat(tournament-v2): add event and solo registration contracts` — additive server/API ownership; old endpoints retained.
4. `feat(tournament-v2): add deterministic roster preview and lock` — score reconciliation, tests, role/rank snapshots, identity validation.
5. `feat(tournament-v2): add stage and match recovery-safe workflows` — formats, graph, result/readback, audit.
6. `feat(admin): add tournament event workspace` — create, registration, roster, format and lifecycle UI.
7. `feat(member): add authenticated solo event registration` — profile reuse and compatibility behavior.
8. `feat(admin): redesign bracket match workspace` — selector and workflow around preserved graph board.
9. `chore(tournament-v2): retire proven legacy write surfaces` — exact reviewed deletion/redirect list only after staging evidence.

Each commit must remain within the touched domain and preserve the registered api.* contracts unless a separately reviewed migration changes them.

## Test and verification strategy

**EXISTING CODE EVIDENCE:** Repository rules require tests-first changes, explicit state-machine fixtures, stable Convex API contracts and capability denial/persistence tests. Existing bracket pairing, lifecycle, tournament generation, tournament format, history, route and UI fixtures provide useful starting points.

**RECOMMENDATION:**

1. Write failing domain tests for lifecycle transitions, exact quota, no silent capacity reduction, manual promotion, rank-star scoring, role assignment, unique identity and deterministic seed before implementation.
2. Test Convex mutations for authorization and transaction/no-partial-write behavior; test stale preview and concurrent promotion conflicts.
3. Keep existing legacy bracket, BYE, winner/loser graph, standings, MVP, schedule, result and public projection tests green.
4. Add mixed historical/canonical fixtures based on the verified production inventory; assert no historical source row changes.
5. Run focused component lifecycle tests for loading, permission denial/revocation, draft preservation, retry/conflict, mobile control behavior and member profile handoff.
6. Run scoped typecheck/build and route smoke. Before release, follow the repository's mandatory `RELEASE_SCOPE=... npm run release:check` contract and compatible Convex-before-frontend deployment order if the backend contract changed.
7. Manually inspect implemented designs at ~1440px, ~768px, ~390px and ~360px with authentic PLP identities and realistic names. Successful build alone is not visual acceptance.

No tests were added or run for this documentation-only phase.

## Release gates

- Product decisions and record inventory are signed off.
- No open P0 historical classification, auth or scoring questions remain.
- API facade/path/validator/guard contracts pass.
- Member registration → persistence → destination render passes end to end.
- Registration-close snapshot, generation, review, lock and post-lock profile immutability pass.
- Every format and stage graph reads/writes the same canonical records; all result and advancement states read back after refresh.
- Double Elimination Grand Final 1 Upper win completes; Lower win activates a mandatory reset; reset winner becomes champion; both outcomes preserve Grand Final 1.
- Historical rows and bracket graph comparison is unchanged across staging rehearsal.
- Archive/restore/delete impact contracts and no-result-loss recovery pass.
- Responsive, keyboard, focus, reduced-motion and visual review pass in the existing PLP system.
- Repository release checks pass and an explicitly authorized deployment plan identifies exact project/environment, commit, order and rollback.

## Primary risks and mitigations

| Risk | Mitigation |
|---|---|
| Live event is misclassified from a name/route | Require stable-ID inventory and record-owner review before migration. |
| Room, tournament and registration status diverge | One mutation owner and explicit derived state; add reconciliation tests and report. |
| Team scoring ignores stars or saved/fallback paths differ | Reconcile one score function/version and test both input sources against the same vectors. |
| Event capacity changes orphan members | Preview impact; reject unsafe decreases; never auto-drop entries. |
| Promotion behaves as hidden substitution | Promote one explicit waiter into a verified vacancy; preserve existing main record and audit. |
| Roster edit changes already-published results | Lock after confirmation; enforce graph/result-aware guards on the backend. |
| Legacy public API removal breaks historical route | Keep facade and read adapter until all callers/records are proven migrated. |
| Delete cascade misses dependent rows | Inventory full dependency set; archive first; permanent deletion behind authorization and preview. |
| Full UI redesign disrupts unrelated AdminShell | Scope styles and routes to two sections; no global tokens or shell rewrite. |
| Bracket is flattened or unusable on mobile | Preserve graph renderer; validate connected layout at realistic widths before changing presentation. |

## Open decisions before Phase 1

- Live production row-level inventory and staging data refresh availability.
- One active tournament per room versus multiple.
- Exact eligibility policy and rank-star validation source.
- Rank-score version/objectives, tested fairness thresholds and algorithm version retention.
- Round Robin points/tie-breaker policy and cross-group seeding.
- Allowed roles/capabilities for permanent deletion, restore and result correction.
- Notification requirements for registration, promotion, schedule and result.
- Feature gating and rollback mechanism for rollout.

## Bracket scheduling and roster-preview roadmap addendum

- **Phase 1 dependency:** Approve schedule ownership, timezone handling, manual source/revision semantics, manual correction policy, public roster fields and bracket_match write grants.
- **Phase 4 dependency:** Carry canonical identity snapshots and scheduledAt through the match projection/bridge. Preserve winner/loser advancement and ensure target times do not change.
- **Phase 7 implementation:** Add canonical schedule preview/apply, single-match manual override, impact preview for dependent reschedules, admin/member roster-popup wiring and logo coverage in standings. Retain the legacy UI/API while historical records require it.
- **Phase 8 acceptance gate:** Pass every measurable scenario in 09-BRACKET-SCHEDULING-AND-ROSTER.md across mixed historical/canonical fixtures, desktop/mobile, permission boundaries and public privacy projections.
- **Release risk:** Schedule-source metadata is absent from existing rows; do not infer that an existing schedule is safe to overwrite. Missing schedule times/projections and capability mismatch must be resolved before rollout.

## Local milestone state — 2026-10-11

- **Phase A:** bounded production aggregate inventory and staging Convex data isolation were verified earlier. The production owner mapping remains partial. The user deferred staging deployment; no deployment occurred.
- **Phase B:** local implementation covers atomic event creation, solo registration, exact quota, manual waitlist, eligibility, capacity changes, deterministic role/rank balancing, review/lock, lifecycle, archive/restore and controlled substitutions. Focused Convex integrations cover a 160-player / 32-team roster. Full capability-matrix and browser member-to-admin scenarios remain NOT VERIFIED.
- **Phase C:** local implementation covers all five format plans, advancement, Grand Final Reset and its correction preview/confirm path, graph-aware automatic scheduling, per-match manual overrides and conflict checks. Domain and integration suites cover state transitions; rendered realtime behavior remains NOT VERIFIED.
- **Phase D/E:** the Tournament Management and Bracket Match workspaces, event wizard, participant/waitlist controls, roster review, connected bracket, schedule/result controls, logos and stable-ID roster dialog are implemented locally. The isolated fixture harness renders actual PLP components; responsive screenshot inspection is BLOCKED because the existing Ego taskspace is unavailable.
- **Phase F/G:** staging is deferred at the user's direction; no deployment occurred. Production remains unauthorized. Current full-suite, build, lint, route, browser and staging evidence is recorded in `12-QA-EVIDENCE.md` and must not be inferred from earlier checkpoints.
