# Tournament V2 — Bracket Scheduling and Roster Contract

## Status and evidence labels

This is a documentation contract for review. It does not change code, schema, data or deployed behavior.

- **CONFIRMED USER REQUIREMENT** — mandated by the addendum.
- **EXISTING CODE EVIDENCE** — verified in the current checkout.
- **RECOMMENDATION** — proposed V2 behavior.
- **OPEN DECISION** — operational policy remains to be approved.
- **PROPOSED DEFAULT** — safe starting value for review, not an existing PLP rule.

Related specifications: 02-TO-BE-WORKFLOW.md, 03-BRD.md, 04-PRD.md, 05-FRD.md, 06-UI-UX-BLUEPRINT.md, 07-MIGRATION-AND-DECOMMISSION.md and 08-IMPLEMENTATION-ROADMAP.md.

## 1. Canonical ownership

**CONFIRMED USER REQUIREMENT:** Schedule, results, entrants and team identity are the same canonical records in Tournament Management, Bracket Match, member/public brackets and later advancement.

**RECOMMENDATION:**

- tournamentMatches owns each canonical match slot, result, winner/loser links and scheduledAt. Store schedule instants as epoch milliseconds as the current schema does; render them in the event timezone: WIB, WITA or WIT.
- tournamentParticipants._id is the stable bracket entrant identity. Team entrants also carry catalogIdentity as an immutable display/logo snapshot. Match slots continue to reference participant IDs; never bind a bracket slot by a mutable name.
- A 5v5 roster is read from the tournament-scoped participant and roster snapshot. A 1vs1 entrant remains an individual with its approved player identity/avatar, not a branded team.
- Legacy bracketMatches.matchTime remains an ISO string owned by the room bracket. A read adapter may format both models in one view, but V2 writes only the canonical tournament match record for canonical events.

**OPEN DECISION:** Confirm whether manual schedule source metadata is stored directly on tournamentMatches or in an indexed schedule record. The proposal below uses optional match fields because that keeps one authoritative match schedule and avoids a second editable schedule ledger.

## 1A. Locked Double Elimination Grand Final Reset

Grand Final 1 is Upper Bracket Champion vs Lower Bracket Champion. An Upper Champion win ends the tournament. A Lower Champion win activates a mandatory reset match between the same finalists; the tournament stays ongoing until that match has a valid result, and the reset winner becomes champion. Grand Final 1 and its result are never erased or rewritten to simulate the reset. The reset is a distinct graph node with its own BO/result and may have an optional preplanned schedule slot. A preplanned reset remains conditional until activated. Record the activation and champion decision in the audit trail and publish the state reactively to admins and members.

## 2. Verified integration findings

**EXISTING CODE EVIDENCE:**

- TeamLogo accepts a TeamIdentity snapshot directly. Existing sm/md/lg sizes are 24/36/48px; xl is 80px. Passing a name instead resolves identity through the current catalog name lookup.
- Canonical team participants have catalogIdentity with stable key, name, code, accent and logo source. resolveTournamentTeamIdentity prefers the snapshot and uses mutable display-name lookup only for historical rows that lack one.
- BracketBoardView renders row identity snapshots when present and supports onTeamClick, but its callback currently receives a team-name string. BracketAdminSection wires that callback to TeamLineupSheet; the inspected canonical admin/member board owners do not wire it.
- Admin TournamentBracketBoard includes team logos beside Round Robin match labels. Its standings table currently renders names without logos. Its elimination path sends participant identities through tournament-bridge to BracketBoardView, but does not send the roster click callback.
- TournamentMemberBracketSection sends identity snapshots through the elimination bridge and includes logos in its Round Robin match labels. It does not wire team clicks to a roster popup; its member bracket DTO does not include roster rows or assigned-role snapshots.
- The admin getAdmin projection exposes team candidate roster IDs and assigned-role snapshots and joins player registration rows for nickname, roles and rank. The current safe roster-member projection does not include rank stars.
- The public bracket projection returns team identity and match scheduledAt, and removes internal identityStatus. It does not return a team roster. A new public roster response needs a field whitelist.
- TeamLineupSheet is used by the legacy admin bracket. It resolves a team by name and filters room players by team_name; it separates Cadangan from the main list and displays nickname/name/rank/role/status. It does not display rank stars or captain data. Its mobile bottom-sheet and desktop centered-card layout, Escape handling and body-scroll lock can inform V2; the inspected component does not implement focus trapping or return-focus handling.
- Canonical setTournamentMatchSchedule exists and writes scheduledAt, updatedAt and an audit event. Its current arguments are match/tournament IDs, epoch milliseconds or clear, and a past-time confirmation. It has no schedule-source or expected-revision argument. The handler checks match scheduling status and finished immutability, but does not validate team/resource conflicts.
- Canonical schedule/result/correction and qualifier advancement mutations now accept the explicit `tournament_management OR bracket_match` capability set. The shared operation guard is narrow; it does not grant event, registration, roster or format configuration. `bracketAccess.integration.test.ts` verifies bracket-only scheduling/result/correction access and denies a bracket-only format update. V2 should move these actions into Bracket Match and tighten ownership only after the remaining Tournament Management callers are migrated.
- The legacy computeAutoSchedule is not the canonical scheduler. It groups by bracket section and round, places each group on its own day, skips BYEs, orders winner/single elimination before lower bracket and grand final, and takes a start time, parallel count and slot gap. The current legacy UI persists the bulk result directly; it has no read-only preview/confirmation or graph-aware conflict report. Its current admin defaults include a parallel count of two and a 30-minute gap; these are legacy values, not V2 defaults.
- Legacy schedule mode is stored in per-room browser storage. It cannot own V2 override state.
- Canonical public projections include schedule values, but TournamentMatchProjection and tournamentMatchesToBracketRows currently omit them. The canonical admin board adapter also does not pass schedule values, and TournamentMemberBracketSection does not render them. This is a verified read/display gap.
- Canonical result handling persists score and winner/loser IDs, then propagateResolvedMatches fills downstream participant slots from existing winner/loser graph edges. Propagation patches participant slots and updated time; it does not rewrite the target match's existing schedule. Preserve and regression-test that separation.

These findings establish source-level gaps only. They do not establish production behavior or authenticated end-to-end success.

## 3. Automatic schedule contract

### Configuration

**CONFIRMED USER REQUIREMENT:** Auto-scheduling supports Round Robin, Single Elimination, Double Elimination and both combined Round Robin → Elimination formats. It must account for timezone, allowed play dates, interval, expected duration/buffer, parallel match capacity, optional daily end time, and stage/round preferences.

**RECOMMENDATION:** One schedule preview accepts:

- Event timezone (WIB by default; WITA and WIT supported).
- Stage start date and daily local start time.
- Allowed dates or allowed days of week.
- Match slot interval and expected match duration.
- Turnaround/rest buffer between a participant's matches.
- Parallel match capacity and any configured venue/stream/resource capacities.
- Optional daily end time.
- Per-stage/per-round ordering and spacing preferences.
- Whether to keep all confirmed manual overrides fixed.
- Current tournament, stage, match and schedule revisions.

For combined formats, plan Stage 1 Round Robin group rounds first, Stage 2 Qualification only after standings/ties are resolvable, and Stage 3 elimination from the confirmed qualifier IDs. A full-event preview may show later TBD slots, but applying a stage must not invent qualifiers or duplicate match records.

The schedule preview is read-only. For each eligible match it reports proposed local time, event timezone, stage/group/section/round, source-match dependencies, resource assignment if configured, and any conflict/warning. It distinguishes known conflicts from potential conflicts caused by TBD opponents.

### Graph and conflict rules

1. Read the existing canonical match graph. Do not rebuild, reseed, or rewrite participant IDs, scores, winners, losers, rounds, groups or feeder edges.
2. Schedule Round Robin matches in their group/round policy. Keep groups and stage boundaries visible in the preview.
3. Schedule elimination matches with current winner/loser dependencies, including upper bracket, lower bracket and grand final. A downstream slot may be planned while its opponent is TBD, but its time must not precede known source-match slots plus configured duration/rest constraints.
4. Do not schedule one known participant into overlapping matches. Respect minimum rest, stream/venue capacity and configured parallel-match ceiling.
5. Where a TBD opponent prevents a complete conflict check, report the unresolved dependency and the check performed. Never describe the schedule as fully conflict-free when entrants are unknown.
6. Completed matches are excluded from ordinary scheduling. A match already started or with a finished result follows a separate historical correction policy.
7. Double Elimination may include a conditional reset node. A preplanned reset slot is previewed as conditional and cannot be played before activation; if Grand Final 1 is won by the Upper Champion, the reset is not required. If the Lower Champion wins, activate the reset without changing Grand Final 1 or any other schedule.
7. Existing schedules with missing/unknown source metadata are preserved by default. Admins must explicitly select them for replacement in the preview.
8. No schedule is persisted until the admin reviews the change summary and confirms against the current revision.
9. If a selected override conflicts with the proposed plan, return a blocking conflict or require the admin to explicitly select that manual override for revision. Never silently cascade schedule changes.

### Example schedule

This is a test example, not a fixed PLP schedule:

| Day | Match | Local time |
|---|---|---|
| Day 1 | Match 1 | 20:00 |
| Day 1 | Match 2 | 21:00 |
| Day 2 | Match 3 | 20:00 |

With sequential capacity, a 60-minute slot interval and a configured day-1 end before the next candidate slot, Match 3 moves to the next allowed day. Parallel capacity greater than one is permitted only when entrant and resource constraints pass.

### Preview/apply behavior

**RECOMMENDATION:** Preview output carries an opaque token or expected schedule revision and a per-match before/after diff. Apply validates that tournament/graph/settings and each affected schedule are unchanged, updates only selected scheduled matches, preserves manual locks not selected for change, writes audit entries, and returns canonical readback.

An edit of one match updates only that match's schedule metadata unless the admin separately confirms a dependent recovery plan. The preview itself changes no table, audit record, public view or notification state.

## 4. Manual date/time override contract

**CONFIRMED USER REQUIREMENT:** An admin can change one match's date/time and the change persists in Convex, appears in admin/member bracket and schedule views, survives refresh and winner advancement, leaves other match schedules/results unchanged, and is respected by later auto-scheduling.

**RECOMMENDATION:**

- Keep the canonical match schedule field as the time value. Accept an explicit timezone-local editor value and convert it to epoch using event timezone, never browser timezone.
- A successful manual edit marks the schedule as manual on the server. Auto-schedule preview treats it as fixed unless the admin selects it for revision.
- Require current match/schedule revision to prevent concurrent edits from silently overwriting each other. Re-read and report a conflict if another admin changed the match after preview.
- A manual change to a future scheduled match records before/after time, timezone, actor, timestamp and reason in the audit log. It must not change scores, result, winner/loser, bracket graph, status, or any other match time.
- A confirmed result advances participant IDs only. Existing downstream scheduled times and manual-source markers remain unchanged.
- Completed or started matches are not eligible for ordinary rescheduling. Use a separately authorized correction flow with reason, impact preview and audit. Rescheduling never rewrites result history.
- Clearing a time is a separate explicit action; it removes schedule-source ownership and is visible as unscheduled after readback.
- A schedule notification, if approved, occurs only after persisted change and identifies affected matches. Preview, rejected edits and unchanged retries do not send notifications.

### Optional schema/API metadata proposal

The current canonical match schema has a scheduled time, revision, updated time and graph/result fields; it has no schedule-source or override metadata. The current schedule mutation does not accept an expected revision or increment the match revision.

**PROPOSED, pending schema and API compatibility review:**

| Field | Purpose |
|---|---|
| scheduleSource: auto/manual (optional) | Lets later auto-scheduling retain manual override ownership. Missing legacy values remain unknown; do not infer auto. |
| scheduleRevision (optional number) | Detects schedule-only concurrent edits if the existing match revision cannot safely serve this contract. Prefer reusing it if its increment semantics are agreed. |
| manuallyOverriddenAt (optional timestamp) | Direct match projection of the latest manual override time; audit remains the complete history. |
| manuallyOverriddenBy (optional stable actor ID) | Direct match projection of the latest override owner; audit remains authoritative for full actor/action history. |

Do not add all fields automatically. Confirm whether audit data plus an optional source marker and concurrency token is sufficient. Any additions remain optional until existing rows/readers have migrated.

### Proposed API shape

Names and exact validators are proposals; retain current registered API paths/validators unless a compatibility review approves an additive contract.

- Preview Schedule: read-only planner for a tournament/stage and settings revision; returns proposed match times, manual locks, dependency report, resource conflicts and unresolved TBD risks.
- Apply Schedule Preview: requires preview token/revision and explicit confirmation; persists only the reviewed non-completed match changes.
- Set Tournament Match Schedule: retain the existing function path or add a compatible optional revision/reason contract; writes a single manual schedule override and audit.
- Preview Reschedule: shows downstream schedule impact and candidate replacement times before any cascade.
- Correct Historical Match Schedule: separate protected route for started/finished schedule corrections; result state remains immutable.
- Get Tournament Team Roster: authorized admin projection and privacy-whitelisted public/member projection keyed by stable participant ID.

Bracket Match writes should require bracket_match at the backend. If a workflow is intentionally shared with Tournament Management, define the exact OR capability set per endpoint. Do not expand a generic admin grant. Preserve current management capability paths for existing callers during migration.

## 5. Winner advancement and schedule invariants

**EXISTING CODE EVIDENCE:** Canonical result submission already persists scores, winner and loser IDs and advances through existing winner/loser graph links. Current propagation does not regenerate the bracket and does not patch the target match's scheduled time.

**CONFIRMED USER REQUIREMENT:** Keep this progression. When Team A wins Match 1 and Team C wins Match 2, the next match receives A versus C while retaining its prior scheduled time. Apply the same invariant to Round Robin → Elimination qualifiers, Single Elimination, Double Elimination upper/lower edges and Grand Final links.

**RECOMMENDATION:** Keep schedule planning and result advancement as distinct operations. A result mutation must not call the scheduler. Any subsequent impossible-time repair is a separate preview → affected-match selection → confirmation → audited schedule mutation.

## 6. Team logos and roster popup

### Logo identity

- Render the canonical catalog identity snapshot beside the team name in admin and member/public match cards, Round Robin entries and standings, upper/lower brackets, Grand Final, BYE/winner advancement displays.
- Pass the identity snapshot to TeamLogo; do not resolve new canonical team identity solely from a mutable display name.
- Keep name-based catalog fallback for verified historical rows that predate snapshots. A new V2 team missing a snapshot is a validation/readiness warning, not a silent name-lookup success.
- Carry stable participant ID and identity snapshot through every match projection so a team keeps the same logo after advancement.
- For TBD, use a neutral empty-slot placeholder with no fabricated PLP identity. For 1vs1, use the individual player representation; never use a team logo.
- At current match-card density, use TeamLogo small size (24px) unless a tested card layout needs 36px. Do not enlarge to 48px on dense bracket rows. Keep scores, names and graph connectors more prominent than the logo.

### Team activation and roster data

- The clickable target is the team row/name/logo only, exposed as a keyboard-operable button keyed by participant ID. Do not make the whole match card clickable where that would conflict with score or schedule actions.
- Open a team roster preview using canonical tournament participants and their tournament-scoped roster snapshot. Do not use mutable room-player team name for canonical lookup.
- Resolve roster rows by stable player ID against the immutable registration-closure snapshot. That snapshot supplies nickname, rank, rank stars where applicable, main/secondary roles and profile display identity; assigned role/fallback comes from the tournament-scoped role assignment. If the current canonical team row does not embed all display values, it must reference the immutable snapshot rather than reread a mutable profile.
- Show real logo/name and five snapshotted players: in-game nickname, rank, rank stars where applicable, assigned role, and main/secondary roles when useful.
- Show captain only when the canonical record actually includes confirmed captain data. Show reserves only when that competition has an explicit canonical reserve relation; do not infer reserves from legacy room status.
- A roster query returns only fields needed for the public or authorized admin view. It excludes email, phone, WhatsApp, private admin notes, verification documents and other private profile data.
- For 1vs1, expose the participant's allowed individual identity/representation instead of a team roster dialog.

### Dialog and sheet behavior

- Desktop: centered PLP-styled dialog with a clear logo/name header, readable five-player roster and bounded scroll area.
- Mobile: responsive bottom sheet when it fits the existing PLP shell; no horizontal overflow; scrollable roster content and a persistent close affordance.
- Use existing Radix dialog behavior or another existing accessible primitive with labelled title/description, focus trap, initial focus, Escape close, blocked background interaction and focus restoration.
- Team row affordance includes focus, hover and pressed feedback. The trigger has an accessible label such as “View [team name] roster”.
- Loading, no-roster, missing-identity and error states remain inside the popup. A public response with a missing/invalid snapshot must not leak fallback profile data.

## 7. Timezone and validation rules

- Timezone is an event setting restricted to WIB/WITA/WIT for this PLP contract; normal default is WIB. Every displayed/entered time includes the timezone label.
- Convert local date/time using selected event timezone to epoch milliseconds. Do not parse local time in the browser's system timezone.
- Validate finite timestamp, allowed date/day, start/end window, stage boundary, current schedule revision, match status and permission on the server.
- Ordinary schedule edits are for future scheduled matches. Completed/started matches require historical correction policy.
- Validate source-match dependencies and ensure a downstream scheduled match is not before required source slots plus duration/rest constraints.
- Validate known same-participant overlaps, allowed rest, parallel capacity and configured venue/stream limits.
- For TBD matches, list which feeder possibilities were checked and any unresolved potential conflict. Block on proven impossible schedules or configured policy violations; never claim complete conflict checking when entrants are unknown.
- Capacity/format/stage/recovery writes cannot silently change a schedule. A downstream reschedule plan lists every affected match and requires selection/confirmation.
- Stale/concurrent auto-preview or override attempts fail without partial writes. Reloaded canonical data is the authority.

## 8. Open schedule policies and proposed defaults

| Policy | Recommendation |
|---|---|
| Timezone and daily start | **PROPOSED DEFAULT from the current master plan:** WIB, 20:00 local start, configurable per event. Every schedule preview and saved time shows the event timezone. |
| Match slot interval | **PROPOSED DEFAULT from the current master plan:** BO1 60-minute slot, BO3 120-minute slot, BO5 180-minute slot. These are planning slots, not guaranteed match durations; the admin can override them. |
| Parallel versus sequential play | **PROPOSED DEFAULT from the current master plan:** one match per slot. Higher parallel capacity requires explicit configuration and entrant/resource conflict checks. |
| Maximum daily match window | **PROPOSED DEFAULT from the current master plan:** 20:00–00:00 WIB, configurable per event. Overflow continues on the next allowed date. |
| Minimum rest buffer | **PROPOSED DEFAULT from the current master plan:** 30 minutes between known matches for a participant; configurable per event. |
| Grand Final reset | **LOCKED:** Represent a real conditional graph node. Its schedule may be preplanned and shown as conditional; activate it only after a Lower Champion win in Grand Final 1. An Upper Champion win marks it not required. |
| Admin override after publication | **PROPOSED:** Allow a confirmed manual edit to a future scheduled match after publication; show downstream impact. Started/finished matches use historical correction. |
| Notifications | **PROPOSED:** After confirmation, send one grouped schedule-change notification to affected entrants. No notification on preview/rejection. Delivery channel, opt-out and copy remain open. |
| Venue/stream capacity | **PROPOSED:** Treat one shared stream/venue as capacity 1 when no resource configuration exists. Add more only through explicit event configuration. |

The values below are recommendations for review, not locked business rules. The Grand Final Reset row is a separate locked product rule.

## 9. Acceptance test plan

All cases below are tests to add/run in the implementation phase. Assertions are measurable. They were not executed during this documentation update.

| ID | Scenario and action | Measurable assertion |
|---|---|---|
| A | A canonical team with identity key/logo advances from a completed match into its linked next match. | Winner participant ID occupies the configured next slot and the rendered next-match logo source, alt/name and identity key equal the original snapshot. |
| B | Render the same canonical tournament in admin and member/public bracket views. | Every displayed team row references the same participant identity key and logo source; no new canonical team uses name-only lookup. |
| C | Render a grouped Round Robin match and standings row for a team participant, then open its roster. | Match and standings each show the participant's logo; popup participant ID and all five roster player IDs equal the canonical snapshot. |
| D | Complete winner/loser feeder matches across SE, DE upper/lower and Grand Final graph edges. | Each winner/loser ID reaches only its configured target slot; match graph row count and keys do not change; existing target schedules remain unchanged. |
| D1 | Upper Champion wins Double Elimination Grand Final 1. | Grand Final 1 result is retained; the tournament champion is the Upper Champion; reset is not required; the event completes without a reset result. |
| D2 | Lower Champion wins Double Elimination Grand Final 1. | Grand Final 1 result is retained; reset activates between the same finalists; the tournament is not completed and has no champion until reset result; reset winner becomes champion. |
| D3 | Activate a preplanned reset slot and submit its result with the configured BO. | The preplanned schedule is retained; reset BO/score validation applies; no other match schedule or Grand Final 1 data changes; activation and final champion are audited/reactive. |
| E | Configure sequential capacity, 20:00 local start and 60-minute slots for two matches. | Preview returns exactly 20:00 and 21:00 in the selected timezone; preview writes zero records; after confirmation only those two approved schedules persist. |
| F | Configure Day 1 slots ending before the next slot and allow Day 2. | Overflow match is proposed on Day 2 at configured start time; no proposal violates daily end or allowed-date rules. |
| G | Override one of at least three scheduled matches. | Only the target match's schedule fields and audit row change; every other match's schedule, score, winner, loser and status remain unchanged. |
| H | Confirm a manual override, then refresh/requery the event. | Canonical query returns the same epoch, timezone display, manual source and override revision. |
| I | Confirm a result that advances entrants into a downstream match with a manual time. | Downstream participant IDs update; its manual schedule, source and override audit remain unchanged. |
| J | Preview auto-scheduling after a manual override. | Preview retains the manual time and reports any conflict; no database write occurs until confirmation. A manual time changes only if the admin explicitly selects it for revision. |
| K | Create a known same-team overlap or exceed configured venue/stream capacity. | Preview identifies the exact match IDs/resource and blocks apply until resolved; no match schedule is partially written. |
| L | Format a known instant such as 2026-06-11 13:00 UTC in WIB, WITA and WIT. | Displays 20:00 WIB, 21:00 WITA and 22:00 WIT respectively; entered local values round-trip to the same epoch. |
| M | Activate a canonical team row with a different display name but stable participant ID. | Popup loads that participant's exact roster by ID and returns five unique player IDs; changing the display name does not change selected roster or logo. |
| N | Read a historical team participant without a catalog identity snapshot. | Historical bracket remains readable through documented compatibility fallback; no record is rewritten and new V2 creation still blocks a missing snapshot. |
| O | Open/close popup at 1440px and 390px using keyboard and touch. | Desktop dialog and mobile sheet have no horizontal overflow; focus enters dialog, remains trapped, Escape closes it, background is inert, and focus returns to trigger. |
| P | Query roster as authorized admin, public/member, unauthorized session and revoked capability. | Each allowed response contains only its documented whitelist; no email/phone/WhatsApp/private note/document fields appear; denied calls return no roster data. |
| Q | Manually reschedule with a reason. | Audit record identifies event/match, actor, timestamp, timezone, before/after, source and reason; preview and rejected mutation create no schedule-change audit event. |
| R | Reschedule a match with an existing result fixture through the ordinary schedule endpoint. | Operation is rejected; scores, winner/loser IDs, result audit, graph edges, status and schedule remain unchanged. |

### Existing test migration targets

**EXISTING CODE EVIDENCE:** BracketAdminSection.lifecycle.test.tsx covers the legacy editor lifecycle; src/lib/match-schedule-ms.test.ts and src/lib/share-match-schedule.test.ts cover existing schedule helpers; convex/tournament_schedule.test.ts covers canonical schedule policy; TournamentBracket.lifecycle.test.tsx covers the canonical board builder; src/lib/bracket-public-display.test.ts covers public bracket display behavior.

**RECOMMENDATION:** Extend or add separate canonical admin and member tests for stable-ID logo continuity, roster projection privacy, schedule preview/apply concurrency, manual override persistence, result advancement retaining time, timezone formatting, and popup accessibility. Keep legacy fixture coverage intact; do not relabel legacy tests as proof of canonical wiring.

## Implementation status — 2026-10-11

- Canonical Grand Final Reset graph/status, conditional schedule slot and both outcome tests are implemented. A correction that changes the Grand Final 1 winner now requires a revision/fingerprint-bound impact preview and explicit confirmation; it preserves the original result, reset schedule and audit history.
- Canonical team generation now writes tournament-scoped rank/star/role snapshots. Admin, public and member projections expose an approved roster whitelist; the UI opens a dialog by participant ID. Focused projection and dialog tests pass.
- `tournamentMatches.scheduledAt` remains the canonical time field. Server-owned source/revision metadata, automatic schedule preview/apply, one-match manual override preview/persistence, conflict checks, result-advancement time preservation and admin/member schedule projections are implemented and covered by local tests. Browser realtime and responsive verification remain NOT VERIFIED.
