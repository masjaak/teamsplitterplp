# Tournament V2 — Migration and Decommission Plan

## Evidence labels

- **CONFIRMED USER REQUIREMENT** — migration constraint set by the user.
- **EXISTING CODE EVIDENCE** — current data/read/write contract.
- **RECOMMENDATION** — proposed non-destructive sequence.
- **OPEN DECISION** — requires live inventory or approval before execution.

## Migration principles

- **CONFIRMED USER REQUIREMENT:** Preserve historical tournament records and valid competitive data. Do not delete production data. Do not assume all events share the same model.
- **CONFIRMED USER REQUIREMENT:** Keep legacy implementation only until canonical V2 read/write paths are verified; compatibility must protect old records in the meantime.
- **EXISTING CODE EVIDENCE:** Room/player records, room-scoped brackets/matches, canonical tournaments/stages/participants/matches, and player history tables coexist. Existing schema evolution guidance requires optional fields until all old rows/readers are migrated.
- **RECOMMENDATION:** Prefer read adapters and additive optional fields first. Backfill only with an idempotent, dry-run-reviewed mapping. Preserve source IDs and raw historical records throughout rollout.
- **EXISTING CODE / PRODUCTION EVIDENCE:** A bounded read-only inventory of production rooms, tournaments, players, participant/stage/match rows, legacy brackets and history tables was completed on 2026-10-10. The scrubbed mapping is in [14-PRODUCTION-COMPATIBILITY-MANIFEST.md](14-PRODUCTION-COMPATIBILITY-MANIFEST.md). No production data was changed. The Vercel preview environment binding and latest production deployment SHA remain unverified; row migrations and rollout are still out of scope without a separate approval.

## Old-to-new workflow map

| Current workflow | V2 destination | Compatibility approach |
|---|---|---|
| Create room in Room Management, then create a tournament from that room | One Create Event workflow | Orchestration creates/links the room and canonical tournament together. Old APIs remain adapters until all callers migrate. |
| Room public registration plus team/party preferences | Solo authenticated V2 event registration | New V2 UI/server path accepts only solo signup. Historical registrations and existing public room readers remain compatible for legacy events. |
| Room players roster and Split Team assignment | Eligibility/main/waitlist then canonical tournament roster | Keep room player IDs as registration provenance; snapshot closed cohort into canonical participant/team records only on confirmed lock. Do not copy a room assignment into tournament state without explicit mapping. |
| Tournament detail tabs for participants, format, matches and settings | Task-focused event workspaces | Preserve API/data ownership; replace the old page composition only after route and permission proof. |
| Canonical tournament-stage bracket builder | Bracket Match event/stage workspace | Continue using canonical stages/matches, revisions, preview token and roster fingerprint. |
| Room-scoped legacy bracket CRUD | Historical compatibility read path and controlled legacy operations during migration | Keep the old graph reader for all mapped records. Retire legacy write UI only after V2 equivalent and historical read parity pass acceptance. |
| Legacy player history backfill and direct history rows | Mixed legacy/canonical history projection | Preserve existing history rows; do not duplicate or delete when new canonical projections become available. |
| Admin room delete/cascade | Archive-first lifecycle and verified delete preview | Do not reuse the existing partial cascade as the V2 permanent deletion contract. Inventory all dependencies first. |

## Historical compatibility matrix

| Historical cohort | Checked-in evidence | Migration/read plan | Blocker |
|---|---|---|---|
| Season 1 / Turnamen 1 (`afterbedtimemabar`) | Production room `jd7adskyewkq10xemnpnn6et6h87e144`, 50 `players` rows, 10 distinct mutable `teamName` values; no canonical tournament, legacy bracket/match, or direct history rows found. Source code still maps the room to Turnamen 1. | Keep room/player read path; do not synthesize a missing bracket or backfill results. Preserve all 50 registration rows and team labels. | Competition owner must confirm whether this room alone represents the historical Season 1 tournament; no score graph was found. |
| Season 2 (`pakloginpakseason2`) | Production room `jd76hpsa78rdt2gqpmd85t6g71885j85`, 20 player rows, 13 mutable team labels; one finished legacy DE bracket `jn775q249s41tzthcm3qh2pjt1887pvy` with 30 finished match rows and a terminal Grand Final. No canonical tournament/direct history rows. | Preserve room/player/bracket/match IDs, winner/loser edges and legacy `matchTime`; do not retrofit the new reset rule into this completed historical bracket. | Historical award interpretation remains source-code evidence; authenticated display route was not exercised. |
| 1vs1 Tournament | No event with the exact label was found. Two individual-mode `TURNAMEN 17 AGUSTUS` canonical records exist: one completed 64-entrant SE (63 finished matches); another archived RR→SE (64 entrants, 2,079 scheduled-status matches, no results or schedule timestamps). | Preserve both individual entrant sets and their distinct tournament IDs; never convert them into 5-player teams. | Owner must identify whether either event is the referenced 1vs1 Tournament. |
| Friendly Match | No matching room, canonical tournament, or `Friendly Match List` bracket was found in the complete six-room/eleven-tournament/one-bracket inventory. `2dogru` is an archived 35-player rematch room with no bracket/tournament. | Preserve `2dogru` as its current room/player record family; keep the legacy Friendly Match reader for any later-discovered record. | Exact Friendly Match record remains unidentified. |
| Other published tournaments | Eleven canonical tournaments were found across the Season 3 and 17 Agustus rooms; the Season 3 room has six linked tournament records. One archived 32-team RR stage has 496 scheduled-status matches but no `scheduledAt`, result, roster IDs or catalog identities. | Preserve every tournament/stage/match row and exact relationship. Treat duplicated, draft, archived and incomplete records as separate source records; no merging/backfill. | One archived 64-individual event has 2,079 scheduled-status matches and no results/timestamps; publication/identity semantics need owner review. |

**CONFIRMED USER REQUIREMENT:** Do not modify current tournament records as part of this phase. The table above is a source-path map, not authorization to migrate any production row.

**LOCKED Grand Final compatibility rule:** Add conditional reset behavior for new canonical Double Elimination events without rewriting historical Grand Final results. Grand Final 1 remains an immutable match/result; old legacy and canonical events retain their existing source graph and completion semantics unless a separately reviewed migration establishes a record-specific mapping.

## Proposed compatibility architecture

1. **Read adapters first:** Bracket Match can select canonical tournament/stage records or a legacy room bracket through explicit record-source metadata. Public/member historical reads remain on the original source until equivalent parity is proven.
2. **Stable provenance:** If a legacy record is ever mapped into a canonical read projection, retain source room/bracket/match IDs, original format/status, and a reversible mapping record. Do not create a second editable copy of the result.
3. **Canonical V2 writes for new events:** New events write through the V2 orchestrator to one room/tournament pair, canonical participants/stages/matches and audit records. Do not write a parallel legacy bracket for new events.
4. **Legacy writes remain bounded:** Existing legacy API facades/validators and selected old operations stay intact while published legacy events depend on them. New V2 UI must not invoke old room Split Team or legacy bracket creation for a canonical event.
5. **Retire by proof:** Remove/redirect legacy write UI only after dynamic route, direct URL, script, public-route, cron, job and API caller audits; all relevant records have a working canonical/adapted read path; and rollback has been exercised in staging.

## Legacy code retirement candidates

These are candidates for later retirement or redirect—not approved deletions.

| Candidate | Why it may be retired | Required proof before retirement |
|---|---|---|
| Separate `/admin/tournaments/rooms` and `/legacy` creation/configuration entry points | V2 event creation owns room and tournament orchestration. | No unrelated room-management use remains; direct URLs and admin nav are migrated; old room APIs remain compatible. |
| `TournamentNewPage` room-picker flow | It requires the operator to create/select a room before tournament creation. | New event wizard creates/links correctly; existing draft/edit links resolve; route alias/rollback is defined. |
| `LegacyRoomToolsPage` competitive selection and room Split Team UI for tournament events | V2 has one roster-generation/review path. | Confirm no non-tournament Mabar users depend on Split Team; replace every in-scope action and verify old room data read path. |
| Legacy bracket create/edit/result UI for events already moved to canonical records | V2 Bracket Match owns new match writes. | Per-record migration/read adapter parity, graph/score/schedule/MVP verification, auth parity and route telemetry. Keep legacy read presentation if historical data still requires it. |
| `BracketAdminSection`/legacy editors and old public registrations | Legacy operational owners may no longer be needed for new events. | Prove no published historical/public/member path requires them; keep API facade adapters if stable clients/contracts still need names. |

**EXISTING CODE EVIDENCE:** `convex/brackets.ts`, `convex/rooms.ts`, `convex/players.ts`, and `convex/tournaments.ts` are registered API compatibility facades with contract fixtures. Do not remove function registrations merely because a UI page moved. Keep `BracketBoardView`, canonical `TournamentBracketBoard`, and `tournament-bridge.ts` where they preserve proven presentation/projection value.

## Schema change strategy

- First inventory actual production document shapes, all indexed/optional fields and every current reader. Do not perform broad “normalize everything” migrations.
- Prefer optional fields for event type/capacity relationships, registration state/order, immutable eligibility/profile snapshots, generation algorithm/seed metadata and restoration state, only where current fields cannot express the owner contract.
- Keep old fields and fallback parsing until every reader and writer has been verified on the new contract. Add no required field to populated tables without a separately reviewed full backfill and deploy-order plan.
- Use the existing revision/preview-token pattern for any destructive or graph-affecting update. Backfill dry runs must report exact affected IDs/counts and preserve source values.
- If the production inventory shows no schema change is required for a subset of V2, prefer mapping onto existing fields rather than adding unused abstractions.

## Non-destructive migration sequence

1. **Read-only inventory:** On a confirmed authorized deployment, enumerate each named historical event and every published event by stable ID; capture table family, graph links, result counts and status without exposing member PII. Save a protected inventory artifact.
2. **Data classification review:** Product/admin owners review legacy-room, canonical-tournament, mixed and orphan buckets. Resolve ambiguous rows; no mutation.
3. **Contract/fixtures:** Convert verified mappings into scrubbed fixtures and compatibility tests. Freeze API/permission expectations.
4. **Additive backend:** Add V2 operations and optional fields alongside current facades. New V2 events use canonical writes only. Do not modify old production rows.
5. **Staging backfill rehearsal:** Dry-run one-to-one mapping, compare before/after record and graph counts, test rollback and history/public readback. Production rollout requires a separate explicit authorization.
6. **Staging UI acceptance:** Exercise event creation, member signup, capacity full, waitlist promotion, team preview/lock, every format, result flow and archive/restore with seeded mixed legacy/canonical fixtures.
7. **Cohort rollout:** Enable V2 for new events in staging first; production rollout only after approval and release gates. Keep legacy selectors/read paths active for historical cohorts.
8. **Retirement review:** After observed usage and compatibility proof, submit exact route/API/file deletion list for review. Remove only proven-unreachable write UI; keep read adapters and facades required by historical or stable callers.

## Regression checklist

- Historical Season 1/2 room, roster, bracket, result, MVP/history labels and public route read correctly.
- Actual 1vs1 record remains one-player entrants with no team conversion.
- Friendly match list preserves order, schedule and result semantics.
- Every other published event is mapped by ID and retains the exact winner/loser progression.
- Existing api.* names, validators, permissions and error messages remain compatible where required.
- New event create/open/close/full/waitlist/promotion/lock works after refresh and under concurrent admin action.
- No new signup accepts a team/party payload.
- Existing user profile edits cannot change closed registration or locked team snapshots.
- 5v5 exact target, deterministic seed, role coverage and rank-star balancing are covered for 12/16/32/40-team examples.
- All five formats produce expected stage graphs, standings, ties, qualifiers and advancement.
- Played results are unchanged after capacity/format/recovery operations that are allowed; blocked operations leave all tables unchanged.
- Archive and restore preserve public/history records; deletion preview includes all room-linked tables.
- Public/member privacy, admin capability boundaries and revoked-session behavior pass.
- Visual, keyboard, mobile/tablet and reduced-motion review follows `06-UI-UX-BLUEPRINT.md`.

## Staging acceptance and rollback

**Staging acceptance gates:**

1. One event creation creates one correct linked room/tournament pair, with no duplicate under retry.
2. Snapshot, waitlist, generation, role/rank data and canonical matches read back after refresh.
3. All legacy record cohorts render through their original source or a verified adapter.
4. Authorization, focused regression tests, typecheck/build, route smoke and required release checks pass for the implementation branch.
5. Side-by-side inventory shows no missing historical rows or graph edges.

**Rollback recommendation:** Keep the old admin routes and backend facades deployable behind route/config gating until V2 is accepted. Roll back the UI to old read/write owners if a canonical readback or permission gate fails; do not reverse or delete newly written result rows. Disable new V2 event creation while preserving the created event and audit trail for repair. Any data migration rollback must use the pre-migration source snapshot and tested reverse mapping; never use a broad restore to overwrite new legitimate activity.

**OPEN DECISION:** Production migration, feature-flag mechanism, inventory artifact location/retention and exact rollback owner require approval in implementation/release planning. No production migration or deployment is authorized by this documentation phase.

## Canonical schedule and roster compatibility addendum

- Legacy bracket schedules use room-scoped matchTime ISO values and the legacy scheduler; canonical tournament matches use scheduledAt epoch milliseconds. Keep these read/write families separate. A formatting adapter may present both, but do not dual-write them.
- Legacy schedules and tournament matches without schedule-source metadata have unknown ownership. Preserve their current time and treat it as locked for automatic planning until an admin reviews/selects it.
- The current canonical public projection returns scheduledAt, but the frontend tournament bridge drops it. Migration acceptance must verify projection → bridge → admin/member display and refresh readback before legacy schedule readers are retired.
- The legacy TeamLineupSheet reads players by mutable team_name. Keep it for legacy brackets only. Canonical popup data must use participant IDs, catalog identity snapshots, roster player IDs and role snapshots. Public/member roster reads require a whitelist.
- Keep the existing schedule and result API paths/validators while adding preview/apply, override metadata or roster queries. Canonical match result/schedule/correction and qualifier advancement now accept only the explicit `tournament_management OR bracket_match` operation set. Keep configuration and registration behind tournament_management.
- The legacy computeAutoSchedule tests do not prove canonical scheduling. Add canonical dependency, conflict, override persistence, advancement-retains-time and privacy tests before retiring legacy schedule UI.

Detailed compatibility and acceptance rules are in [09-BRACKET-SCHEDULING-AND-ROSTER.md](09-BRACKET-SCHEDULING-AND-ROSTER.md).

## Current implementation and inventory boundary — 2026-10-10

- Read-only production inventory is recorded in `14-PRODUCTION-COMPATIBILITY-MANIFEST.md`. The manifest contains aggregate IDs/counts and source classifications only; it does not expose member names or contact data.
- Local schema edits are additive and optional: V2 registration ownership/queue fields and canonical roster snapshots. No schema/data migration, production write, staging write or deployment has occurred.
- V2 compatibility adapters remain in place. The original canonical checkout's untracked `docs/tournament-v2/` folder is untouched; this feature worktree holds a separate copy.
- Historical labels for 1vs1 and Friendly Match are still ambiguous in live records. Do not migrate/relabel them until event-owner mapping and read-route regression are complete.
