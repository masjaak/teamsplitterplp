# Tournament V2 — Functional Requirements Document

## Evidence labels

- **CONFIRMED USER REQUIREMENT** — fixed V2 rule.
- **EXISTING CODE EVIDENCE** — current model/API behavior or documented invariant.
- **RECOMMENDATION** — proposed contract for implementation review.
- **OPEN DECISION** — not to be guessed during implementation.

## 1. Functional domains and record ownership

**CONFIRMED USER REQUIREMENT:** Tournament Management and Bracket Match share canonical event/team/entrant/match records. They do not keep shadow copies of competition state.

| Domain | Proposed canonical owner | Required contract |
|---|---|---|
| Event identity and member registration access | Linked `rooms` record | Stable room ID/code, display name, schedule, deadline/time zone, registration/publication settings and capacity projection. |
| Competition type, event lifecycle and format revision | `tournaments` record | One linked room ID, mode/type, team size/capacity relationship, format config, revision and lifecycle metadata. |
| Registration/profile snapshot and eligibility | Existing room-linked registration/player family, with optional V2 registration state/order fields if required | Authenticated member ownership, unique entry per event, snapshot fields, main/waitlist state and reasoned eligibility. |
| Competitive entrant/team | `tournamentParticipants` | 1vs1: one selected player entrant. 5v5: one selected team with exactly five linked player IDs, catalog identity and role/rank snapshot. |
| Stages, matches and results | `tournamentStages`, `tournamentMatches` | Stage order/config, match graph, schedule, score, winner/loser, state and revisions. |
| Audit | Existing audit-log family | Actor, capability, event, target, time, revision and before/after or impact summary. |

**EXISTING CODE EVIDENCE:** Current schema already has the canonical tables above plus room-scoped `brackets`/`bracketMatches`. Tournament tables are additive. Existing room player rows also support legacy room-only registrations. New schema fields must be optional/additive until all existing readers have migrated, per repository contract.

**OPEN DECISION:** Confirm the minimal additive schema for registration status, eligibility reason, waitlist ordering, snapshot/version metadata and event type after live record shapes and existing status strings have been inventoried. Do not add duplicate IDs/state fields until the owner table is chosen.

## 2. Proposed API boundary contracts

These are product/API proposals, not existing endpoint names.

### Event creation and update

- `createEvent`: authorized tournament_management mutation; validates the complete form; creates/links room and tournament in one Convex mutation; returns room ID, tournament ID, public route and revision. A repeated idempotency key returns the same result rather than creating a duplicate.
- `updateEventSettings`: updates draft/open settings through the single owner; validates event type/capacity/schedule/deadline/format coherence; increments revision; writes audit.
- `previewCapacityChange`: read-only report of current target, active eligible count, waitlist, affected records, new target and the exact manual resolutions needed.
- `applyCapacityChange`: requires preview revision/token, explicit confirmation and authorization; cannot silently remove or replace an entry; blocked after roster/bracket lock except an approved recovery plan.

### Registration, eligibility and waitlist

- `getRegistrationForMember`: authenticated profile projection; returns only the member's registration and public event state.
- `registerSolo`: authenticated member mutation; reads profile from server identity; rejects party/team payloads; validates profile fields, uniqueness, event state and main capacity; records a snapshot and returns main or waitlist plus current position.
- `updateRegistrationFromProfile`: permitted while registration is open; re-snapshots only this member's registration and recomputes eligibility/placement according to policy. It does not rewrite other registrations.
- `setEligibility`: tournament_management mutation with explicit reason and before/after audit. It never auto-promotes a waitlisted member.
- `promoteWaitlistEntry`: accepts one entry ID and expected event revision; atomically revalidates current capacity, identity and profile requirements, moves that entry to main, preserves remaining order and audits actor/reason. It does not substitute for a named participant.
- `closeRegistration`: closes intake and captures an immutable competitive registration snapshot/version. It fails with a report if unresolved duplicates or missing required fields prevent a valid snapshot.
- `reopenRegistration`: permitted only before roster/bracket lock, with any generated preview invalidated by revision. After publication or match creation, require an explicit impact recovery path.

### Team generation and roster

- `getTeamGenerationReadiness`: returns type, target, eligible-main count, blockers, warning list, catalog capacity and source revision. It must not expose private profile/contact data to unauthorized actors.
- `previewTeamGeneration`: available for 5v5 only after registration close and exact eligible-main quota. Inputs include immutable snapshot ID/version, capacity, format constraints, approved catalog identities and seed. Output includes team/role assignment, tier/stars score summary, role coverage and warnings; no locked mutation.
- `validateRosterPreview`: re-checks eligibility, exact quota, unique player assignment, team size, role coverage, rank-score bounds, catalog identity uniqueness and preview revision after any manual edit.
- `adjustRosterPreview`: swaps/moves only within the preview; requires a supported role, or a reasoned/audited exception. Must not write published matches or source profile values.
- `confirmRoster`: requires a fresh valid preview and explicit confirmation; stores selected team participant rows, catalog identity, roster player IDs, assigned roles, competitive snapshots, algorithm version, seed and source revision atomically; sets roster locked and writes audit.
- `promoteRosterSubstitution`: after lock, applies a named outgoing/incoming substitution only after impact preview, fresh eligibility check and confirmation. The audit contains affected participant/team/stage/match references; played results remain protected.
- `generateIndividualEntrants`: 1vs1 only; maps one eligible player to one selected participant. It does not construct a team, assign a five-role lineup or require a team logo.

### Format, stage, bracket and results

- `previewFormat`/`applyFormat`: validates stage graph, qualifier count, groups and tie-break policy. Apply uses the tournament revision and preview token; stale proposals are rejected.
- `publishStage`: validates roster readiness and applied revision; publishes the canonical stage without silently starting it.
- `startStage`: validates stage graph, required schedules/results and roster fingerprint; early-start confirmation is explicit where existing business rules require it.
- `updateMatchSchedule`: accepts one canonical match ID/revision and timestamp/time zone display context; does not alter result or advancement.
- `recordMatchResult`: validates match state, entrants, score and winner under selected format; updates canonical match graph in one transaction and emits an audit entry. It does not regenerate a schedule.
- `previewAdvancement`/`confirmAdvancement`: computes explicit qualifiers/seeds using the versioned tie-break policy; unresolved cutline ties block confirmation. Confirm validates fresh revision and does not duplicate downstream matches.
- `previewRecovery`/`applyRecovery`: read-only impact first; apply names affected stages/matches/results, requires explicit confirmation and preserves every played result. It must never infer authorization from UI visibility alone.

### Lifecycle and deletion

- `transitionEvent`: owns allowed event/registration transitions and room compatibility projection in one mutation.
- `completeEvent`: verifies terminal stage/result conditions or requires a typed authorized exception; records completion and result summary.
- `archiveEvent` / `restoreEvent`: archive is reversible only while its links are valid; restore checks for conflicts and reactivates only safe read/write paths.
- `previewDelete` / `deleteDraftOrRoom`: show dependent players, registrations, audit entries, brackets, canonical tournaments/stages/matches, responses, team generations, attendance/calendar references and history effects. Permanent deletion is not available for completed result-bearing events through a routine path.

**EXISTING CODE EVIDENCE:** Existing canonical handlers use revisions, preview tokens, roster fingerprints and audit writes for several format/stage/recovery flows. Existing public function names and validators are tracked contracts. Implementation should retain registrations at the current facade while ownership changes internally.

## 3. Validation rules

### Event and capacity

1. Event type is either 5v5 or 1vs1; team size is exactly 5 for 5v5 and 1 for 1vs1.
2. For 5v5, target player count is team capacity times 5; for 1vs1, target entrants equal configured player capacity.
3. Capacity, room maxPlayers, registration target and displayed count must resolve to one validated value. No independent editable values may disagree.
4. Deadline must be valid for the selected time zone and may not be in the past when opening/reopening registration.
5. Capacity edits before lock preserve every participant. A decrease that would leave the main list above target returns a conflict and exact impact; no automatic truncation.
6. Capacity is immutable during ordinary edit after roster/bracket lock; any exception uses impact preview and a dedicated recovery operation.

### Registration and eligibility

1. Authenticated member profile is the source of identity; event submission cannot override member/profile ownership.
2. New V2 registration is solo. The server rejects party/team fields even if a client submits them.
3. Nickname and main role are required; rank is required; stars are required/validated only for ranks with star-based progression; secondary role is required by V2. Allowed enum/value bounds must be shared with profile validation.
4. Only one active registration per canonical member identity per event. Nickname normalization alone must not silently merge distinct profiles.
5. Member registration is allowed only in the event's open window. Main quota full routes eligible signup to the waitlist if waitlist intake is enabled.
6. A waitlisted record is never selected for team generation or bracket seeding until manual promotion succeeds.
7. Eligibility changes after close invalidate affected readiness/snapshot revisions and require an admin resolution; no silent substitution.

**OPEN DECISION:** Exact star ranges and rank-specific exceptions must come from the current MLBB/profile validator and be tested during implementation. Do not duplicate a second rank enum in the tournament client.

### Team-generation validation

Hard checks before preview and confirmation:

- Closed registration snapshot exists and equals the selected immutable source revision.
- Eligible main count equals target exactly.
- Every active main identity is unique and each is assigned exactly once.
- Exactly five players per 5v5 team; exactly one competitive entrant per 1vs1 participant.
- Every team covers one supported player per required role, with primary role preferred and valid secondary role as fallback.
- Any unsupported/exception assignment has explicit actor/reason and is visible in review.
- Each team identity is unique, valid and has a real configured logo asset.
- Rank tier and stars feed one documented score version consistently through both saved-selection and fallback paths.
- The preview is deterministic for identical snapshot, settings, seed and algorithm version.
- A published match prevents unwanted regeneration; after any result, ordinary regeneration is rejected.

### Match and advancement validation

- Match references belong to the selected tournament and stage; entrant IDs are valid selected participants or a valid BYE/empty feeder.
- Elimination match result must identify a winner consistent with the score; ties are rejected unless a reviewed tiebreak mechanism resolves them.
- Round Robin tie behavior is the selected explicit policy. The current engine's points/wins/head-to-head/difference/game-win order and unresolved-boundary blocker remain baseline pending review.
- A stage is not advanced if its qualifier boundary is unresolved or the match revision changed after preview.
- Winner and loser destinations must match the bracket graph; do not infer progression from array order.
- Changing a result may recompute downstream participants only through the explicit correction workflow and impact preview; played downstream results are protected.
- Schedule edits are separate from result edits; result save never causes implicit rescheduling.

### Double Elimination Grand Final Reset — locked

Grand Final 1 contains the Upper Bracket Champion and Lower Bracket Champion. Its result is always stored and retained. If the Upper Champion wins, the reset is marked not required and the tournament champion is final. If the Lower Champion wins, the reset match becomes active with the same two finalists; tournament completion is rejected until the reset has a valid result, and the reset winner is champion. The reset uses the configured best-of rules for that match and may have an optional preplanned time slot. Result submission and reset activation are one audited transition; realtime admin/member projections must show the pending reset. Reset activation must not delete or rewrite Grand Final 1, duplicate match graph keys, or reschedule other matches.

| Current state | Event | Next state | Guard/result |
|---|---|---|---|
| Grand Final 1 ready | Submit valid result; Upper Champion wins | Tournament completed | Record Grand Final 1; mark Upper Champion as champion; reset is not required. |
| Grand Final 1 ready | Submit valid result; Lower Champion wins | Reset active, tournament ongoing | Record Grand Final 1; activate the reset with the same finalists; do not set champion or complete the event. |
| Reset active | Submit valid reset result | Tournament completed | Record reset result and set its winner as champion. |
| Reset active | Complete/archive tournament without a reset result | Rejected | No state, graph, score or audit mutation. |
| Reset inactive/not required | Submit a reset result | Rejected | No state, graph, score or audit mutation. |

## 4. Format editability and lifecycle rules

| State at time of request | Format structure | Roster structure | Required treatment |
|---|---|---|---|
| Draft | Editable | Editable | Validate full configuration. |
| Registration open | Editable | Registration changes allowed by policy | Capacity revision updates target; keep signup rules coherent. |
| Registration closed, before bracket lock | Editable | Snapshot may be regenerated after controlled correction | Invalidate previews and require fresh eligibility check. |
| Roster locked, before bracket lock | Editable when entrants/seed remain valid | Locked | Preview stage impact; preserve the frozen roster and require a fresh stage preview. |
| Published, no match played | Controlled revision allowed | Locked | Preview all stages/matches to rebuild; require explicit confirmation and retain a rollback snapshot. |
| Any match played | Structure protected | Locked | Preserve results; corrections/recovery only with impact preview, explicit authorization and audit. |
| Completed | Structure locked | Locked | Metadata/archive changes only; result-bearing data preserved. |
| Archived | Read-only by default | Read-only | Restore checks links, current access and conflicts before reopening writes. |

**CONFIRMED USER REQUIREMENT:** Recovery always requires impact preview and explicit admin confirmation. Completed results are protected.

## 5. Lifecycle transition requirements

The existing implementation has a tournament transition map (draft → registration_open/registration_closed → ready → ongoing → completed → archived) plus separate room registration values. V2 must present the requested additional milestones without creating duplicate editable state.

**RECOMMENDATION:** Define one workflow milestone from authoritative axes:

- Event lifecycle: draft, active, completed, archived (or a compatible existing field if the migration proves it remains sound).
- Registration: not_open, open, full, closed.
- Roster: collecting, snapshot_ready, previewing, review, locked.
- Stage: draft/configured, ready, active, completed.
- Match: existing scheduled/finished/BYE semantics with per-match revision.

The UI milestone then reads Draft → Registration Open → Quota Full → Registration Closed → Team Generation → Roster Review → Roster Locked → Bracket Ready → Ongoing → Completed → Archived. Quota Full can coexist with waitlist intake; it does not itself close all signups or make generation legal.

Transition checks must be enforced in a single backend owner and expressed in a table-driven test fixture before implementation. Duplicate/retried transition requests must be idempotent only when the target state and revision are still valid.

## 6. Authorization and privacy

- All admin list/detail/preview/mutation calls require the existing session plus correct capability. Bracket Match private queries mount only after bracket_match is granted.
- Tournament Management operations use tournament_management; explicitly shared APIs accept only the documented OR set. No generic admin check is enough for a private operation.
- Member registration derives profile/Clerk ownership server-side and exposes only the requesting member's private registration. Public event/bracket reads return established public projections only.
- Every manual eligibility override, capacity adjustment, waitlist promotion, roster exception, substitution, format recovery, result correction and deletion is audited.
- Authorization denial returns a user-safe localized error; state and dependent tables remain unchanged.
- Admin-facing validation errors stay within the workflow, preserving form drafts and offering a retry or correction path.

## 7. Failure and concurrency handling

| Failure | Required response |
|---|---|
| Stale preview/revision | Reject without writes; return current revision and request fresh preview. |
| Concurrent promotion or capacity change | Atomic revalidation; one action wins, conflicting action reports current capacity/queue. |
| Duplicate member identity | Fail closed; do not modify any existing registration or roster. |
| Team identity catalog unavailable/invalid | Block generation before mutation; report exact catalog deficit. |
| Preview algorithm exception | Preserve current persisted roster and display local error; no partial team rows. |
| Match write rejection | Keep editor draft and pending state safe; readback remains authority. |
| Archive/delete dependency scan failure | Fail closed; do not partially delete or mark archived. |
| Legacy row missing new optional field | Read with documented defensive fallback; no required-schema break. |
| Reconnect/session capability change | Revalidate access; keep healthy drafts while the same authorized actor remains; remove private data on revocation. |

## 8. Regression requirements for implementation phase

**RECOMMENDATION:** Before code changes, convert these into focused tests and architecture-contract updates:

- Existing api.rooms.*, api.players.*, api.brackets.*, api.tournaments.* names, kinds, validators and guards remain compatible.
- New solo signup reuses the authenticated member profile; party/team request rejection is tested server-side.
- Capacity boundaries, exact quota, waitlist order, manual promotion races and no silent replacement are covered.
- Generation is blocked below quota; deterministic output, unique assignment, exact five-player teams, all-role coverage, rank tier/star balance and exceptions are covered.
- Registration and role/rank snapshots remain unchanged after later profile edits.
- Preview revision/token conflicts do not partially write; generation after publication/result is blocked.
- Round Robin tie order, qualifier blockers and cross-stage seeding are tested.
- Existing SE/DE graph semantics, BYE behavior, lower bracket, grand final, score/winner correction and public board projection remain covered.
- Every destructive/recovery endpoint has impact-preview/confirmation, authorization denial and no-partial-write tests.
- Member/public history remains stable across mixed legacy and canonical record fixtures.

That statement described the original documentation-only phase. Implementation evidence and current test outcomes are tracked in `12-QA-EVIDENCE.md`.

## Bracket schedule, override and roster contracts

**CONFIRMED USER REQUIREMENT:** Canonical scheduling supports all five formats. A planner validates graph dependencies, groups, event timezone, known participant/resource conflicts, allowed dates, match interval/duration, rest buffer and manual overrides. It returns a read-only preview; persistence requires confirmation against the current revision. TBD conflicts are reported as unresolved rather than claimed clear.

Manual schedule changes update one canonical match, carry server-owned manual source/revision metadata under the reviewed schema contract, write an audit record, and remain unchanged through winner/loser propagation. Auto-scheduling preserves manual and unknown-legacy schedules unless explicitly selected for replacement. Completed/started matches use a separate historical correction policy.

The current schedule metadata proposal, API candidates, privacy whitelist, state/validation table and 18 measurable acceptance assertions are in [09-BRACKET-SCHEDULING-AND-ROSTER.md](09-BRACKET-SCHEDULING-AND-ROSTER.md). Proposed API names and metadata remain subject to compatibility review.

## Verified implementation notes — 2026-10-10

- Implemented API: `tournaments.createEvent`, `tournamentParticipation.joinTournamentSolo`, `tournamentParticipation.leaveTournament`, and `tournaments.promoteWaitlistEntry`.
- V2 participant status uses `players.tournamentRegistrationState` (`main`, `waitlist`, `cancelled`) and monotonically allocated queue order. Member registration/cancellation changes the tournament revision; promotion requires the current revision and an audited reason for queue bypass.
- Team generation currently persists rank/role/identity snapshots but still mutates directly. No preview token, manual adjustment, roster approval or lock contract exists yet.
- Canonical schedule provenance and preview/apply APIs in the recommendation above remain unimplemented.
