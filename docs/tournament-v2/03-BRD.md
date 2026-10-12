# Tournament V2 — Business Requirements Document

## Evidence labels

- **CONFIRMED USER REQUIREMENT** — fixed for V2 by the user.
- **EXISTING CODE EVIDENCE** — current implementation or documented contract.
- **RECOMMENDATION** — proposed business treatment.
- **OPEN DECISION** — unresolved policy requiring a decision or evidence.

## Business objectives

**CONFIRMED USER REQUIREMENT**

1. Rebuild tournament management and bracket-match operations as one coherent V2 workflow.
2. Keep Tournament Management and Bracket Match as separate admin sections with shared canonical tournament, team/entrant and match records.
3. Protect every valid historical tournament, match, roster, score and identity; do not delete production history.
4. Make new event creation, solo member registration, capacity, waiting list, team generation, format, bracket and lifecycle rules clear and enforceable.
5. Preserve authentication, authorization, proven bracket progression and the Pak Login Pak visual identity.
6. Do not alter unrelated PLP admin sections or deploy during discovery/specification.

**RECOMMENDATION:** Define success around operational correctness: an admin can create, fill, review, lock, publish and finish an event without changing screens to create a separate room; a member can register once using profile data; and both sections read the same tournament/match results after refresh. Avoid unsupported numerical engagement targets.

## Scope

**In scope:** new event creation; 5v5 and 1vs1; solo registration; eligibility/main/waitlist control; team generation/review; format and group qualification; bracket scheduling, results and advancement; lifecycle, recovery, archive and deletion policy; historical read compatibility and controlled migration; complete new admin UI/UX for the two sections.

**Out of scope for this phase:** application code, backend/API implementation, database mutation, historical record edits, legacy file deletion, unrelated AdminShell feature changes, and deployment.

## Business rules

### Events and data ownership

- **CONFIRMED USER REQUIREMENT:** A single event workflow configures event identity, type, capacity, schedule/deadline, format, group stage, elimination, registration and publication.
- **CONFIRMED USER REQUIREMENT:** Room↔tournament relationship is orchestrated internally; the user should not create a room and a tournament in separate admin screens.
- **RECOMMENDATION:** Retain the current room record for event access/registration/schedule and the linked tournament record for competition/format/stages. Keep `players` as registration snapshots, `tournamentParticipants` as bracket entrants/teams, and tournament matches as the match/result owner. Treat these as related but non-duplicative entities.
- **OPEN DECISION:** Confirm whether V2 guarantees one non-archived tournament per room or continues supporting multiple tournament records per room. The schema allows multiple.

### Registration and eligibility

- **CONFIRMED USER REQUIREMENT:** All new member signups are solo. Remove team/party signup from the V2 UI and active new-event flow; retain historical records that used those modes.
- **CONFIRMED USER REQUIREMENT:** New member registration requires an authenticated member profile with valid MLBB nickname, current rank, rank stars where the rank uses stars, main role and secondary role. Reuse profile data instead of duplicate entry.
- **RECOMMENDATION:** Eligibility must be machine-checkable and produce explicit reason codes: missing/invalid required profile values, duplicate active entry, outside registration window, closed main quota, or an admin eligibility hold. Admin decisions that change eligibility are audited.
- **OPEN DECISION:** Define any age, conduct, membership, sanctions, rank recency or other participation policies. Do not silently add eligibility criteria beyond the stated fields and existing capability checks.

### Capacity and waiting list

| Type | Capacity owner | Main target |
|---|---|---|
| 5v5 | Number of teams | `teamCapacity × 5` eligible solo registrations |
| 1vs1 | Number of players | `playerCapacity` eligible individual registrations |

- **CONFIRMED USER REQUIREMENT:** A 5v5 target of 12, 16, 32 and 40 teams means 60, 80, 160 and 200 eligible main players respectively.
- **CONFIRMED USER REQUIREMENT:** Team generation is unavailable until the main eligible count exactly reaches target.
- **CONFIRMED USER REQUIREMENT:** Capacity can be edited before roster/bracket lock, but a decrease may not discard or silently reclassify any participant.
- **CONFIRMED USER REQUIREMENT:** Eligible signups after the main quota fills enter a visibly ordered waitlist. Waitlisted people do not enter generation or seeding.
- **CONFIRMED USER REQUIREMENT:** Promotion is manual only, requires admin action, revalidation and audit, and cannot replace an existing main participant silently.
- **RECOMMENDATION:** Preserve the waitlist registration when a promotion occurs; transition one specific person from waitlist to main only after an atomic vacancy check. Keep the remaining queue ordered and re-number positions for display.
- **OPEN DECISION:** Decide whether an admin may intentionally leave main capacity unused after closing registration, and how cancellations/no-shows after roster lock affect match eligibility and substitution policy.

### Team balance and identities

- **CONFIRMED USER REQUIREMENT:** A 5v5 team has exactly five players and covers EXP, Jungle, Mid, Gold and Roam. Prefer main role, then secondary role. Unsupported roles require explicit audited admin exception.
- **CONFIRMED USER REQUIREMENT:** Use rank tier plus stars, distribute high-ranked players across teams where feasible, and balance role coverage, strength, tier/star differences and unique assignment.
- **CONFIRMED USER REQUIREMENT:** One canonical scoring system; weights must have tests and justification. Deterministic output for same inputs/settings/seed. Freeze registration-close competitive snapshots.
- **EXISTING CODE EVIDENCE:** The catalog contains 40 stable team identities with actual logo assets. The checked-in generator paths treat base tier score and rank stars differently and need reconciliation before implementation.
- **RECOMMENDATION:** Make hard constraints lexicographic: eligibility, assignment uniqueness, exact team size and required role coverage first; balance objectives only optimize among valid solutions. Show measured balance indicators and unsupported-role exceptions in preview.
- **OPEN DECISION:** Choose a documented score version and explain how star ranges, rank tiers and unknown/legacy rank labels map. Review with competition owners; do not pick a new numeric weight in product copy.
- **RECOMMENDATION:** Catalog growth is additive: stable identity key, approved name/code/accent, real logo asset, uniqueness checks and immutable historical snapshots. Generation blocks if active valid identities are fewer than requested teams; it never synthesizes logos or reuses identities.

### Format, results and advancement

- **CONFIRMED USER REQUIREMENT:** Support Round Robin, Single Elimination, Double Elimination, Round Robin→Single, and Round Robin→Double.
- **CONFIRMED USER REQUIREMENT:** Combined format has Stage 1 Round Robin, Stage 2 Qualification and Stage 3 elimination. Group allocation, qualifying count, tie-breakers and advancement must be explicit.
- **EXISTING CODE EVIDENCE:** The canonical engine stores stage configuration and revisions, tournament match graph links, standings, and preview tokens. Legacy brackets separately store winner/loser graph links and BYE semantics. Existing APIs have result-reset, MVP, schedule and advancement behavior covered by contracts/tests.
- **CONFIRMED USER REQUIREMENT:** Preserve correct existing graph semantics and the tournament-style bracket visualization. Protect played results during structural edits.
- **LOCKED:** Double Elimination Grand Final 1 is Upper Bracket Champion vs Lower Bracket Champion. If Upper Champion wins, they are champion and the event may complete. If Lower Champion wins, a mandatory Grand Final Reset activates; the event remains incomplete until that reset is decided, and its winner is champion. Grand Final 1 remains an immutable result in the graph and audit history. A reset time slot may be planned in advance.
- **RECOMMENDATION:** Represent the tie-break order as named, versioned configuration visible in both format preview and standings. Preserve the existing policy by default until a separately reviewed rules change.
- **OPEN DECISION:** Confirm match format (best-of series), Round Robin points for win/loss, tie policy and cross-group seed ordering. The Grand Final Reset rule is locked separately above and must not be treated as an open decision.

### Lifecycle, audit and destructive actions

- **CONFIRMED USER REQUIREMENT:** Support Draft, Registration Open, Quota Full, Registration Closed, Team Generation, Roster Review, Roster Locked, Bracket Ready, Ongoing, Completed and Archived as a clear workflow.
- **CONFIRMED USER REQUIREMENT:** Keep event lifecycle, registration state, roster state and bracket stage state separate where needed. Reject invalid transitions.
- **CONFIRMED USER REQUIREMENT:** Format editability narrows as structure/results become more committed; recovery operations need impact preview and explicit admin confirmation.
- **CONFIRMED USER REQUIREMENT:** Complete, archive, safe restore, draft/eligible deletion and controlled permanent deletion must be supported. Results are preserved; deletion is not the default.
- **RECOMMENDATION:** Audit every change affecting competitive outcome or eligibility with actor, time, target, revision and before/after values. Keep result correction separate from schedule editing; do not re-seed after match publication as a side effect.
- **OPEN DECISION:** Confirm which current admin capabilities may complete/archive/restore/delete and whether permanent deletion requires superadmin or an additional authorization check. The exact grant must follow existing PLP permissions.

## Historical data and compatibility

**CONFIRMED USER REQUIREMENT:** Preserve Season 1, Season 2, 1vs1 Tournament, Friendly Match and any other published event without assuming one model.

**EXISTING CODE EVIDENCE:** Checked-in seed/history code ties Season 1 / Turnamen 1 to `afterbedtimemabar` and Season 2 to `pakloginpakseason2`. The bounded 2026-10-10 production inventory found the Season 1 room and 50 player rows but no bracket/canonical tournament/history row; Season 2 has 20 player rows and one finished 30-match legacy Double Elimination bracket, with no canonical tournament/history row. Eleven canonical tournament records were found across three other rooms, including individual-mode events that are candidates but not confirmed as the separately named 1vs1 record. No Friendly Match record was found. Details and explicit limitations are in [14-PRODUCTION-COMPATIBILITY-MANIFEST.md](14-PRODUCTION-COMPATIBILITY-MANIFEST.md).

**RECOMMENDATION:** Keep a row-level compatibility map keyed by stable IDs and source table. Retain old read adapters until V2 read/write paths have passed staging acceptance. Never infer data model from event display name alone.

## Permission boundaries

- Tournament Management continues to require `tournament_management` for event, registration, eligibility, roster, format and lifecycle management.
- Bracket Match continues to require `bracket_match` for match, schedule, score and advancement operations.
- Shared tournament list/detail/stage operations retain explicit OR access only where both sections genuinely need them. Each backend mutation enforces the same capability and audit actor.
- New member registration uses authenticated member ownership. Public/history pages expose only their established privacy whitelist.
- Legacy room and bracket routes keep existing authorization contracts until compatibility retirement is proven.

## Business acceptance outcomes

1. One creation journey can create the complete room/tournament pair and a usable published registration destination.
2. Solo registrations reuse the authenticated profile and cannot enter as a team or party.
3. Capacity and eligible-main counts are correct for 5v5 and 1vs1, with no team/bracket generation below target.
4. Waitlist order and manual promotion are visible, atomic, revalidated and audited.
5. Roster preview is deterministic; role/strength results are explainable; confirmation locks snapshots and cannot be triggered after match publication through routine actions.
6. Formats and qualification rules are understandable before publish, and existing valid match graph/results survive safe edits and recovery.
7. Both admin sections display the same selected tournament and read back shared records after refresh.
8. Historical legacy and canonical records remain available; no destructive action is implicit.
9. The interface uses established PLP styling and remains usable at desktop, tablet and phone widths.
10. Double Elimination does not declare a champion after a Lower Champion win in Grand Final 1; the reset winner is the final champion.

## Bracket scheduling and roster-preview business rules

- **CONFIRMED USER REQUIREMENT:** Canonical match time belongs to the canonical match record. Automatic schedules are previewed and explicitly confirmed; manual overrides are server-owned, audited and protected from later auto-schedule runs unless an admin explicitly selects them for revision.
- **CONFIRMED USER REQUIREMENT:** Valid result entry advances winner/loser graph links without changing already scheduled next-round times. Schedule repair is a separate reviewed action.
- **CONFIRMED USER REQUIREMENT:** A team logo resolves from its canonical identity snapshot/stable participant ID. Selecting a team opens its tournament-scoped roster; public responses exclude private profile/contact fields.
- **RECOMMENDATION:** Keep legacy room schedule strings and canonical match epoch times as separate record families behind display adapters. Never write the same schedule to both models.
- **OPEN DECISION:** Match duration, rest buffer, daily event window, concurrency/resource defaults, reset-final schedule, post-publication overrides and schedule notifications are collected in [09-BRACKET-SCHEDULING-AND-ROSTER.md](09-BRACKET-SCHEDULING-AND-ROSTER.md) as proposed or open policies.
