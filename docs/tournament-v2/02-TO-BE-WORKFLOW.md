# Tournament V2 — To-Be Workflow

## Evidence labels

- **CONFIRMED USER REQUIREMENT** — explicit V2 rule.
- **EXISTING CODE EVIDENCE** — current behavior or contract observed in this checkout.
- **RECOMMENDATION** — workflow proposal for review.
- **OPEN DECISION** — requires a product choice or live-data evidence.

## Operating model

**CONFIRMED USER REQUIREMENT:** Tournament Management and Bracket Match remain separate admin destinations. They are two work areas over one event and one set of canonical records. Management owns the event, registration, eligibility, waiting list, roster, format and lifecycle. Bracket Match owns stages, scheduling, results, standings and advancement.

**RECOMMENDATION:** Model the event as a room-linked tournament created together by one orchestration workflow. Keep data ownership explicit:

| Domain concept | Authoritative owner |
|---|---|
| Event identity, room code, public access, schedule and registration window | Linked `rooms` record, surfaced as the event in admin. |
| Competition type, format, revision, lifecycle, entrant seeding and stage settings | One `tournaments` record. |
| Individual registrations and their profile snapshots, validity, main/waiting allocation | Room-linked player registration record (current `players` family) with a tournament-scoped eligibility/waitlist contract. |
| 5v5 teams and 1vs1 entrants used by the bracket | `tournamentParticipants`; one selected team participant per 5-player roster or one selected individual participant per player. |
| Groups, rounds, match graph, schedules, scores and winners | `tournamentStages` and `tournamentMatches`. |
| Who changed eligibility, promotion, capacity, roles, roster, format or results | Existing audit-log family, using structured before/after payloads and actor identity. |

This keeps registration rows and competitive entrants distinct because they represent different workflow stages; it does not create a second tournament or match ledger. A future schema change must prove every owner and projection before adding another table.

## Admin journey: create one event

**RECOMMENDATION:** The following step order applies the confirmed product rules as one proposed admin flow.

1. **Start event** from Tournament Management. One page or wizard collects identity, 5v5/1vs1 type, capacity, schedule/time zone, registration deadline, publication/open settings and tournament format.
2. **Progressive format setup.** Show a recommended default format and a concise format preview. Reveal group counts, advancement and other advanced controls only when the chosen format needs them.
3. **Validate and create.** Show the derived player/entrant target and any incompatible fields. One authorized mutation creates or links the room and tournament atomically and returns both IDs and the public registration route.
4. **Open registration.** Draft remains private until publication/open action is confirmed. Show the deadline and whether waitlist intake remains enabled once main quota fills.
5. **Monitor registration.** The event overview shows eligible main count against target, invalid/incomplete count, visible waitlist order, current status, and the single next action.
6. **Close registration.** Admin closes manually or the established deadline closes the intake. Close captures an immutable competitive snapshot for the registered main list. Waitlist remains separate.
7. **Resolve readiness.** For 5v5, require exactly `teamCapacity × 5` eligible main players. For 1vs1, require the configured individual entrant capacity. Any deficit or duplicate identity blocks generation and is listed with a resolution action.
8. **Generate preview.** A deterministic seed plus roster/config revision produces team assignments (5v5 only), role assignments, rank scores, role/rank balance indicators and warnings. No canonical roster is locked yet.
9. **Review and adjust.** Admin can inspect the full teams/entrants, apply supported manual changes with a reason, and rerun validation. Review never silently changes the snapshot or publishes matches.
10. **Confirm and lock roster.** Confirmation records the snapshot revision, seed and actor. Later profile changes do not change the locked team or seed.
11. **Configure and publish format.** Management shows the stage plan and qualification rules. A previewed stage is applied against a fresh revision/token. Bracket Match then presents the same tournament and stage records.
12. **Run competition.** Bracket Match schedules matches, records results and advances entrants. Management remains the home for event status and archive actions.
13. **Complete and archive.** Completion requires valid terminal results or an explicit reviewed exception. Archive hides the event from active operations but preserves its records and public/history read paths.

## Member journey: solo registration only

**RECOMMENDATION:** The following member journey is the proposed V2 path for newly created events.

1. Member opens an event that is published and accepting registration.
2. Authentication is required for new V2 registrations. The system resolves the authenticated profile and pre-fills nickname, current rank/stars, main role and secondary role.
3. Missing or stale required profile data links to a focused profile update, then returns the member to the event. Do not ask them to copy the same values into a separate tournament form.
4. The member confirms one solo entry. 5v5 registration never accepts a party, squad or captain/team signup; 1vs1 creates one individual entrant candidate.
5. The system validates identity uniqueness, required competitive profile fields and registration state. The member receives a clear accepted-main or waiting-list response and the current queue position if applicable.
6. After close, member edits are blocked or flow through the approved correction process. Changes to the general profile never rewrite a closed registration or locked roster snapshot.
7. Promotion from waiting list is manual. A promoted member sees the new state after the admin promotion is committed and revalidated.
8. The member views their assigned team (5v5 only), role snapshot, schedule and public bracket/results from the same event.

**EXISTING CODE EVIDENCE:** Current room registration is anonymous-capable and party-enabled. V2's authenticated solo path is a product change for new events, not a reason to erase historical registration rows or remove compatibility reads for older published events.

## State model and transition rules

The admin can see one workflow milestone, but authoritative state must be separated to avoid duplicating registration, roster and match state across the room, tournament and UI.

| Visible milestone | Authoritative inputs and meaning |
|---|---|
| Draft | Event exists but is not open to public registration. |
| Registration Open | Registration state is open and publication rules permit member signup. |
| Quota Full | Derived when eligible main entries equal target. Intake may remain open for ordered waitlist entries. This is not itself permission to generate. |
| Registration Closed | Main intake is closed; no member edits; snapshot preparation is permitted. |
| Team Generation | Roster state is previewing; generator output remains a non-persisted or replaceable draft until confirmation. |
| Roster Review | Admin is inspecting the preview and resolving validation warnings. |
| Roster Locked | Canonical selected entrants/teams and registration snapshots are committed; no routine regeneration. |
| Bracket Ready | The first stage and its match graph are applied and validated but no match has started. |
| Ongoing | Tournament is active and at least one stage is active. |
| Completed | Tournament is terminal; all completed results remain immutable through normal operations. |
| Archived | Hidden from active queues, still readable/restorable if its referential integrity is valid. |

**RECOMMENDATION:** Keep `registrationState`, roster workflow state and stage/match state as independent facts; derive the headline milestone. Where compatibility requires `tournaments.status` and room status fields, make one mutation owner update both and add a reconciliation report for drift. Do not store an independently editable duplicate of the headline milestone.

```mermaid
stateDiagram-v2
  [*] --> Draft
  Draft --> RegistrationOpen: publish and open
  RegistrationOpen --> QuotaFull: eligible main count reaches target
  QuotaFull --> RegistrationOpen: eligibility drops below target
  QuotaFull --> RegistrationClosed: admin closes main intake
  RegistrationOpen --> RegistrationClosed: admin or deadline closes
  RegistrationClosed --> RegistrationOpen: reopen when no roster lock exists
  RegistrationClosed --> TeamGeneration: quota and snapshot ready
  TeamGeneration --> RosterReview: preview generated
  RosterReview --> TeamGeneration: adjust or regenerate preview
  RosterReview --> RosterLocked: confirm and validate
  RosterLocked --> BracketReady: apply and publish first stage
  BracketReady --> Ongoing: start valid stage
  Ongoing --> Completed: terminal result/approved completion
  Completed --> Archived: archive
  Archived --> Completed: restore if safe
```

**OPEN DECISION:** The exact persistence fields that represent `published`, `registrationState`, `rosterState`, and a safely restored archive need to be chosen after the production record audit. Existing code stores several lifecycle milestones in `tournaments.status` and room registration separately.

## Capacity, waiting list and substitutions

- **CONFIRMED USER REQUIREMENT:** 5v5 target is `teamCapacity × 5`; 12/16/32/40 teams therefore require 60/80/160/200 eligible main players. A 1vs1 player capacity equals the number of individual entrants.
- **CONFIRMED USER REQUIREMENT:** No generation until eligible main equals target. Waitlist applicants are ordered and never seeded/generated. Promotion is manual, revalidated and audited; no silent swap or auto-promotion.
- **RECOMMENDATION:** Capacity increase before lock simply raises target. Decrease is allowed only with an impact preview and explicit resolution for every currently allocated main entry; reject if the resulting plan would drop a member without an explicit admin action. After roster/bracket lock, use a recovery plan, not an in-place capacity edit.
- **RECOMMENDATION:** Make the waitlist order durable with creation timestamp plus stable registration ID, while displaying a 1-based current position. A promotion command selects a particular waiting entry and verifies a real main vacancy, eligibility, duplicate identity, snapshot revision and current admin authorization atomically.
- **CONFIRMED USER REQUIREMENT:** After lock, substitutions use a dedicated workflow that captures outgoing/incoming member, reason, actor, time, and every affected team, stage, match and published result. Require an impact preview and explicit confirmation.
- **OPEN DECISION:** Define whether the main roster quota includes admin-added manual participants, identity corrections and sanctions/eligibility holds. The generator should consume one explicitly defined eligible-main cohort.

## Team generation and roster review

1. Eligibility check lists target, eligible main, missing/ineligible, duplicate identity, waitlist count and available team identities.
2. Generator runs only against the registration-closure snapshot and a stable tournament seed/config revision.
3. Assign the five requested role slots. Prefer the player's primary role, then a supported secondary role. Do not emit Flex/unsupported assignments unless an authorized exception is entered and audited.
4. Distribute the top-ranked players across teams where feasible, then minimize team strength gaps using one documented rank tier + stars score.
5. Display team identity/logo, five member identities, assigned role, profile rank/stars, primary/secondary input, balance indicators and validation warnings.
6. Manual changes use controlled move/swap controls, update the preview only, and re-run uniqueness, quota, role and rank validation.
7. Confirmation persists all 5 player IDs, role assignments, rank/profile snapshots, catalog identity, algorithm version, seed and source revision together.

**CONFIRMED USER REQUIREMENT:** Start with the 40 real catalog identities. If required team count exceeds valid enabled identities, block preview until the approved identity catalog is expanded. Never fabricate a logo or recycle an identity whose historical record needs it.

## Format, match and recovery flow

- Round Robin: show groups, rounds, standings, the ordered tie-break policy, qualification count per group and unresolved ties before advancing.
- Single Elimination: keep existing next-match/slot progression and terminal BYE semantics.
- Double Elimination: keep upper/lower sections and loser feeder links. Grand Final 1 is Upper Champion vs Lower Champion. An Upper Champion win completes the event; a Lower Champion win activates a mandatory reset match between the same finalists. Preserve Grand Final 1 and its score, keep the event incomplete until the reset result is recorded, and make the reset winner champion. An optional reset time may be planned in advance.
- Combined format: Stage 1 Round Robin → Stage 2 Qualification → Stage 3 Single or Double Elimination. Qualification counts and seeding are visible before stage application.
- Scheduling and results are edited in Bracket Match and read back from the canonical match records. Results do not trigger implicit rescheduling.
- Format edits follow the rule matrix in `05-FRD.md`; existing match results are never overwritten by a recovery operation.
- Every repair/regeneration/recovery starts with a read-only impact preview. Confirmation names the target tournament/stage/revision and requires explicit admin action; the system writes an audit record before returning success.

## Error and edge cases

| Condition | Expected behavior |
|---|---|
| Required profile fields missing | Block registration/generation; show the exact missing fields and a route to update profile. |
| Main quota full | Keep new eligible entrants in waitlist if intake permits; show stable queue position. |
| Ineligible main member after close | Block generation and offer reviewed correction/reclassification; do not silently replace with waitlist. |
| Capacity lowered below allocated eligible count | Reject or present explicit reviewed reclassification plan; preserve every record. |
| Non-unique profile/identity | Fail closed, identify the conflicting entries to authorized admins, and do not mutate teams. |
| Too few valid team identities | Block generation; show needed versus available count. |
| Preview stale after registration/format change | Reject apply and require a fresh preview. |
| User profile changes after close | Preserve registration and roster snapshots; show mismatch as context only. |
| Match result/save fails | Keep the local draft, show a local error, and reconcile from canonical readback. |
| Waiting-list promotion races with another admin | Revalidate against current capacity/revision atomically; second action returns a conflict without replacing anyone. |
| Archive restore finds broken room/stage links | Keep archived, present blockers and require authorized recovery. |
| Delete request affects results/history | Show full impact, default to archive, block result-bearing permanent deletion unless explicitly authorized under approved policy. |

## Bracket scheduling and roster preview addendum

**CONFIRMED USER REQUIREMENT:** Bracket Match offers schedule configuration → read-only preview → conflict review → explicit confirmation → canonical persistence. Manual override is a separate per-match action. A confirmed result advances entrants through the existing graph without replacing the target match time.

**RECOMMENDATION:** Bracket Match also opens a team roster preview from a team row using the stable canonical participant ID. The preview reads the same tournament roster snapshot and shows the real logo, name, five players, rank/stars and assigned role. Public/member views use a privacy-whitelisted projection.

Detailed configuration, override, advancement, popup, recovery and acceptance contracts are in [09-BRACKET-SCHEDULING-AND-ROSTER.md](09-BRACKET-SCHEDULING-AND-ROSTER.md).
