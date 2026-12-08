# Bracket workflow ownership

## Legacy room editor

Selected-room and legacy tournament tools compose `BracketAdminSection` with the
existing room identity, roster and Split Team output. Its reactive query is
`brackets.getBracketBoard`; persisted `brackets`/`bracketMatches` remain authoritative.
The orchestration owner retains creation, reset, explicit scheduling, board/list
selection and roster-sheet state. Public board components remain shared with member
routes and retain their existing presentation contract.

`LegacyRoundRobinEditor` owns round grouping and standings presentation;
`LegacyDoubleElimEditor` owns winner/lower/grand-final grouping. Both and the
single-elimination renderer use the same `LegacyBracketMatchCard` owner. Card state
owns score/winner/MVP drafts and pending mutation admission. The registered backend
APIs and client mutation wrappers retain their original module/function paths.

## Preserved transitions and lifetimes

| Event | State / effect |
| --- | --- |
| Same match ID receives reactive result changes | Keep local score/winner/MVP drafts |
| Different match ID | Reset card draft from the new match |
| List → board → list | Cards unmount; drafts reset from persisted match |
| Switch list/board | Keep parent scheduling controls and selected mode |
| Parent remount | Restore per-room schedule mode; default manual |
| Explicit Auto Jadwal | Compute/persist bulk times; reject missing start/empty items |
| Save/reset result | Result mutation and audit; never reschedule matches |
| Result save rejection | Keep draft; report local error; clear busy admission |
| MVP change | Persist independently; on failure restore persisted MVP |

Creation/reset retain their confirmation boundaries. Reactive query readback requires
no polling or second synchronization write. Compatibility `reload` remains an async
no-op. Existing comments describing automatic result rescheduling are historical;
the explicit no-op and mounted regression are the current behavior contract.

## Permission and compatibility boundaries

Navigation assigns `bracket_match` to canonical Bracket Match and selected-room routes.
Canonical tournament operations are also used by Tournament Management; capability
ownership is enforced by the shared guard policy below. Architecture extractions
preserve guards; the separate authorization checkpoint establishes the stronger policy.
The section matrix retains ACTIVE_PARTIAL until canonical backend decomposition and
authenticated production proof are complete.

Tests: `BracketAdminSection.lifecycle.test.tsx`, competition architecture checks,
bracket pairing/builder/swap guards, schedule, MVP and public bracket helpers.

## Canonical tournament bracket

`admin_.bracket-match.tsx` retains URL/metadata and composes
`BracketMatchRoutePage`, the shared token/focus/login, error-boundary and capability
owner also used by the selected-room route. It composes `BracketMatchSection`, which
owns source/tournament/stage/legacy-room selection and
reactive tournament/room/published-bracket subscriptions. `TournamentBracketPanel`
owns detail subscription, stage derivation, all builder state, preview debounce and
generate/publish/start workflows. `TournamentBracketBoard` owns stateless warning,
round-robin schedule/standings and elimination board render functions. Those functions
return original elements without adding component or DOM mount boundaries.

| Event | State / effect |
| --- | --- |
| Select tournament | Reuse builder instance; use row's current stage; retain existing error/dialog state |
| Explicit stage switch | Clear preview and builder error |
| Select configured/draft stage | Debounce read-only preview 300 ms; use detail revision |
| Leave source or change preview dependencies | Clear timer; ignore cancelled automatic preview completion |
| Switch tournament → legacy | Clear tournament/stage selection; unmount builder |
| Switch legacy → tournament | Clear legacy room selection; mount fresh builder |
| Generate confirmation | Apply preview revision/token; reject locally; clear preview only after success |
| Publish Saja | Publish with detail revision; no activation |
| Publish & Aktifkan | Publish then start; preserve publication success if activation fails |
| Published stage recovery | Start only; never republish |
| Active/completed elimination | Existing public-mode board with identity/name/topology bridge |
| Round-robin | Selected-stage standings and group/round/match order; existing warnings retained |

The unused `ErrorBlock` remains private compatibility code in the panel at this
structural checkpoint. Historical source-marker retry assertions inspect it; they
are not runtime proof. Mounted tests separately exercise the real preview failure
banner and Refresh Preview action. Negative source checks inspect all four canonical
owners so moving a forbidden operation cannot make an assertion pass accidentally.
All hook ordering, keys, conditional mounts, markup/classes/copy, API calls and
permission behavior remain unchanged in architecture commits. The separate authorization
checkpoint below protects subscription admission and shared-operation ownership.

## Selected-room composition

`admin_.bracket.$roomCode.tsx` owns route metadata and parameters. It passes
`roomCode` to `BracketMatchRoutePage` and `BracketRoomShell`; the shared page owns
the unchanged token/focus login and capability boundary. The feature
retains room, player, legacy bracket and tournament subscriptions, real adapters,
persisted role/team derivation and the three existing AdminShell branches. It never
imports the route. RSVP, attendance and bracket children keep their order and identity.

| Event | State / effect |
| --- | --- |
| Either room/player query undefined | Loading; one combined 3-second timer |
| Only one loading query resolves | Keep the same deadline |
| Both resolve; room absent | Missing-room view; no workflow children |
| Room resolves; player rows null | Ready with zero players |
| Bracket/tournament query pending | Do not delay ready room/player view |
| Ready reactive readback | Keep child drafts and mount-time actor label |
| Linked tournament rows change | Exact room ID; prefer nonarchived; archived fallback |

Mounted `BracketRoom.lifecycle.test.tsx` captures these original behaviors before
movement. Architecture checks prohibit route-owned data/derivation and feature-to-route
imports. Capability admission is protected by the separate checkpoint below.

## Capability parity checkpoint

Both route boundaries use the existing queryless `AdminCapabilityGate` before domain
queries mount, inside `RouteErrorBoundary`. The state owner remains above the existing
session-revision-keyed AdminShell; moving that shell above selection would reset drafts
on ordinary access/session refresh. Granted readback preserves state; denied access
unmounts it and regrant starts a fresh workflow.

| Ownership | Private APIs |
| --- | --- |
| tournament_management OR bracket_match | tournaments.list/getAdmin/previewStage/applyStage/publishStage/startStage; canonical match result/schedule/correction/advancement; brackets.resetBracket |
| bracket_match | 10 active legacy create/result/reset/schedule/MVP/builder mutations; attendance.getRoomAttendance/adminMarkAttendance/clearAttendance; tournamentResponses.listResponsesForRoom |
| Unchanged UNKNOWN operations | brackets.swapMatchTeam; tournaments.listTournamentBracketsForRoom |

Reset is shared because Tournament Legacy Tools uses it through `resetTeamsForRoom`.
The BracketSection export from that page is a compatibility reexport, not an inline
bracket editor. Public/member boards, aggregate attendance/RSVP counts, own member
operations and reminder/Hermes internals retain their trust boundaries.

`requireAdminAnyCapability` validates the bound session once, checks its exact access
row, evaluates explicit OR grants and returns the original access/session shape.
Empty capability lists fail closed, including superadmin. Single-capability messages
and invalid/expired/pending/disabled/detached/duplicate-access error codes remain intact.
No catch-and-retry guard path or different-admin fallback exists.

AdminSearch gates its subscription and tournament entities by explicit Tournament
Management/superadmin capabilities. The canonical access resolver never produces null
effective capabilities; null search input no longer grants private entity access.
Unrelated or bracket-only navigation search keeps its menu ownership rules.

Tests: `bracketAccess.integration.test.ts` covers 35 denied API invocations with table/
scheduler equality, four invalid-session states, shared workflows for each grant and
superadmin, canonical actors and legacy/detail/public-count persistence.
`adminAnyCapability.integration.test.ts` covers grant/session/error compatibility.
Mounted bracket and search fixtures cover loading/denial, grant refresh, revocation,
regrant, draft preservation and encoded navigation. Registration kinds, names and
validators remain unchanged; only the 21 proven boundary guards change.

## Legacy backend facade

`convex/brackets.ts` retains all 16 public query/mutation registrations, validators
and their current guards. `legacyBracketQueries` owns indexed room/board readback;
`legacyBracketLifecycle` owns creation and legacy-only deletion;
`legacyBracketBuilder` owns draft structure, slots, assignment and activation;
`legacyBracketMatchOperations` owns result/reset, schedule, MVP and operational swap;
`legacyBracketGraph` owns winner/loser propagation, pending/empty BYE resolution and
recursive reset; `legacyBracketPolicy` owns existing statuses/format fallback.
Mutually recursive graph helpers stay together. Plain owners never import the facade.
Existing pure SE/DE/RR builders, guards, seeds and standings remain authoritative.

Queries preserve `by_roomCode`/`by_bracketId` index paths and public/member admission.
Legacy portal `listBrackets` retains its existing complete public list; no new index
or schema change accompanies extraction. Graph helper compatibility signatures stay
unchanged; delegate boundaries use generated QueryCtx/MutationCtx and ID types.

Persisted baseline covers Active → Finished → Active, Upcoming → Finished → Upcoming,
terminal BYE versus pending feeder, SE winner/DE loser propagation, recursive reset,
round-robin completion/standings, explicit schedule persistence, independent MVP and
draft creation/slot assignment/auto-assignment/start/reset. Preserve result-reset MVP
retention and bulk-scheduling input-count semantics until a separate proven product fix.
Unused private `Doc` remains UNKNOWN. `swapMatchTeam` remains an operational API with
UNKNOWN modern capability ownership; absent frontend calls do not authorize deletion.

Tests: `legacyBrackets.integration.test.ts`, exact `brackets-api-contract.json` facade
fixture, existing builder/pairing/standings/swap/member guards and competition owner
size/error/import checks. Auth/capability changes require their separate denial and
persistence fixtures; moving a handler is not proof that its current guard is sufficient.

## Per-match scheduling and persisted stage policy

TournamentSchedulePanel restores the selected stage's schedulePlanningConfig; only an
absent policy uses defaults. Invalid JSON reports a local configuration error. Stage/tournament
identity and changed persisted policy reset planner review; unrelated reactive reads retain drafts.
All saved policy settings remain intact. replaceMatchIds is one-preview replacement consent,
so the editor does not revive historical consent on reload and consumes it after apply.
The existing planner continues to preserve scheduled/manual rows, including explicitly cleared
manual slots, unless the current preview explicitly selects their replacement.

ManualMatchSchedule owns closed → editing → previewing → reviewed → saving → closed.
Input changes invalidate review immediately. Preview identity includes tournament, match,
requested epoch, timezone and schedule revision; late responses for old identity are ignored.
A failed save returns to editing with date/time and reason retained, requiring a new preview.
Reactive revision changes retain a dirty draft while invalidating its review. Completed/archived
and authorization guards remain server-owned. squad_v1, like solo_v2, requires a schedule
revision on direct mutations; legacy API registrations/validators stay compatible.

Preview and mutation use the same manualScheduleConflicts owner with saved durations,
capacity/rest and allowedWeekdays in the saved policy timezone. Manual clock choice remains
explicit; daily windows/round-day planning retain their existing automatic-planner meaning.
Occupied capacity feedback identifies the other match keys and asks for another slot or a
separate explicit edit, never cascading changes. Winner/loser order and rest math stay intact.
Successful writes retain tournamentMatches.scheduledAt, scheduleSource=manual, incremented
scheduleRevision and tournament.match_schedule.update audit (targetId is tournament ID).

Admin Bracket Match and Tournament workspace read getAdmin; the workspace initializes its
editor from current canonical props when opened. Published/room brackets and member match
cards read the canonical published match projection. Event Hub consumes the same match epochs.
The Jadwal room list/calendar and existing room reminders own room/event anchors, not an
arbitrary individual match: an individual edit must not rewrite room.matchAt or other matches.
No new notification/calendar system, schedule storage, generation or result mutation is added.

## Matchday format and broadcast designation

Planner: `SchedulePlanMatch.group` is optional; within a round fixture #n of every group is
planned before fixture #n+1, so groups share sessions (A1+B1, A2+B2). Ungrouped formats keep
matchNumber order. Sessions per day = window ÷ slotInterval, matches per session =
`parallelCapacity`; SQUAD CLASH policy is 21:00–23:00, capacity 2, Mon–Fri, roundsOnSeparateDays
(a round spans both groups). Published schedules are repaired through preview/apply with
`replaceMatchIds`; nothing else changes.

Broadcast: `tournamentMatches.isBroadcast` (optional) marks the livestreamed match; a session is
one `scheduledAt`. `setTournamentMatchBroadcast` moves the selection within the session (never two),
needs a scheduled/conditional match, audits `tournament.match_broadcast.update`, and touches no
schedule/score/participant field. Any reschedule (manual or auto) clears the flag and the Admin is
told by toast. Public/member projections expose `broadcast: live | off_stream | unassigned`
(`broadcastState`); off-stream matches remain fully official.

## Kill Diff, group ranking and Stage 2 advancement (2026-12-08)

Kill Diff is a per-match ranking statistic on finished round-robin matches:
`tournamentMatches.killDiffA/killDiffB` (optional; absent = not entered, `0` is valid).
`tournaments.setMatchKillDiff` saves it without touching score, winner, participants, schedule
or broadcast. Server rules: both values or neither, integers, `A = −B`; `expectedResultRevision`
required and bumped; a reason is required to change a stored value; audit
`tournament.match.kill_diff`. Once the next stage has qualifiers or matches the shared
`assertStandingsNotConsumed` guard rejects both Kill Diff and score corrections.

Ranking (`rankRoundRobin`, owner decision 2026-12-08): points/wins → head-to-head only for a
two-team tie → Kill Diff → Game Diff → game wins. Three or more tied teams skip head-to-head;
it is not re-applied after Kill Diff splits them. Any surviving tie at ranks 1..topN or the
qualification boundary is unresolved. Admin standings (`getAdmin`), public standings, qualifier
preview and Round Robin champion all read matches through `rankMatchInput`.

| State | Event | Result |
| --- | --- | --- |
| squad_v1 Stage 1 completed, any finished match lacks Kill Diff | previewAdvancement | `canAdvance=false`, `missingKillDiffMatches` |
| same | confirmAdvancement (incl. manual qualifiers) | rejected, names the matches |
| Kill Diff complete, ranks clear | previewAdvancement | qualifiers + `previewToken` |
| score/Kill Diff changed after preview | confirmAdvancement with old token | rejected; recompute |
| confirmed | applyStage (repeat) | idempotent; no duplicate matches |

With `seedingMethod: "standings"` and per-group Top 2 the seed order is A1, B1, A2, B2 and
`seedPositions(4)` seats SF1 = A1 vs B2, SF2 = B1 vs A2; winners fill the Final through
`nextMatchKey`. `snake` reverses rank 2 (A1, B1, B2, A2) and would pair A1 vs A2, so it is
unsuitable for a two-group crossover; `manual` uses the Admin's seed order verbatim.

Bracket Match shows Kill Diff per match, Game Diff and Kill Diff standings columns and a
next-step banner once Stage 1 completes. Tournament Management → Matches uses the same result
mutations with result revision and a required correction reason, and points Kill Diff entry to
Bracket Match. Tests: `squadClashKillDiff.integration.test.ts`, `tournament_management.test.ts`,
`src/lib/kill-diff.test.ts`, `TournamentMatchResultEditor.test.tsx`.

### Update: group Kill Diff recap replaces per-match input (2026-12-08)

Kill Diff is entered once per group from Bracket Match → Standings ("Isi Kill Diff" /
"Edit Kill Diff"), as Kill Untuk and Kill Lawan per team. `tournaments.saveKillRecap` stores one
group atomically on `tournamentStages.killRecap` (revision guard, `tournament.kill_recap.save`
audit). The server requires every team in the group, non-negative integers, and equal totals for
Kill Untuk and Kill Lawan. Standings and the qualifier preview rank from this recap only
(`groupRankingInput`); per-match `killDiffA/B` fields are no longer read or written (kept optional
in the schema). Each recap stores a fingerprint of the group's official results. A later score
correction marks it stale, and advancement then reports `killRecapIssues` until Admin saves it
again. `setMatchKillDiff` was removed; production had no per-match values when it was removed.
