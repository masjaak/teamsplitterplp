# Tournament V2 — Product Requirements Document

## Evidence labels

- **CONFIRMED USER REQUIREMENT** — explicit V2 requirement.
- **EXISTING CODE EVIDENCE** — current route, data, API or visual contract.
- **RECOMMENDATION** — product structure proposed for review.
- **OPEN DECISION** — unresolved policy or data question.

## Product summary

**CONFIRMED USER REQUIREMENT:** Replace the current split room/tournament administration and bracket workflow with a coherent V2 application experience. Keep two admin sections: **Tournament Management** and **Bracket Match**. They share canonical tournament, entrant/team and match records, while their tasks and page structures are designed separately.

**RECOMMENDATION:** Treat a tournament event as an operational workspace with a clear current state, progress toward capacity/roster readiness, a visible next action, and a linked Bracket Match destination. Keep the current bracket board conventions and use real event/team data as the source for all displayed summaries.

## Users

- **Tournament admin:** creates event, opens/closes registration, manages eligibility and waiting list, generates/reviews/locks roster, configures format and controls completion/archive.
- **Bracket admin:** selects tournament and active stage; schedules matches, records/corrects scores, checks standings, advances qualifiers and follows elimination graph.
- **PLP member:** registers solo from authenticated profile data, sees registration/waitlist state, later team/role (5v5), match schedule and results.
- **Public visitor:** views published event and bracket/history without access to private member or admin data.

## Product navigation and pages

### Admin shell

**CONFIRMED USER REQUIREMENT:** Keep AdminShell compatible. Tournament Management and Bracket Match remain separate navigation items. Do not alter unrelated admin sections or global site tokens.

### Tournament Management

| Page/workspace | Primary purpose | Primary action |
|---|---|---|
| Event list | Find events by status, date, type or action needed. | Create event. |
| Create event | One guided workflow for event identity, type, capacities, schedule, deadline, format, group/elimination settings and registration/publication. | Save draft or publish/open registration. |
| Event overview | Show event state, target/eligible count, waitlist count, roster readiness, format summary and one next admin action. | Continue the current lifecycle step. |
| Participants | Review eligible main, incomplete/ineligible and ordered waitlist entries. | Validate, correct eligibility, close or promote one waitlisted member. |
| Team generation/review | Show eligibility gate, deterministic preview, five-player cards, roles, rank/stars and warnings. | Adjust, validate, confirm and lock roster. |
| Format setup | Show simple format choice, stage plan and qualification rules; disclose advanced settings only as needed. | Preview and apply a safe stage revision. |
| Lifecycle and history | Show audit/recovery outcomes and safe completion/archive/restore/delete entry points. | Preview impact then confirm authorized action. |

**RECOMMENDATION:** Replace the current detail tab strip with task-oriented routes or a workflow rail and focused workspaces. Keep stable event identity and high-level status visible across them. Navigation must not hide the next required action inside an unrelated settings panel.

### Bracket Match

| Page/workspace | Primary purpose | Required information |
|---|---|---|
| Tournament/stage selector | Select the canonical event and stage. | Event identity, 5v5/1vs1, event state, active stage, format. |
| Match schedule | Scan scheduled, overdue, in-progress and completed matches. | Round/group/bracket section, entrants, local time, status, result. |
| Bracket board | Follow the full tournament graph. | Existing match cards/connections, rounds, upper/lower section, BYEs, grand final and winner advancement. |
| Round Robin view | Review groups, round schedule and standings. | Played/win/loss/points/difference, ordered tie-break policy, qualifier boundary and unresolved ties. |
| Match result editor | Schedule, record or correct a result. | Both entrants, best-of, scores, winner, result history and confirmation state. |
| Match history | Review immutable result changes and progression. | Previous result, actor/time/reason and downstream impact. |

**CONFIRMED USER REQUIREMENT:** Do not replace the tournament bracket with a generic table. Rework the selection, control and action workflow around the existing bracket visualization.

## Functional features and priority

### P0 — data and authorization safety

- Complete the live historical record inventory before any data migration.
- Keep public API paths/validators and permission boundaries stable behind adapters where needed.
- Establish one authoritative source for each event, registration, roster, stage and match fact.
- Preserve all completed results and team identities; default lifecycle action is archive.

### P1 — complete V2 event flow

- One-step room/tournament creation orchestration.
- 5v5 and 1vs1 capacity rules; authenticated solo registration.
- Eligibility/main/waitlist management and manual promotion.
- Closed-roster snapshot and deterministic generation/review/lock for 5v5.
- Format, group qualification, stage preview/publish/start and shared bracket records.
- Schedule, result and advancement operations in Bracket Match.
- Conditional Grand Final Reset for Double Elimination, with no premature completion and preserved Grand Final 1 history.
- Completion/archive and controlled safe restoration/deletion.

### P2 — controlled recovery and catalog expansion

- Capacity changes with impact plan before lock.
- Controlled roster substitution after lock.
- Revision-based format recovery before results, with result-safe restrictions after play begins.
- Add approved team identity/logo assets through catalog validation when capacity requires more than the existing 40.

**OPEN DECISION:** Priority of member notifications for waitlist promotion, schedule changes and result publication is not specified. Reuse established notification infrastructure only after product copy and delivery policy are approved.

## UX requirements and acceptance criteria

### Event creation

- Admin does not navigate to a separate room screen to make a tournament.
- Form clearly distinguishes 5v5 team capacity from 1vs1 player capacity and shows derived target immediately.
- Registration close/deadline, publication and format settings are visible before create; advanced group controls are progressive.
- Validation explains incompatible configurations before saving. Create is idempotent against double submit and returns a usable event link.

### Registration and waitlist

- New event signup offers only solo registration.
- Authenticated profile values are prefilled; missing fields point to the profile update flow.
- Main/waitlist state and waitlist position are explicit and refresh-reactive.
- Waiting-list entries never enter generation or seeding before manual promotion.
- Promotion cannot replace a participant without an explicit separate substitution/cancellation flow.

### Roster generation

- Readiness reports eligible main count, target and all blockers before a Generate action is enabled.
- Preview makes role and rank/star distribution reviewable at a glance and includes the actual PLP team identity/logo.
- Manual adjustment is constrained, validated and audited.
- Confirmation states exactly which cohort/revision/seed will be locked.
- Published matches prevent unwanted regeneration; match results remain intact.

### Format and match operations

- Each format preview states groups, number of qualifiers, stage order, tie-break sequence and seed propagation.
- Bracket Match always identifies selected event, active stage and current match state above the board.
- Match result save shows pending state, local error, and reactive saved readback; it does not change scheduling.
- Tie at a qualification boundary blocks advancement until resolved by the configured policy or explicit reviewed operation.
- Both canonical and historical board projections preserve their graph relationships.
- In Double Elimination, an Upper Champion win in Grand Final 1 completes the tournament; a Lower Champion win activates the reset, and only the reset winner becomes champion.

### Lifecycle and destructive actions

- The event page presents one plain-language current state and one next action.
- Reopen, recovery, finish, archive, restore and delete controls appear only when valid for the current state.
- Any result-affecting recovery or deletion has an impact preview, explicit confirmation and audit event.
- Archive is the default end-of-life operation. Completed results cannot be removed through ordinary admin actions.

### Accessibility and responsive behavior

- Keyboard users can navigate selectors, dialogs, tables and bracket match actions with visible focus.
- Touch targets and match cards remain operable on mobile; no control relies only on hover.
- At mobile widths, important status and next action remain above dense lists; tables may recompose into cards, while the bracket stays a connected board with deliberate horizontal pan/scroll.
- Loading, empty, conflict, denied and retry states are local to their workflow and do not remove unrelated admin shell content.

## Measures for implementation acceptance

**RECOMMENDATION:** Use binary, evidence-backed acceptance rather than invented business KPIs:

1. Room and tournament are created together; refresh returns the same linked IDs.
2. All target, eligibility, uniqueness and waitlist checks are enforced server-side.
3. Same registration snapshot, settings and seed produce the same roster preview.
4. Confirmed roster identity, rank/stars and roles survive a later profile edit.
5. A single canonical match result is visible in Tournament Management, Bracket Match, member/public view and history projection as applicable.
6. Legacy Season 1/2/Friendly/1vs1 records remain readable from their verified source path during and after rollout.
7. No result-bearing record can be permanently deleted via a routine flow.
8. Permission-denied users cannot mount private data subscriptions or mutate records.
9. Visual review passes at project-relevant desktop, tablet and mobile sizes without changing global PLP styling.

## Open decisions

- Live production row classification and record counts for Season 1, Season 2, 1vs1, Friendly Match and all other published events.
- One active tournament per room versus multiple linked tournaments.
- Exact eligibility policy beyond profile validity and identity uniqueness.
- Default match series length, Round Robin win/loss points and tie-break policy details.
- Which exact admin capability may perform permanent deletion and whether a separate superadmin check is required.
- Member notification scope and delivery timing.

## Bracket scheduling and team roster preview addendum

**CONFIRMED USER REQUIREMENT:** Bracket Match includes a configurable schedule planner with preview, conflict warnings, explicit apply, per-match manual date/time editing and protected schedule ownership. It must preserve the existing graph and played results across all supported formats.

Team logos appear beside team names throughout canonical admin/member brackets, standings and advancement. Team rows open a roster preview keyed by stable participant ID. The popup is keyboard accessible and responsive; it displays only the approved roster fields.

The detailed page, flow and acceptance requirements are in [09-BRACKET-SCHEDULING-AND-ROSTER.md](09-BRACKET-SCHEDULING-AND-ROSTER.md).

## Implementation status — 2026-10-10

- The backend now exposes one atomic event-creation mutation and the admin create page uses a four-step event wizard. Focused tests cover retry idempotency, room/tournament linking, derived capacity and wizard payload. Browser/staging readback remains unverified.
- V2 registration is solo-only with exact quota, manual waitlist and audited vacancy promotion. Current tests are focused integration fixtures; the full 160-player journey is not yet run.
- Grand Final Reset activation/completion is implemented in the canonical graph and backend handlers. Exact roster preview/approval/lock, complete connected DE board, automatic schedule preview/apply and full member journey remain outstanding.
- See `10-DECISIONS-AND-INVARIANTS.md`, `11-IMPLEMENTATION-LEDGER.md` and `12-QA-EVIDENCE.md` for traceability and evidence.
